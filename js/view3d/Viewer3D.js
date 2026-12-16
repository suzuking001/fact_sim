(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class Viewer3D {
    constructor(canvas, options = {}){
      this.canvas = canvas; this.options = options; this.active = false; this.lastSample = -Infinity;
      this.frames = 0; this.snapshots = 0; this.state = null; this.graphKey = null;
      this.loop = () => {
        if(this.options.shouldPause?.()){ this.stop(); return; }
        const now = performance.now();
        this.options.onFrame?.(this.lastFrame ? (now - this.lastFrame) / 1000 : 0); this.lastFrame = now;
        if(now - this.lastSample >= 50 && this.options.getState) this.update(this.options.getState(), now);
        this.works.render(now); this.animations.render(); this.scene.render(); this.frames++;
      };
    }
    async initialize(){
      const B = await view3d.loadBabylon();
      if(this.disposed) return;
      try{
        // The engine factory is the extension point for a future WebGPU backend.
        this.engine = this.options.engineFactory ? await this.options.engineFactory(this.canvas, B) : new B.Engine(this.canvas, true, { preserveDrawingBuffer:false, stencil:true });
        this.engine.setHardwareScalingLevel(Math.max(1, (root.devicePixelRatio || 1) / 1.5));
        this.sceneManager = new view3d.SceneManager(this.engine); this.scene = this.sceneManager.scene;
        this.camera = new view3d.CameraController(this.scene, this.canvas, () => {
          const selected = this.nodes.entries.get(this.options.selectedObjectId?.());
          return selected?.mesh.getAbsolutePosition().clone();
        });
        this.models = new view3d.ModelLoader(this.scene);
        this.labels = new view3d.LabelRenderer3D(this.scene);
        this.nodes = new view3d.NodeRenderer3D(this.scene, this.labels, this.models);
        this.connections = new view3d.ConnectionRenderer3D(this.scene);
        this.works = new view3d.WorkRenderer3D(this.scene);
        this.animations = new view3d.EquipmentAnimationController(this.scene,this.nodes,this.works);
        this.pickObserver = this.scene.onPointerObservable.add(event => {
          const metadata = event.pickInfo?.pickedMesh?.metadata || {};
          if(this.options.onPick) this.options.onPick(metadata, event.event);
          else if(metadata.nodeId !== undefined && metadata.nodeId !== null) this.options.onSelect?.(metadata.nodeId, !!(event.event.ctrlKey || event.event.metaKey));
        }, B.PointerEventTypes.POINTERTAP | B.PointerEventTypes.POINTERDOUBLETAP);
        this.resizeObserver = new ResizeObserver(() => this.resize()); this.resizeObserver.observe(this.canvas);
        this.resize();
      }catch(error){ this.dispose(); throw error; }
    }
    update(state, now = performance.now()){
      if(!this.scene || this.disposed) return;
      this.state = state; this.lastSample = now; this.snapshots++;
      // A removed equipment parent must not dispose an attached live Work mesh.
      this.works.detachAll();
      this.bounds = this.nodes.update(state.nodes, state.selectedNodeIds || [], this.options.selectedObjectId?.());
      for(const connection of state.connections) for(const point of connection.points){
        this.bounds.minX = Math.min(this.bounds.minX, point.x); this.bounds.maxX = Math.max(this.bounds.maxX, point.x);
        this.bounds.minZ = Math.min(this.bounds.minZ, point.z); this.bounds.maxZ = Math.max(this.bounds.maxZ, point.z);
        this.bounds.minY = Math.min(this.bounds.minY || 0, point.y); this.bounds.maxY = Math.max(this.bounds.maxY, point.y);
      }
      this.sceneManager.updateBounds(this.bounds);
      this.connections.update(state.connections); this.works.update(state, now);
      this.animations.update(state);
      const graphKey = state.nodes.map(node => node.id).join('|');
      if(this.graphKey === null) this.camera.fit(this.bounds);
      this.graphKey = graphKey;
      this.options.onState?.(state);
    }
    start(){ if(!this.engine || this.active || this.disposed) return; this.active = true; this.lastFrame = 0; this.engine.runRenderLoop(this.loop); }
    stop(){ this.active = false; this.engine?.stopRenderLoop(this.loop); }
    resize(){ if(this.disposed || !this.engine || !this.canvas.clientWidth || !this.canvas.clientHeight) return; this.engine.resize(); this.camera?.resize(); }
    fit(){ this.camera?.fit(this.bounds); }
    focus(id){ return this.camera?.focus(this.state?.nodes.find(node => node.id === id || node.nodeId === id)) || false; }
    dispose(){
      this.stop(); this.disposed = true; this.resizeObserver?.disconnect();
      this.models?.dispose(); this.animations?.dispose(); this.works?.dispose(); this.connections?.dispose(); this.labels?.dispose(); this.nodes?.dispose();
      this.camera?.dispose(); this.sceneManager?.dispose(); this.engine?.dispose();
      this.scene = null; this.engine = null;
    }
  }
  view3d.Viewer3D = Viewer3D;
})(window);
