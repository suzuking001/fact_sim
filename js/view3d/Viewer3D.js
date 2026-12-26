(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class Viewer3D {
    constructor(canvas,options = {}){
      this.canvas = canvas; this.options = options; this.active = false; this.lastSample = -Infinity;
      this.frames = 0; this.snapshots = 0; this.state = null; this.graphKey = null;
      this.frameId = null;
      this.loop = now => {
        this.frameId = null;
        if(this.options.shouldPause?.()){ this.stop(); return; }
        const running = this.state?.running || this.options.isRunning?.();
        const moving = this.options.hasMovement?.();
        if(!running && !this.renderRequested && !moving){ this.lastFrame = 0; return; }
        if(this.options.shouldRenderFrame?.() === false){ this.schedule(); return; }
        if(running && now - this.lastSample >= 50 && this.options.getState){
          // Polling twice in one simulation tick would snap the current motion to its endpoint.
          if(!this.state?.running || this.options.getTime?.() !== this.state.time) this.update(this.options.getState(),now,true);
        }
        this.renderRequested = false;
        this.adjustResolution(now,running);
        this.options.onFrame?.(this.lastFrame ? (now - this.lastFrame) / 1000 : 0);
        this.lastFrame = now;
        if(running || this.stateChanged){
          this.works.render(now); this.animations.render(); this.works.renderCargo(); this.stateChanged = false;
        }
        const camera = this.camera.camera;
        this.labels.prepare(camera,this.camera.radius,this.canvas.clientHeight);
        this.animations.prepare(camera,this.canvas.clientHeight);
        this.renderer.render(this.scene,camera); this.frames++;
        this.options.onRender?.(now);
        if(running || moving) this.schedule();
        else this.lastFrame = 0;
      };
    }
    async initialize(){
      const T = await view3d.loadThree();
      if(this.disposed) return;
      try{
        this.renderer = new T.WebGLRenderer({ canvas:this.canvas,antialias:true,alpha:false,depth:true,stencil:false });
        this.fullResolution = Math.min(1.5,root.devicePixelRatio || 1);
        this.renderer.setPixelRatio(this.fullResolution);
        this.sceneManager = new view3d.SceneManager(this.renderer.getPixelRatio());
        this.scene = this.sceneManager.scene; this.world = this.sceneManager.world;
        this.raycaster = new T.Raycaster(); this.pointer = new T.Vector2();
        this.camera = new view3d.CameraController(this.canvas,{
          getSelectedMesh:() => this.nodes.entries.get(this.options.selectedObjectId?.())?.mesh,
          canPanWithLeftButton:event => !this.options.onLeftPress?.(event)
        });
        this.models = new view3d.ModelLoader(this.renderer);
        this.labels = new view3d.LabelRenderer3D(this.scene);
        this.nodes = new view3d.NodeRenderer3D(this.world,this.labels,this.models,() => {
          if(this.state) this.update(this.state);
        });
        this.connections = new view3d.ConnectionRenderer3D(this.world);
        this.colors = new view3d.ModelColors3D();
        this.works = new view3d.WorkRenderer3D(this.world,this.labels,this.colors);
        this.animations = new view3d.EquipmentAnimationController(this.world,this.nodes,this.works,this.colors);
        this.bindInput();
        this.resizeObserver = new ResizeObserver(() => this.resize());
        this.resizeObserver.observe(this.canvas);
        this.resize();
      }catch(error){ this.dispose(); throw error; }
    }
    bindInput(){
      this.inputListeners = new AbortController();
      const options = { passive:true,signal:this.inputListeners.signal };
      this.canvas.addEventListener('pointerdown',event => {
        if(event.isPrimary && event.button === 0) this.press = { id:event.pointerId,x:event.clientX,y:event.clientY };
      },options);
      this.canvas.addEventListener('pointerup',event => {
        const press = this.press;
        if(press?.id !== event.pointerId) return;
        this.press = null;
        if(!this.camera.isClick(event) || Math.hypot(event.clientX - press.x,event.clientY - press.y) >= 4) return;
        const metadata = this.pick(event);
        if(this.options.onPick) this.options.onPick(metadata,event);
        else if(metadata.nodeId != null) this.options.onSelect?.(metadata.nodeId,!!(event.ctrlKey || event.metaKey));
      },options);
      this.canvas.addEventListener('pointercancel',() => { this.press = null; },options);
      this.canvas.addEventListener('pointermove',event => {
        if(event.buttons || event.pointerType === 'touch') this.requestRender();
      },options);
      this.canvas.addEventListener('wheel',() => this.requestRender(),options);
      this.canvas.addEventListener('webglcontextlost',() => { this.contextLost = true; },options);
      this.canvas.addEventListener('webglcontextrestored',() => { this.contextLost = false; this.requestRender(); },options);
    }
    ray(event){
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.set((event.clientX - rect.left) / rect.width * 2 - 1,1 - (event.clientY - rect.top) / rect.height * 2);
      this.raycaster.setFromCamera(this.pointer,this.camera.camera);
      return this.raycaster.ray;
    }
    pick(event){
      this.ray(event);
      this.scene.updateMatrixWorld();
      const roots = Array.from(this.nodes.entries.values(),entry => entry.parent);
      for(const belt of this.animations.conveyors.values()) roots.push(belt.root);
      for(const {object} of this.raycaster.intersectObjects(roots,true)){
        if(!object.isMesh) continue;
        for(let ancestor = object; ancestor; ancestor = ancestor.parent){
          if(!ancestor.visible && !ancestor.userData.pickWhenHidden) break;
          if(ancestor.userData.objectId !== undefined) return ancestor.userData;
        }
      }
      return {};
    }
    update(state,now = performance.now(),renderOnFrame = false){
      if(!this.scene || this.disposed) return;
      this.state = state; this.lastSample = now; this.snapshots++;
      this.stateChanged = true; this.requestRender();
      // Keep live work in the scene when its equipment is removed.
      this.works.detachAll();
      this.bounds = this.nodes.update(state.nodes,state.selectedNodeIds || [],this.options.selectedObjectId?.());
      for(const connection of state.connections) for(const point of connection.points){
        this.bounds.minX = Math.min(this.bounds.minX,point.x); this.bounds.maxX = Math.max(this.bounds.maxX,point.x);
        this.bounds.minZ = Math.min(this.bounds.minZ,point.z); this.bounds.maxZ = Math.max(this.bounds.maxZ,point.z);
        this.bounds.minY = Math.min(this.bounds.minY,point.y); this.bounds.maxY = Math.max(this.bounds.maxY,point.y);
      }
      this.sceneManager.updateBounds(this.bounds);
      this.connections.update(state.connections); this.works.update(state,now,renderOnFrame);
      this.animations.update(state,renderOnFrame);
      const graphKey = state.nodes.map(node => node.id).join('|');
      if(this.graphKey !== graphKey) this.camera.fit(this.bounds);
      this.graphKey = graphKey;
      this.options.onState?.(state);
    }
    schedule(){
      if(this.active && !this.contextLost && this.frameId === null) this.frameId = root.requestAnimationFrame(this.loop);
    }
    requestRender(){ this.renderRequested = true; this.schedule(); }
    start(){
      if(!this.renderer || this.active || this.disposed) return;
      this.active = true; this.lastFrame = 0; this.requestRender();
    }
    stop(){
      this.active = false;
      if(this.frameId !== null) root.cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    adjustResolution(now,running){
      // Adapt only the GPU drawing buffer, never the simulation rate, CSS viewport
      // or picking coordinates. A stopped scene always gets its full resolution.
      const full = this.fullResolution;
      let ratio = this.renderer.getPixelRatio();
      if(!running || this.state.nodes.length < 50){
        ratio = full;
        this.loadScore = 0;
      }else if(this.lastFrame){
        const elapsed = now - this.lastFrame;
        const target = 1000 / Math.min(60,root.App?.getEffectiveRenderFps?.() || 60);
        // Hysteresis avoids resizing WebGL buffers on a single expensive frame.
        if(elapsed > target * 1.45) this.loadScore = Math.max(0,this.loadScore || 0) + 1;
        else if(elapsed < target * 1.12) this.loadScore = Math.min(0,this.loadScore || 0) - 1;
        else this.loadScore = 0;
        if(this.loadScore >= 12 || this.loadScore <= -90){
          ratio = this.loadScore > 0 ? Math.max(Math.min(full,0.8),ratio - 0.25) : Math.min(full,ratio + 0.25);
          this.loadScore = 0;
        }
      }
      if(ratio === this.renderer.getPixelRatio()) return;
      this.renderer.setPixelRatio(ratio);
      this.sceneManager.grid.material.uniforms.pixelRatio.value = ratio;
    }
    resize(){
      const {clientWidth:width,clientHeight:height} = this.canvas;
      if(!this.renderer || !width || !height || (this.width === width && this.height === height)) return;
      this.width = width; this.height = height;
      this.renderer.setSize(width,height,false);
      this.camera.resize(width,height);
      this.requestRender();
    }
    fit(){ this.camera?.fit(this.bounds); this.requestRender(); }
    setView(preset){ this.camera?.setView(preset,this.bounds); this.requestRender(); }
    focus(id){
      const focused = this.camera?.focus(this.state?.nodes.find(node => node.id === id || node.nodeId === id)) || false;
      if(focused) this.requestRender();
      return focused;
    }
    dispose(){
      if(this.disposed) return;
      this.stop(); this.disposed = true; this.resizeObserver?.disconnect(); this.inputListeners?.abort();
      this.animations?.dispose(); this.works?.dispose(); this.connections?.dispose(); this.labels?.dispose(); this.nodes?.dispose(); this.models?.dispose();
      this.colors?.dispose();
      this.camera?.dispose(); this.sceneManager?.dispose();
      this.renderer?.dispose(); this.renderer?.forceContextLoss();
      this.scene = null; this.renderer = null;
    }
  }
  view3d.Viewer3D = Viewer3D;
})(window);
