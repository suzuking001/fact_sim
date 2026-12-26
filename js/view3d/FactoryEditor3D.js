(function(root){
  'use strict';
  const App = root.App, world = root.FactSim3D;
  class FactoryEditor3D {
    constructor(viewer, store){
      this.viewer = viewer; this.store = store; this.mode = 'view';
      this.selectedObjectId = null; this.keys = new Set(); this.lastSelection = ''; this.drag = null;
      this.listeners = new AbortController(); const options = { signal:this.listeners.signal };
      this.ui = new world.FactoryEditorUI(this);
      this.gizmo = new world.TransformGizmo3D(viewer);
      viewer.canvas.addEventListener('lostpointercapture', event => {
        if(this.drag?.pointerId === event.pointerId) this.suspend();
      }, options);
      viewer.canvas.addEventListener('pointercancel', () => this.suspend(), { ...options, capture:true });
      root.addEventListener('keydown', event => this.keydown(event), options);
      root.addEventListener('keyup', event => this.keys.delete(event.key.toLowerCase()), options);
      root.addEventListener('blur', () => this.suspend(), options);
      viewer.canvas.addEventListener('contextmenu', event => event.preventDefault(), options);
      for(const type of ['pointermove','pointerup']){
        viewer.canvas.addEventListener(type,event => this.pointer(event),options);
      }
      viewer.options.selectedObjectId = () => this.selectedObjectId;
      viewer.options.onLeftPress = event => this.beginDrag(event);
      viewer.options.onPick = (metadata, event) => this.pick(metadata, event);
      viewer.options.onFrame = delta => {
        viewer.camera.move(this.keys, delta);
        this.gizmo.render(this.selectedObjectId && store.canEdit() && viewer.nodes.entries.get(this.selectedObjectId),this.drag);
      };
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
      if(!this.store.canEdit() && (this.drag || this.mode === 'edit')){ this.setMode('view'); return; }
      const ids = App.visualization.getSelection(), selection = JSON.stringify(ids);
      if(selection !== this.lastSelection){
        this.lastSelection = selection;
        this.selectedObjectId = ids.length ? this.store.objectForNode(ids[0])?.id || null : null;
      }
      if(this.selectedObjectId && !this.viewer.nodes.entries.has(this.selectedObjectId)) this.selectedObjectId = null;
      this.ui.refresh(); this.viewer.requestRender();
    }
    groundPoint(event, level = 0){
      const T = world.THREE;
      const plane = new T.Plane(new T.Vector3(0,1,0),-level);
      const point = this.viewer.ray(event).intersectPlane(plane,new T.Vector3());
      // Raycast hits are in render space; the editor stores layout positions.
      if(point) world.reflectZ(point);
      return point;
    }
    beginDrag(event){
      if(this.drag) return true;
      if(!this.active() || !this.store.canEdit() || !event.isPrimary) return false;
      const editing = this.editable();
      if(!editing && (event.ctrlKey || event.metaKey || !this.selectedObjectId)) return false;
      const handle = this.gizmo.hit(event) || 'floor';
      const id = handle === 'floor' ? this.viewer.pick(event).objectId : this.selectedObjectId;
      // Leave the background and unselected equipment available for camera panning.
      if(!editing && id !== this.selectedObjectId) return false;
      const object = this.store.object(id);
      if(!object) return editing;
      const drag = { id, handle, pointerId:event.pointerId, x:event.clientX, y:event.clientY,
        position:object.position };
      if(handle === 'floor'){
        drag.start = this.groundPoint(event,object.position.y);
        if(!drag.start) return editing;
        if(editing) this.select(id);
      }else drag.axis = this.gizmo.directions[handle].pixels;
      this.drag = drag;
      this.viewer.canvas.setPointerCapture(event.pointerId);
      return true;
    }
    pointer(input){
      if(!this.drag){
        if(input.type === 'pointermove' && !input.buttons && this.gizmo.center) this.gizmo.highlight(this.gizmo.hit(input));
        return;
      }
      if(input.pointerId !== this.drag.pointerId) return;
      if(!this.store.canEdit()){ this.suspend(); return; }
      if(input.type === 'pointerup'){
        this.drag = null;
        this.store.commit();
        this.viewer.requestRender();
        return;
      }
      const { id, handle, start, position, axis, x, y } = this.drag;
      const dx = input.clientX - x, dy = input.clientY - y;
      if(!this.store.transaction && Math.hypot(dx,dy) < 4) return;
      const current = this.store.object(id);
      if(!current || !this.store.begin()) return;
      let next;
      if(handle === 'floor'){
        const point = this.groundPoint(input,position.y);
        if(!point) return;
        next = this.store.snap({ x:position.x + point.x - start.x, y:position.y, z:position.z + point.z - start.z });
        next.y = position.y;
      }else{
        const distance = (dx * axis.x + dy * axis.y) / axis.lengthSq();
        const snapped = this.store.snap({ ...position,[handle]:position[handle] + distance });
        next = { ...position,[handle]:snapped[handle] };
      }
      if(['x','y','z'].some(key => current.position[key] !== next[key])) this.store.update(id,{ position:next },true);
    }
    keydown(event){
      if(!this.active() || event.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
      const key = event.key.toLowerCase(), modifier = event.ctrlKey || event.metaKey;
      if(['w','a','s','d','shift'].includes(key) && !modifier){ this.keys.add(key); this.viewer.requestRender(); event.preventDefault(); return; }
      if(key === 'escape'){
        if(this.drag) this.suspend();
        else if(this.editable()) this.setMode('view');
        else if(this.selectedObjectId) this.select(null);
        else return;
        event.preventDefault(); return;
      }
      if(!modifier || !['z','y'].includes(key) || this.drag || !this.store.canEdit() || !this.viewer.nodes.entries.size) return;
      if(key === 'y' || event.shiftKey) this.store.redo();
      else this.store.undo();
      event.preventDefault(); event.stopPropagation();
    }
    suspend(){
      const pointerId = this.drag?.pointerId;
      this.keys.clear(); this.drag = null; this.store.cancel();
      if(pointerId !== undefined && this.viewer.canvas.hasPointerCapture(pointerId)) this.viewer.canvas.releasePointerCapture(pointerId);
      this.viewer.camera.cancel();
      this.viewer.requestRender();
    }
    dispose(){ this.suspend(); this.listeners.abort(); this.gizmo.dispose(); }
  }
  world.FactoryEditor3D = FactoryEditor3D;
})(window);
