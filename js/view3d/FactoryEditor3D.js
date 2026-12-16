(function(root){
  'use strict';
  const App = root.App, world = root.FactSim3D;
  class FactoryEditor3D {
    constructor(viewer, store){
      this.viewer = viewer; this.store = store; this.mode = 'view'; this.tool = 'move';
      this.selectedObjectId = null; this.keys = new Set(); this.lastSelection = ''; this.drag = null; this.placement = null;
      const B = root.BABYLON;
      this.gizmos = new B.GizmoManager(viewer.scene);
      this.gizmos.usePointerToAttachGizmos = false;
      for(const name of ['position','rotation','scale']){
        this.gizmos[name + 'GizmoEnabled'] = true;
        const gizmo = this.gizmos.gizmos[name + 'Gizmo'];
        gizmo.onDragStartObservable.add(() => { if(this.editable()) this.store.begin(); });
        gizmo.onDragObservable.add(() => this.captureTransform(true));
        gizmo.onDragEndObservable.add(() => { this.captureTransform(true); this.store.commit(); });
      }
      this.gizmos.positionGizmoEnabled = this.gizmos.rotationGizmoEnabled = this.gizmos.scaleGizmoEnabled = false;
      this.routes = new world.RouteEditor3D(this);
      this.ui = new world.FactoryEditorUI(this);
      this.listeners = new AbortController(); const options = { signal:this.listeners.signal };
      root.addEventListener('keydown', event => this.keydown(event), options);
      root.addEventListener('keyup', event => this.keys.delete(event.key.toLowerCase()), options);
      root.addEventListener('blur', () => this.suspend(), options);
      viewer.canvas.addEventListener('contextmenu', event => event.preventDefault(), options);
      this.pointerObserver = viewer.scene.onPointerObservable.add(event => this.pointer(event));
      viewer.options.selectedObjectId = () => this.selectedObjectId;
      viewer.options.onPick = (metadata, event) => this.pick(metadata, event);
      viewer.options.onFrame = delta => { viewer.camera.move(this.keys, delta); };
    }
    active(){ return document.body.classList.contains('view3d-active') && !document.hidden; }
    editable(){ return this.active() && this.mode === 'edit' && this.store.canEdit(); }
    setMode(mode){
      if(mode === 'edit' && !this.store.canEdit()){ App.showToast('Stop simulation to edit the factory'); return false; }
      this.suspend(); this.mode = mode === 'edit' ? 'edit' : 'view'; this.sync(); return true;
    }
    select(id, syncGraph = true){
      const object = id && this.store.object(id); this.selectedObjectId = object?.id || null;
      if(syncGraph && object?.nodeId !== null && object?.nodeId !== undefined) App.visualization.selectNode(object.nodeId);
      else if(syncGraph) App.canvas?.deselectAllNodes();
      this.lastSelection = JSON.stringify(App.visualization.getSelection());
      this.routes.select(null); this.sync();
    }
    pick(metadata, event){
      if(this.skipTap){ this.skipTap = false; return; }
      if(this.placement || this.drag || this.routes.adding) return;
      if(metadata.routePoint !== undefined) return;
      if(metadata.objectId){
        if(this.mode === 'view' && (event?.ctrlKey || event?.metaKey)){
          const object = this.store.object(metadata.objectId);
          if(object?.nodeId !== null){ App.visualization.selectNode(object.nodeId, true); this.selectedObjectId = object.id; this.lastSelection = JSON.stringify(App.visualization.getSelection()); this.sync(); }
        }else this.select(metadata.objectId);
      }
      else if(metadata.connectionId !== undefined && this.editable()){
        this.selectedObjectId = null; this.routes.select(metadata.connectionId); this.sync();
      }else if(event?.button === 0 && metadata.connectionId === undefined) this.select(null);
    }
    setTool(tool){ this.tool = ['move','rotate','scale'].includes(tool) ? tool : 'move'; this.sync(); }
    sync(){
      if(root.isSimRunning?.() && this.mode === 'edit') this.setMode('view');
      if(this.selectedObjectId && !this.store.object(this.selectedObjectId)) this.selectedObjectId = null;
      const selection = JSON.stringify(App.visualization.getSelection());
      if(selection !== this.lastSelection){
        this.lastSelection = selection;
        const nodeId = App.visualization.getSelection()[0];
        this.selectedObjectId = nodeId === undefined ? null : this.store.objectForNode(nodeId)?.id || null;
      }
      const enabled = this.editable() && !this.placement && this.routes.connectionId === null;
      for(const [name, tool] of [['position','move'],['rotation','rotate'],['scale','scale']]) this.gizmos[name + 'GizmoEnabled'] = enabled && this.tool === tool;
      const parent = enabled ? this.viewer.nodes.entries.get(this.selectedObjectId)?.parent || null : null;
      if(this.gizmos.attachedNode !== parent) this.gizmos.attachToNode(parent);
      const settings = this.store.getData().settings;
      if(this.gizmos.gizmos.positionGizmo) this.gizmos.gizmos.positionGizmo.snapDistance = Number(settings.snap) || 0;
      if(this.gizmos.gizmos.rotationGizmo) this.gizmos.gizmos.rotationGizmo.snapDistance = (Number(settings.rotationSnap) || 0) * Math.PI / 180;
      this.routes.sync(); this.ui.refresh();
    }
    captureTransform(preview){
      if(!this.editable() || !this.store.transaction) return;
      const entry = this.viewer.nodes.entries.get(this.selectedObjectId); if(!entry) return;
      const parent = entry.parent, rotation = parent.rotationQuaternion?.toEulerAngles() || parent.rotation;
      this.store.update(this.selectedObjectId, { position:this.store.snap(parent.position),
        rotation:{ x:rotation.x * 180 / Math.PI, y:rotation.y * 180 / Math.PI, z:rotation.z * 180 / Math.PI },
        scale:{ x:parent.scaling.x, y:parent.scaling.y, z:parent.scaling.z } }, preview);
    }
    groundPoint(event, level = 0){
      const B = root.BABYLON, rect = this.viewer.canvas.getBoundingClientRect(), engine = this.viewer.engine;
      const ray = this.viewer.scene.createPickingRay((event.clientX - rect.left) * engine.getRenderWidth() / rect.width,
        (event.clientY - rect.top) * engine.getRenderHeight() / rect.height, B.Matrix.Identity(), this.viewer.scene.activeCamera);
      const surface = this.viewer.scene.pickWithRay(ray, mesh => !!mesh.metadata?.placementSurface);
      if(surface.hit && surface.pickedPoint) return { x:surface.pickedPoint.x, y:surface.pickedPoint.y, z:surface.pickedPoint.z };
      const distance = ray.intersectsPlane(B.Plane.FromPositionAndNormal(new B.Vector3(0, level, 0), B.Vector3.Up()));
      if(distance === null || distance < 0) return null;
      const point = ray.origin.add(ray.direction.scale(distance)); return { x:point.x, y:point.y, z:point.z };
    }
    pointer(event){
      if(!this.editable()) return;
      const B = root.BABYLON, input = event.event;
      if(event.type === B.PointerEventTypes.POINTERDOWN && input.button === 0){
        if(this.routes.pointerDown(event)) return;
        const point = this.groundPoint(input);
        this.skipTap = false;
        if(this.placement){ if(point){ this.place(point); this.skipTap = true; } return; }
        const id = event.pickInfo?.pickedMesh?.metadata?.objectId;
        if(id && this.tool === 'move' && point){
          this.select(id); const object = this.store.object(id);
          if(this.store.begin()) this.drag = { id, offset:{ x:object.position.x - point.x, z:object.position.z - point.z }, y:object.position.y };
          this.viewer.canvas.setPointerCapture?.(input.pointerId);
        }
      }else if(event.type === B.PointerEventTypes.POINTERMOVE){
        if(this.routes.pointerMove(event)) return;
        const point = this.groundPoint(input, this.drag?.y || 0); if(!point) return;
        if(this.placement){
          const position = this.store.snap(point); this.placement.ghost.position.set(position.x, position.y, position.z);
          this.placement.position = position;
        }else if(this.drag){
          const position = this.store.snap({ x:point.x + this.drag.offset.x, y:this.drag.y, z:point.z + this.drag.offset.z });
          position.y = this.drag.y; this.store.update(this.drag.id, { position }, true);
        }
      }else if(event.type === B.PointerEventTypes.POINTERUP){
        this.routes.pointerUp();
        if(this.drag){ this.drag = null; this.store.commit(); }
      }
    }
    beginPlacement(type){
      if(!this.editable()) return false;
      this.cancelPlacement(); const B = root.BABYLON;
      const spec = this.store.normalize({ equipmentType:type }), size = spec.dimensions;
      const ghost = B.MeshBuilder.CreateBox('placement-ghost', { width:size.x, height:size.y, depth:size.z }, this.viewer.scene);
      const material = new B.StandardMaterial('placement-ghost-material', this.viewer.scene);
      material.diffuseColor = B.Color3.FromHexString('#5687b5'); material.alpha = 0.35;
      ghost.material = material; ghost.isPickable = false; ghost.position.y = size.y / 2;
      const parent = new B.TransformNode('placement-pivot', this.viewer.scene); ghost.parent = parent;
      this.placement = { type, ghost:parent, material, position:null };
      this.gizmos.attachToNode(null); this.sync(); return true;
    }
    place(position){
      const id = this.store.create(this.placement.type, this.store.snap(position)); this.cancelPlacement(); this.select(id); return id;
    }
    cancelPlacement(){ if(this.placement){ this.placement.ghost.dispose(); this.placement.material.dispose(); this.placement = null; } }
    keydown(event){
      if(!this.active() || event.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
      const key = event.key.toLowerCase(), modifier = event.ctrlKey || event.metaKey;
      if(['w','a','s','d','shift'].includes(key) && !modifier){ this.keys.add(key); event.preventDefault(); return; }
      if(key === 'f'){ this.viewer.focus(this.selectedObjectId); event.preventDefault(); return; }
      if(key === 'escape'){ this.suspend(); this.sync(); event.preventDefault(); return; }
      if(!this.editable()) return;
      if(modifier && key === 'z') { event.shiftKey ? this.store.redo() : this.store.undo(); }
      else if(modifier && key === 'y') this.store.redo();
      else if(modifier && key === 'd') this.select(this.store.duplicate(this.selectedObjectId));
      else if(key === 'delete'){
        if(this.routes.connectionId !== null) this.routes.removeSelectedPoint();
        else this.store.remove(this.selectedObjectId);
      }else if(['q','e'].includes(key)){
        const object = this.store.object(this.selectedObjectId); if(!object) return;
        const step = Number(this.store.getData().settings.rotationSnap) || 5;
        this.store.update(object.id, { rotation:{ ...object.rotation, y:object.rotation.y + (key === 'q' ? -step : step) } });
      }else return;
      event.preventDefault(); event.stopPropagation(); this.sync();
    }
    suspend(){
      this.keys.clear(); this.drag = null; this.store.cancel(); this.cancelPlacement(); this.routes?.cancel(); this.gizmos.attachToNode(null);
    }
    dispose(){ this.suspend(); this.listeners.abort(); this.viewer.scene.onPointerObservable.remove(this.pointerObserver); this.routes.dispose(); this.ui.dispose(); this.gizmos.dispose(); }
  }
  world.FactoryEditor3D = FactoryEditor3D;
})(window);
