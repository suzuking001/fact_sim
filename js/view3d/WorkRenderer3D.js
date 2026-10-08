(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class WorkRenderer3D {
    constructor(scene){
      const B = root.BABYLON;
      this.entries = new Map(); this.sampleAt = 0; this.interval = 50;
      this.prototype = B.MeshBuilder.CreateBox('work-prototype', { size:0.24 }, scene);
      const material = new B.StandardMaterial('work-material', scene);
      material.diffuseColor = B.Color3.FromHexString('#555a64'); material.emissiveColor = B.Color3.FromHexString('#202124');
      this.prototype.material = material; this.prototype.isVisible = false; this.prototype.isPickable = false;
    }
    position(work){
      return view3d.vector(work.position);
    }
    update(state, now){
      this.detachAll();
      const objects = new Map(state.nodes.filter(object => object.nodeId !== null).map(object => [String(object.nodeId),object]));
      const routes = new Map(state.connections.map(connection => [String(connection.id), connection.points]));
      this.interval = Math.max(1, Math.min(100, now - this.sampleAt || 50)); this.sampleAt = now;
      const live = new Set(state.works.map(work => work.id));
      for(const [id, entry] of this.entries) if(!live.has(id)){ entry.mesh.dispose(); this.entries.delete(id); }
      for(const work of state.works){
        let entry = this.entries.get(work.id);
        const position = this.position(work);
        if(!entry){
          const mesh = this.prototype.createInstance('work:' + work.id); mesh.isPickable = false;
          mesh.position.copyFrom(position);
          entry = { mesh, work, previous:position.clone(), target:position, displayPosition:position.clone(),
            currentProgress:work.progress, previousProgress:work.progress, currentOperationProgress:work.operationProgress,
            previousOperationProgress:work.operationProgress, route:null }; this.entries.set(work.id, entry);
        }else{
          // Smooth only on the same active route. Reset, holding, and route changes
          // snap to the authoritative position, never inventing simulation time.
          const smooth = state.running && !work.stationary && !entry.work.stationary &&
            work.connectionId === entry.work.connectionId && work.routeSignature === entry.work.routeSignature && work.progress >= entry.work.progress;
          const smoothOperation = state.running && work.processing && entry.work.processing && work.nodeId === entry.work.nodeId &&
            work.operationId === entry.work.operationId && work.operationProgress >= entry.work.operationProgress && work.routeSignature === entry.work.routeSignature;
          entry.previous = smooth || smoothOperation ? entry.displayPosition.clone() : position.clone();
          entry.previousProgress = smooth ? entry.currentProgress : work.progress;
          entry.previousOperationProgress = smoothOperation ? entry.currentOperationProgress : work.operationProgress;
          entry.route = smooth ? routes.get(String(work.connectionId)) : null;
          entry.target = position; entry.work = work;
          if(!smooth && !smoothOperation) entry.displayPosition.copyFrom(position);
        }
        const object = objects.get(String(work.nodeId));
        entry.processingObject = work.processing && object?.animation.type === 'robot' ? object : null;
      }
    }
    render(now){
      const progress = Math.max(0, Math.min(1, (now - this.sampleAt) / this.interval));
      for(const entry of this.entries.values()){
        entry.currentProgress = entry.previousProgress + (entry.work.progress - entry.previousProgress) * progress;
        entry.currentOperationProgress = entry.previousOperationProgress + (entry.work.operationProgress - entry.previousOperationProgress) * progress;
        if(entry.processingObject) entry.displayPosition.copyFrom(view3d.vector(view3d.robotWorkTarget(entry.processingObject,{ ...entry.work, operationProgress:entry.currentOperationProgress }).position));
        else if(entry.route) entry.displayPosition.copyFrom(view3d.vector(view3d.pointOnRoute(entry.route, entry.currentProgress)));
        else root.BABYLON.Vector3.LerpToRef(entry.previous, entry.target, progress, entry.displayPosition);
        this.setWorldPosition(entry);
      }
    }
    setWorldPosition(entry){
      const B = root.BABYLON, parent = entry.mesh.parent;
      entry.mesh.position.copyFrom(parent ? B.Vector3.TransformCoordinates(entry.displayPosition,B.Matrix.Invert(parent.computeWorldMatrix(true))) : entry.displayPosition);
      entry.mesh.computeWorldMatrix(true);
    }
    attach(id, anchor){
      const entry = this.entries.get(id); if(!entry) return;
      if(entry.mesh.parent !== anchor) entry.mesh.setParent(anchor);
      this.setWorldPosition(entry);
    }
    detachAll(){ for(const entry of this.entries.values()) if(entry.mesh.parent) entry.mesh.setParent(null); }
    dispose(){
      this.detachAll();
      for(const entry of this.entries.values()) entry.mesh.dispose();
      this.entries.clear(); this.prototype.material.dispose(); this.prototype.dispose();
    }
  }
  view3d.WorkRenderer3D = WorkRenderer3D;
})(window);
