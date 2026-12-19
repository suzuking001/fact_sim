(function(root){
  'use strict';
  const App = root.App, world = root.FactSim3D;
  class FactoryEditor3D {
    constructor(viewer, store){
      this.viewer = viewer; this.store = store; this.mode = 'view';
      this.selectedObjectId = null; this.keys = new Set(); this.lastSelection = ''; this.drag = null;
      this.listeners = new AbortController(); const options = { signal:this.listeners.signal };
      this.ui = new world.FactoryEditorUI(this);
      viewer.canvas.addEventListener('pointercancel', () => this.suspend(), { ...options, capture:true });
      root.addEventListener('keydown', event => this.keydown(event), options);
      root.addEventListener('keyup', event => this.keys.delete(event.key.toLowerCase()), options);
      root.addEventListener('blur', () => this.suspend(), options);
      viewer.canvas.addEventListener('contextmenu', event => event.preventDefault(), options);
      this.pointerObserver = viewer.scene.onPointerObservable.add(event => this.pointer(event));
      viewer.options.selectedObjectId = () => this.selectedObjectId;
      viewer.options.isEditing = () => this.editable();
      viewer.options.onPick = (metadata, event) => this.pick(metadata, event);
      viewer.options.onFrame = delta => { viewer.camera.move(this.keys, delta); };
      viewer.options.hasMovement = () => this.keys.size > (this.keys.has('shift') ? 1 : 0);
    }
    active(){ return document.body.classList.contains('view3d-active') && !document.hidden; }
    editable(){ return this.active() && this.mode === 'edit' && this.store.canEdit(); }
    setMode(mode){
      if(mode === 'edit' && !this.store.canEdit()){ App.showToast('Stop simulation to edit the factory'); return false; }
      this.suspend(); this.mode = mode === 'edit' ? 'edit' : 'view';
      this.sync(); return true;
    }
    select(id, syncGraph = true){
      const object = id && this.store.object(id); this.selectedObjectId = object?.id || null;
      if(syncGraph && object?.nodeId != null) App.visualization.selectNode(object.nodeId);
      else if(syncGraph) App.canvas?.deselectAllNodes();
      this.lastSelection = JSON.stringify(App.visualization.getSelection());
      this.sync();
    }
    pick(metadata, event){
      if(this.drag || event?.button !== 0) return;
      const object = this.store.object(metadata.objectId);
      if(this.mode === 'view' && (event.ctrlKey || event.metaKey) && object?.nodeId != null){
        App.visualization.selectNode(object.nodeId, true);
        this.select(object.id, false);
      }else this.select(object?.id);
    }
    sync(){
      if(!this.store.canEdit() && this.mode === 'edit'){ this.setMode('view'); return; }
      const ids = App.visualization.getSelection(), selection = JSON.stringify(ids);
      if(selection !== this.lastSelection){
        this.lastSelection = selection;
        this.selectedObjectId = ids.length ? this.store.objectForNode(ids[0])?.id || null : null;
      }
      if(this.selectedObjectId && !this.viewer.nodes.entries.has(this.selectedObjectId)) this.selectedObjectId = null;
      this.ui.refresh(); this.viewer.requestRender();
    }
    groundPoint(event, level = 0){
      const B = root.BABYLON, rect = this.viewer.canvas.getBoundingClientRect(), engine = this.viewer.engine;
      const ray = this.viewer.scene.createPickingRay((event.clientX - rect.left) * engine.getRenderWidth() / rect.width,
        (event.clientY - rect.top) * engine.getRenderHeight() / rect.height, B.Matrix.Identity(), this.viewer.scene.activeCamera);
      const distance = ray.intersectsPlane(B.Plane.FromPositionAndNormal(new B.Vector3(0, level, 0), B.Vector3.Up()));
      if(distance === null || distance < 0) return null;
      const point = ray.origin.add(ray.direction.scale(distance)); return { x:point.x, y:point.y, z:point.z };
    }
    pointer(event){
      if(!this.editable()) return;
      const B = root.BABYLON, input = event.event;
      if(event.type === B.PointerEventTypes.POINTERDOWN && input.button === 0){
        const id = event.pickInfo?.pickedMesh?.metadata?.objectId, object = this.store.object(id);
        if(!object || this.drag) return;
        const start = this.groundPoint(input,object.position.y);
        if(!start) return;
        this.select(id);
        this.drag = { id, pointerId:input.pointerId, start, x:input.clientX, y:input.clientY, position:object.position };
        this.viewer.canvas.setPointerCapture?.(input.pointerId);
      }else if(this.drag && input.pointerId === this.drag.pointerId){
        const { id, start, position, x, y } = this.drag;
        if(event.type === B.PointerEventTypes.POINTERMOVE){
          if(!this.store.transaction && Math.hypot(input.clientX - x,input.clientY - y) < 4) return;
          const point = this.groundPoint(input,position.y);
          if(!point || !this.store.begin()) return;
          const next = this.store.snap({ x:position.x + point.x - start.x, y:position.y, z:position.z + point.z - start.z });
          next.y = position.y;
          const current = this.store.object(id).position;
          if(current.x !== next.x || current.z !== next.z) this.store.update(id, { position:next }, true);
        }else if(event.type === B.PointerEventTypes.POINTERUP){
          this.drag = null; this.store.commit();
        }
      }
    }
    keydown(event){
      if(!this.active() || event.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
      const key = event.key.toLowerCase(), modifier = event.ctrlKey || event.metaKey;
      if(['w','a','s','d','shift'].includes(key) && !modifier){ this.keys.add(key); event.preventDefault(); return; }
      if(key === 'escape'){
        if(this.drag) this.suspend();
        else if(this.editable()) this.setMode('view');
        else return;
        event.preventDefault(); return;
      }
      if(!modifier || !['z','y'].includes(key) || this.drag || !this.store.canEdit() || !this.viewer.nodes.entries.size) return;
      if(key === 'y' || event.shiftKey) this.store.redo();
      else this.store.undo();
      event.preventDefault(); event.stopPropagation();
    }
    suspend(){
      this.keys.clear(); this.drag = null; this.store.cancel();
      this.viewer.requestRender();
    }
    dispose(){ this.suspend(); this.listeners.abort(); this.viewer.scene.onPointerObservable.remove(this.pointerObserver); }
  }
  world.FactoryEditor3D = FactoryEditor3D;
})(window);
