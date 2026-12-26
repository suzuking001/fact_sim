(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  // Turn a right angle in a quarter simulation second. Keep the path and
  // distance driven by the sampled Work, including at a connection change.
  function steer(heading,target,elapsed){
    const delta = Math.atan2(Math.sin(target-heading),Math.cos(target-heading));
    const limit = 2 * Math.PI * Math.max(0,elapsed);
    return heading + Math.max(-limit,Math.min(limit,delta));
  }
  function remainingDistance(points,progress){
    let length = 0;
    for(let index = 1; index < points.length; index++){
      const a = points[index - 1], b = points[index];
      length += Math.hypot(b.x - a.x,b.y - a.y,b.z - a.z);
    }
    return length * (1 - progress);
  }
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
    routePosition(route,progress,work){
      const point = view3d.pointOnRoute(route.points,progress);
      if(view3d.isMobileWork(work)) point.y = view3d.routeFloorHeight(route,progress);
      return view3d.vector(point);
    }
    setVisual(entry,work){
      const appearance = view3d.isMobileWork(work) ? work.animation3d : 'box';
      if(entry.appearance === appearance){ this.applyColor(entry,work.modelColor); return; }
      entry.mesh.clear();
      entry.appearance = appearance; entry.animator = null; entry.headingRoute = undefined;
      entry.headingTime = undefined;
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
    update(state, now, renderOnFrame = false){
      const routes = new Map(state.connections.map(connection => [String(connection.id), connection]));
      this.running = state.running;
      const advancing = state.running && state.time > this.lastTime;
      // Interpolate only between sampled simulation times. Pausing and rewinding
      // sample the exact model pose, including transfers that happen at this time.
      this.simulationStep = advancing ? state.time - this.lastTime : 0;
      this.sampleFraction = this.simulationStep ? 0 : 1;
      this.frameTime = state.time - this.simulationStep;
      if(this.cargo && state.time < this.lastTime){
        this.cargo.dispose(this.entries);
        this.cargo = null;
      }
      if(!this.cargo && state.works.some(work => work.contents?.length)) this.cargo = new view3d.WorkerCargo3D(this.scene,this.entries,this.colors);
      const pickups = this.cargo?.beforeUpdate(state.works,this.entries);
      // At slow playback a single model tick can span several render polls.
      this.interval = Math.max(1, Math.min(renderOnFrame ? 1000 : 100, now - this.sampleAt || 50));
      this.sampleAt = now;
      const live = new Set(state.works.filter(work => !work.queueHidden).map(work => work.id));
      for(const [id,entry] of this.entries) if(!live.has(id)) this.remove(id,entry);
      for(const work of state.works){
        if(work.queueHidden) continue;
        let entry = this.entries.get(work.id);
        const position = this.position(work);
        const nextRoute = work.stationary ? null : routes.get(String(work.connectionId));
        const receiving = advancing && work.processing && (work.robotRange || work.jig) &&
          (!entry?.work.processing || entry.work.nodeId !== work.nodeId);
        const initialOperation = receiving ? 0 : work.operationProgress;
        if(!entry){
          const mesh = new view3d.THREE.Group();
          mesh.name = 'work:' + work.id;
          mesh.position.copy(position);
          this.scene.add(mesh);
          entry = { mesh, work, previous:position.clone(), target:position, displayPosition:position.clone(),
            currentProgress:work.progress, previousProgress:work.progress, currentOperationProgress:initialOperation,
            previousOperationProgress:initialOperation, route:null }; this.entries.set(work.id, entry);
        }else{
          const smooth = advancing && !work.stationary && !entry.work.stationary &&
            work.connectionId === entry.work.connectionId && work.routeSignature === entry.work.routeSignature && work.progress >= entry.work.progress;
          const smoothOperation = advancing && work.processing && entry.work.processing && work.nodeId === entry.work.nodeId &&
            work.operationId === entry.work.operationId && work.operationProgress >= entry.work.operationProgress && work.routeSignature === entry.work.routeSignature;
          const transferring = advancing && entry.work.nodeId !== work.nodeId;
          const departing = transferring && !work.stationary && entry.work.nodeId === work.from;
          const arriving = advancing && work.stationary && !entry.work.stationary && work.nodeId === entry.work.nodeId;
          const queueing = advancing && work.queueSlot != null;
          const routeChanged = advancing && (entry.work.connectionId !== work.connectionId ||
            entry.work.stationary !== work.stationary || transferring && work.stationary);
          // An instantaneous process can cross both endpoints within one sample.
          // Interpolate that sample once, never start an independent timer during WAIT.
          entry.skippedProcess = !!(transferring && work.waitingOutput && work.robotRange);
          const ordinaryMotion = !work.jig && !work.robotRange && !entry.work.robotRange;
          const ordinaryHandoff = routeChanged && ordinaryMotion;
          const continuingBridge = advancing && !routeChanged && ordinaryMotion && entry.bridge?.progress < 1;
          // A process boundary can fall between two samples. Finish the old leg
          // through its waypoints before advancing on the next one.
          if(!continuingBridge) entry.handoff = null;
          if((departing || arriving || ordinaryHandoff) && entry.route && !entry.processingRange && !entry.work.jig &&
            (!ordinaryHandoff || entry.displayConnectionId === entry.work.connectionId)){
            entry.handoff = { route:entry.route, progress:entry.currentProgress, connectionId:entry.work.connectionId };
          }
          if(!continuingBridge) entry.bridge = null;
          if(ordinaryHandoff){
            const from = entry.handoff ? this.routePosition(entry.handoff.route,1,entry.work) : entry.displayPosition.clone();
            const to = nextRoute ? this.routePosition(nextRoute,0,work) : position;
            if(from.distanceToSquared(to)>1e-8){
              // The two connections can meet different ports on the same machine.
              entry.bridge = {from,to,at:now,interval:this.interval,progress:0,
                start:entry.handoff ? 0.3 : 0,end:nextRoute ? (entry.handoff ? 0.65 : 0.5) : 1};
            }
          }
          const interpolate = smooth || smoothOperation || arriving || departing || queueing || ordinaryHandoff || continuingBridge;
          entry.previous = interpolate ? entry.displayPosition.clone() : position.clone();
          entry.previousProgress = departing || (ordinaryHandoff || continuingBridge) && nextRoute ? 0 :
            smooth ? entry.currentProgress : work.progress;
          entry.previousOperationProgress = entry.skippedProcess ? 0 : smoothOperation ? entry.currentOperationProgress : initialOperation;
          // Equipment reads this at snapshot time too, before the next interpolated frame.
          entry.currentOperationProgress = entry.previousOperationProgress;
          entry.target = position; entry.work = work;
          if(!interpolate) entry.displayPosition.copy(position);
        }
        entry.route = nextRoute;
        entry.processingRange = work.processing || entry.skippedProcess ? work.robotRange : null;
        this.setVisual(entry,work);
        this.labels.updateWork(work,entry.mesh,entry.labelHeight);
      }
      this.cargo?.update(this.entries,state.time * 1000,advancing,pickups);
      this.lastTime = state.time;
    }
    renderCargo(){ this.cargo?.render(this.frameTime * 1000,this.entries); }
    render(now){
      const progress = this.simulationStep ? Math.max(0,Math.min(1,(now - this.sampleAt) / this.interval)) : 1;
      this.sampleFraction = progress;
      this.frameTime = this.lastTime - this.simulationStep * (1 - progress);

      for(const entry of this.entries.values()){
        const bridge = entry.bridge;
        const motion = bridge ? Math.max(0,Math.min(1,(now-bridge.at)/bridge.interval)) : progress;
        if(bridge) bridge.progress = motion;
        const split = bridge?.start ?? (entry.handoff ? (entry.work.stationary ? 1 : 0.5) : 0);
        const approach = bridge?.end ?? split;
        const crossing = bridge && motion >= split && motion < approach;
        const amount = approach === 1 ? 1 : Math.max(0,(motion - approach) / (1 - approach));
        entry.currentProgress = entry.previousProgress + (entry.work.progress - entry.previousProgress) * amount;
        entry.currentOperationProgress = entry.previousOperationProgress + (entry.work.operationProgress - entry.previousOperationProgress) * amount;
        entry.displayConnectionId = entry.work.connectionId;
        entry.displayProgress = entry.currentProgress;
        // Snapshot changes can replace displayPosition before the next frame is drawn.
        const { x:previousX,z:previousZ } = entry.animator ? entry.mesh.position : entry.displayPosition;
        let route = entry.processingRange ? null : entry.route;
        if(motion < split){
          entry.displayConnectionId = entry.handoff.connectionId;
          entry.displayProgress = entry.handoff.progress + (1 - entry.handoff.progress) * motion / split;
          route = entry.handoff.route;
        }
        const {jig} = entry.work;
        if(jig?.intake && !jig.delivered && entry.currentOperationProgress < view3d.weldingIntakeEnd){
          entry.displayConnectionId = jig.intake.id;
          entry.displayProgress = view3d.easeMotion(entry.currentOperationProgress / view3d.weldingIntakeEnd);
          entry.displayPosition.copy(view3d.vector(view3d.pointOnRoute(jig.intake.points,entry.displayProgress)));
        }else if(jig){
          entry.displayPosition.copy(entry.target);
        }else if(crossing){
          route = null;
          entry.displayConnectionId = null;
          entry.displayPosition.lerpVectors(bridge.from,bridge.to,(motion-split)/(approach-split));
        }else if(route){
          entry.displayPosition.copy(this.routePosition(route,entry.displayProgress,entry.work));
        }else if(entry.processingRange){
          const pose = view3d.robotProcessPose(entry.processingRange,entry.currentOperationProgress,entry.returnFrom);
          entry.displayPosition.copy(pose.holding ? pose.position : pose.work);
        }else entry.displayPosition.lerpVectors(entry.previous,entry.target,motion);
        if(entry.animator){
          const next = entry.displayPosition, p = entry.displayProgress, { animator } = entry;
          const dx = next.x - previousX, dz = next.z - previousZ;
          const distance = this.running ? Math.hypot(dx,dz) : 0;
          const advancing = distance > 0.00001;
          let heading = animator.root.rotation.y;
          if(advancing){
            const target = Math.atan2(dx,dz);
            heading = this.simulationStep && entry.headingTime != null
              ? steer(heading,target,this.frameTime - entry.headingTime) : target;
          }else if(route && (entry.headingTime == null || !this.simulationStep && entry.headingRoute !== entry.displayConnectionId)){
            heading = view3d.routeHeading(route.points,p,heading);
          }
          entry.headingTime = this.frameTime;
          entry.headingRoute = entry.displayConnectionId;
          if(entry.appearance === 'agv'){
            animator.drive(heading,advancing ? distance : 0);
          }else{
            entry.movedThisFrame = advancing;
            animator.root.rotation.y = heading;
            const remaining = route ? remainingDistance(route.points,p) : next.distanceTo(entry.target);
            animator.walk(advancing ? distance : 0,!!route || advancing && motion < 1,remaining);
          }
        }
        this.setWorldPosition(entry);
      }
    }
    setWorldPosition(entry,position = entry.displayPosition){
      const {mesh} = entry;
      mesh.position.copy(position);
      if(mesh.parent !== this.scene){
        // worldToLocal reads render space; cross the world reflection before converting.
        view3d.reflectZ(mesh.position);
        mesh.parent.worldToLocal(mesh.position);
        if(!mesh.matrixAutoUpdate){
          mesh.matrix.setPosition(mesh.position);
          mesh.matrixWorldNeedsUpdate = true;
        }
      }
    }
    attach(id,anchor,position){
      const entry = this.entries.get(id);
      if(!entry) return;
      const parent = anchor || this.scene;
      // Keep the box level in scene coordinates through pickup, wrist rotation and release.
      // A parent change alone decomposes a scaled, reflected world matrix and can tilt the load.
      if(entry.mesh.parent !== parent) parent.add(entry.mesh);
      if(anchor){
        anchor.updateWorldMatrix(true,false);
        entry.mesh.matrixAutoUpdate = false;
        entry.mesh.matrix.copy(anchor.matrixWorld).invert().multiply(this.scene.matrixWorld);
        entry.mesh.matrix.setPosition(0,0,0);
      }else{
        entry.mesh.matrixAutoUpdate = true;
        entry.mesh.quaternion.identity();
        entry.mesh.scale.setScalar(1);
      }
      if(position) entry.displayPosition.copy(position);
      this.setWorldPosition(entry);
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
