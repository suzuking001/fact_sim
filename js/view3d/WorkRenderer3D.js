(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class WorkRenderer3D {
    constructor(scene,labels,colors){
      const T = view3d.THREE;
      this.scene = scene; this.labels = labels; this.colors = colors;
      this.entries = new Map(); this.sampleAt = 0; this.interval = 50;
      this.geometry = new T.BoxGeometry(0.24,0.24,0.24);
      this.material = new T.MeshLambertMaterial({ color:'#bd8b55',emissive:'#271a0d' });
    }
    position(work){
      return view3d.vector(work.position);
    }
    setVisual(entry,work){
      const appearance = view3d.isMobileWork(work) ? work.animation3d : 'box';
      if(entry.appearance === appearance){ this.applyColor(entry,work.modelColor); return; }
      entry.mesh.clear();
      entry.appearance = appearance; entry.animator = null; entry.headingRoute = undefined;
      entry.modelColor = undefined;
      if(appearance === 'agv'){
        this.agvAssets ||= { geometry:view3d.AGVAnimator.makeGeometry(), materials:view3d.AGVAnimator.makeMaterials() };
        const { materials,geometry } = this.agvAssets;
        entry.animator = new view3d.AGVAnimator(entry.mesh,'entity:' + work.id,materials,geometry);
        entry.paintParts = [[entry.animator.chassis,materials.agv,1]];
        entry.labelHeight = 0.71;
      }else if(appearance === 'worker'){
        // A reused Work may have kept its former gripper or AGV orientation after detaching.
        entry.mesh.quaternion.identity();
        entry.mesh.scale.setScalar(1);
        this.workerAssets ||= view3d.WorkerAnimator.makeAssets();
        entry.animator = new view3d.WorkerAnimator(entry.mesh,this.workerAssets);
        const { vest,zipper,pockets } = entry.animator, { materials } = this.workerAssets;
        entry.paintParts = [[vest,materials.vest,1],...[zipper,...pockets].map(mesh => [mesh,materials.vestTrim,0.62])];
        entry.labelHeight = 1.83;
      }else{
        const box = new view3d.THREE.Mesh(this.geometry,this.material);
        entry.mesh.add(box);
        entry.paintParts = [[box,this.material,1]];
        entry.labelHeight = 0.21;
      }
      this.applyColor(entry,work.modelColor);
    }
    applyColor(entry,color){
      if(entry.modelColor === color) return;
      entry.modelColor = color;
      for(const [mesh,material,shade] of entry.paintParts) mesh.material = this.colors.material(material,color,shade);
    }
    update(state, now){
      const routes = new Map(state.connections.map(connection => [String(connection.id), connection]));
      this.running = state.running;
      const advancing = state.running && state.time >= this.lastTime;
      if(!this.cargo && state.works.some(work => work.contents?.length)) this.cargo = new view3d.WorkerCargo3D(this.scene,this.entries,this.colors);
      const pickups = this.cargo?.beforeUpdate(state.works,this.entries);
      this.interval = Math.max(1, Math.min(100, now - this.sampleAt || 50)); this.sampleAt = now;
      const live = new Set(state.works.map(work => work.id));
      for(const recovery of state.recoveries || []){
        if(recovery.robotRange && recovery.workId && recovery.progress < view3d.robotHandoffEnd) live.add(recovery.workId);
      }
      for(const [id,entry] of this.entries) if(!live.has(id)) this.remove(id,entry);
      for(const work of state.works){
        let entry = this.entries.get(work.id);
        const position = this.position(work);
        if(!entry){
          const mesh = new view3d.THREE.Group();
          mesh.name = 'work:' + work.id;
          mesh.position.copy(position);
          this.scene.add(mesh);
          entry = { mesh, work, previous:position.clone(), target:position, displayPosition:position.clone(),
            currentProgress:work.progress, previousProgress:work.progress, currentOperationProgress:work.operationProgress,
            previousOperationProgress:work.operationProgress, route:null }; this.entries.set(work.id, entry);
        }else{
          const smooth = advancing && !work.stationary && !entry.work.stationary &&
            work.connectionId === entry.work.connectionId && work.routeSignature === entry.work.routeSignature && work.progress >= entry.work.progress;
          const smoothOperation = advancing && work.processing && entry.work.processing && work.nodeId === entry.work.nodeId &&
            work.operationId === entry.work.operationId && work.operationProgress >= entry.work.operationProgress && work.routeSignature === entry.work.routeSignature;
          const departing = advancing && !work.stationary && entry.work.nodeId === work.from && entry.work.nodeId !== work.nodeId;
          const arriving = advancing && work.stationary && !entry.work.stationary && work.nodeId === entry.work.nodeId;
          // A process boundary can fall between two samples. Finish the old leg
          // through its waypoints before advancing on the next one.
          entry.handoff = null;
          if((departing || arriving) && entry.route && !entry.processingRange){
            entry.handoff = { route:entry.route, progress:entry.currentProgress, connectionId:entry.work.connectionId };
          }
          entry.previous = smooth || smoothOperation || arriving || departing ? entry.displayPosition.clone() : position.clone();
          entry.previousProgress = departing ? 0 : smooth ? entry.currentProgress : work.progress;
          entry.previousOperationProgress = departing ? 0 : smoothOperation ? entry.currentOperationProgress : work.operationProgress;
          // Equipment reads this at snapshot time too, before the next interpolated frame.
          entry.currentOperationProgress = entry.previousOperationProgress;
          entry.target = position; entry.work = work;
          if(!smooth && !smoothOperation && !departing && !arriving) entry.displayPosition.copy(position);
        }
        entry.route = work.stationary ? null : routes.get(String(work.connectionId));
        entry.processingRange = work.processing ? work.robotRange : null;
        this.setVisual(entry,work);
        this.labels.updateWork(work,entry.mesh,entry.labelHeight);
      }
      this.cargo?.update(this.entries,now,advancing,pickups);
      this.lastTime = state.time;
    }
    renderCargo(now){ this.cargo?.render(now,this.entries); }
    render(now){
      const progress = Math.max(0, Math.min(1, (now - this.sampleAt) / this.interval));
      this.frameProgress = progress;
      for(const entry of this.entries.values()){
        const split = entry.handoff ? (entry.work.stationary ? 1 : 0.5) : 0;
        const amount = split === 1 ? 1 : Math.max(0,(progress - split) / (1 - split));
        entry.currentProgress = entry.previousProgress + (entry.work.progress - entry.previousProgress) * amount;
        entry.currentOperationProgress = entry.previousOperationProgress + (entry.work.operationProgress - entry.previousOperationProgress) * amount;
        entry.displayConnectionId = entry.work.connectionId;
        entry.displayProgress = entry.currentProgress;
        // Snapshot changes can replace displayPosition before the next frame is drawn.
        const { x:previousX,z:previousZ } = entry.appearance === 'worker' ? entry.mesh.position : entry.displayPosition;
        let route = entry.processingRange ? null : entry.route;
        if(progress < split){
          entry.displayConnectionId = entry.handoff.connectionId;
          entry.displayProgress = entry.handoff.progress + (1 - entry.handoff.progress) * progress / split;
          route = entry.handoff.route;
        }
        const {jig,weldingSource} = entry.work;
        if(jig?.intake && !jig.upstreamRange && entry.currentOperationProgress < view3d.weldingIntakeEnd){
          entry.displayConnectionId = jig.intake.id;
          entry.displayProgress = view3d.easeMotion(entry.currentOperationProgress / view3d.weldingIntakeEnd);
          entry.displayPosition.copy(view3d.vector(view3d.pointOnRoute(jig.intake.points,entry.displayProgress)));
        }else if(jig){
          entry.displayPosition.copy(entry.target);
        }else if(route){
          const point = view3d.pointOnRoute(route.points,entry.displayProgress);
          if(entry.animator) point.y = view3d.routeFloorHeight(route,entry.displayProgress);
          entry.displayPosition.copy(view3d.vector(point));
        }else if(entry.processingRange){
          const pose = view3d.robotProcessPose(entry.processingRange,entry.currentOperationProgress);
          if(!pose.holding && weldingSource){
            const fraction = view3d.easeMotion((entry.currentOperationProgress / view3d.robotPickupEnd - 0.67) / 0.33);
            entry.displayPosition.copy(weldingSource.position).lerp(view3d.vector(entry.processingRange.pickup),fraction);
          }else entry.displayPosition.copy(pose.holding ? pose.position : entry.processingRange.pickup);
        }else entry.displayPosition.lerpVectors(entry.previous,entry.target,progress);
        if(entry.animator){
          const next = entry.displayPosition, p = entry.displayProgress, { animator } = entry;
          const dx = next.x - previousX, dz = next.z - previousZ;
          const distance = this.running ? Math.hypot(dx,dz) : 0;
          const heading = animator.root.rotation.y;
          if(entry.appearance === 'agv'){
            animator.drive(route ? view3d.routeHeading(route.points,p,heading) : heading,route ? distance : 0);
          }else{
            // Match the displacement already drawn this frame, including across a corner or handoff.
            const advancing = distance > 0.00001;
            entry.movedThisFrame = advancing;
            if(advancing) animator.root.rotation.y = Math.atan2(dx,dz);
            else if(route && entry.headingRoute !== entry.displayConnectionId){
              animator.root.rotation.y = view3d.routeHeading(route.points,p,heading);
            }
            entry.headingRoute = entry.displayConnectionId;
            animator.walk(advancing ? distance : 0,this.running && (!!route || advancing && progress < 1));
          }
        }
        this.setWorldPosition(entry);
      }
    }
    setWorldPosition(entry,position = entry.displayPosition){
      const {mesh} = entry;
      mesh.position.copy(position);
      if(mesh.parent !== this.scene){
        mesh.position.z = -mesh.position.z;
        mesh.parent.worldToLocal(mesh.position);
      }
    }
    attach(id,anchor,position){
      const entry = this.entries.get(id);
      if(!entry) return;
      const parent = anchor || this.scene;
      if(entry.mesh.parent !== parent) parent.attach(entry.mesh);
      this.setWorldPosition(entry,position);
    }
    detachAll(){
      for(const [id,entry] of this.entries) if(entry.mesh.parent !== this.scene) this.attach(id,null);
    }
    remove(id,entry){
      this.labels.removeWork(id);
      entry.mesh.removeFromParent();
      this.entries.delete(id);
    }
    dispose(){
      this.cargo?.dispose(this.entries);
      for(const [id,entry] of this.entries) this.remove(id,entry);
      for(const assets of [this.agvAssets,this.workerAssets]){
        if(!assets) continue;
        Object.values(assets.geometry).forEach(geometry => geometry.dispose());
        Object.values(assets.materials).forEach(material => material.dispose());
      }
      this.material.dispose(); this.geometry.dispose();
    }
  }
  view3d.WorkRenderer3D = WorkRenderer3D;
})(window);
