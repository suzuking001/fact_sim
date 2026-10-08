(function(root){
  'use strict';
  const world = root.FactSim3D;
  class RouteEditor3D {
    constructor(editor){
      this.editor = editor; this.store = editor.store; this.connectionId = null; this.selectedPoint = -1;
      this.handles = []; this.signature = ''; this.adding = false; this.drag = null;
      const B = root.BABYLON;
      this.material = new B.StandardMaterial('route-point-material', editor.viewer.scene);
      this.material.diffuseColor = B.Color3.FromHexString('#db842b'); this.material.emissiveColor = new B.Color3(0.25,0.1,0);
    }
    points(){ return this.store.getData().routes.find(route => String(route.connectionId) === String(this.connectionId))?.points || []; }
    select(id){ this.cancel(); this.connectionId = id; this.selectedPoint = -1; this.signature = ''; }
    sync(){
      const connection = this.editor.viewer.state?.connections.find(item => String(item.id) === String(this.connectionId));
      if(this.connectionId !== null && !connection){ this.select(null); }
      const points = this.points();
      if(this.selectedPoint >= points.length) this.selectedPoint = points.length - 1;
      const signature = JSON.stringify([this.editor.editable(), this.connectionId, points, this.selectedPoint]);
      if(signature === this.signature) return;
      this.signature = signature; this.clearHandles();
      if(!this.editor.editable() || this.connectionId === null) return;
      points.forEach((point, index) => {
        const handle = root.BABYLON.MeshBuilder.CreateSphere('route-point-' + index, { diameter:index === this.selectedPoint ? 0.35 : 0.23, segments:8 }, this.editor.viewer.scene);
        handle.position.set(point.x, point.y, point.z); handle.material = this.material;
        handle.metadata = { routePoint:index, connectionId:this.connectionId }; this.handles.push(handle);
      });
    }
    add(){ if(this.editor.editable() && this.connectionId !== null){ this.adding = true; this.editor.ui.refresh(); } }
    pointerDown(event){
      const metadata = event.pickInfo?.pickedMesh?.metadata || {};
      if(metadata.routePoint !== undefined && String(metadata.connectionId) === String(this.connectionId)){
        this.selectedPoint = metadata.routePoint;
        const point = this.points()[this.selectedPoint], ground = this.editor.groundPoint(event.event);
        if(ground && this.store.begin()) this.drag = { offset:{ x:point.x - ground.x, z:point.z - ground.z }, y:point.y };
        this.editor.viewer.canvas.setPointerCapture?.(event.event.pointerId); this.editor.sync(); return true;
      }
      if(!this.adding) return false;
      const point = this.editor.groundPoint(event.event);
      if(point){
        const connection = this.editor.viewer.state.connections.find(item => String(item.id) === String(this.connectionId));
        point.y = connection?.points[0]?.y || 0;
        const snapped = this.store.snap(point); snapped.y = point.y;
        const points = [...this.points(), snapped];
        this.store.setRoute(this.connectionId, points); this.selectedPoint = points.length - 1;
        this.adding = false; this.editor.skipTap = true; this.editor.sync();
      }
      return true;
    }
    pointerMove(event){
      if(!this.drag) return false;
      const ground = this.editor.groundPoint(event.event); if(!ground) return true;
      const points = this.points().map(point => ({ ...point }));
      points[this.selectedPoint] = this.store.snap({ x:ground.x + this.drag.offset.x, y:this.drag.y, z:ground.z + this.drag.offset.z });
      points[this.selectedPoint].y = this.drag.y;
      this.store.setRoute(this.connectionId, points, true); return true;
    }
    pointerUp(){ if(this.drag){ this.drag = null; this.store.commit(); this.editor.skipTap = true; } }
    updatePoint(point){
      if(this.selectedPoint < 0) return;
      const points = this.points().map(item => ({ ...item })); points[this.selectedPoint] = point;
      this.store.setRoute(this.connectionId, points); this.editor.sync();
    }
    removeSelectedPoint(){
      if(this.selectedPoint < 0) return;
      this.store.setRoute(this.connectionId, this.points().filter((_, index) => index !== this.selectedPoint)); this.selectedPoint = -1; this.editor.sync();
    }
    clearHandles(){ this.handles.forEach(mesh => mesh.dispose()); this.handles = []; }
    cancel(){ this.adding = false; this.drag = null; this.signature = ''; this.clearHandles(); }
    dispose(){ this.clearHandles(); this.material.dispose(); }
  }
  world.RouteEditor3D = RouteEditor3D;
})(window);
