// Rendering-only orchestration. No graph objects, admissions or transport capacity.
(function(root){
  'use strict';
  const world = root.FactSim3D;
  // Keep the real meshes in their joint hierarchy for picking, selection and
  // tool attachment. Only their draw submissions are shared across machines.
  class EquipmentBatches {
    constructor(scene,T){
      this.scene = scene;
      this.batches = new Map();
      this.inverse = new T.Matrix4();
      this.local = new T.Matrix4();
      this.frustum = new T.Frustum();
      this.clip = new T.Matrix4();
      this.bounds = new T.Sphere();
    }
    begin(camera){
      this.inverse.copy(this.scene.matrixWorld).invert();
      this.frustum.setFromProjectionMatrix(this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      for(const batch of this.batches.values()) batch.sources.length = 0;
    }
    add(mesh,geometry = mesh.geometry){
      // Each arm casting has vertex colors and the same material. Fixture boxes
      // share a unit cube and are grouped by their distinct paint materials.
      const key = geometry.attributes.color ? geometry : mesh.material;
      let batch = this.batches.get(key);
      if(!batch){
        batch = {geometry,material:mesh.material,sources:[],instances:null};
        this.batches.set(key,batch);
      }
      batch.sources.push(mesh);
      mesh.visible = false;
      mesh.userData.pickWhenHidden = true;
    }
    flush(){
      const T = world.THREE;
      for(const [key,batch] of this.batches){
        const {sources,geometry,material} = batch;
        let mesh = batch.instances;
        if(!sources.length){
          if(mesh){ mesh.removeFromParent(); mesh.dispose(); }
          this.batches.delete(key);
          continue;
        }
        if(!mesh || mesh.instanceMatrix.count < sources.length){
          if(mesh){ mesh.removeFromParent(); mesh.dispose(); }
          mesh = new T.InstancedMesh(geometry,material,T.MathUtils.ceilPowerOfTwo(sources.length));
          mesh.name = 'equipment-instances';
          mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
          // Objects are culled before collecting instances. The arm moves each frame.
          mesh.frustumCulled = false;
          this.scene.add(mesh);
          batch.instances = mesh;
        }
        mesh.count = sources.length;
        for(let i = 0; i < sources.length; i++){
          this.local.multiplyMatrices(this.inverse,sources[i].matrixWorld);
          mesh.setMatrixAt(i,this.local);
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    dispose(){
      for(const {instances} of this.batches.values()){
        instances?.removeFromParent();
        instances?.dispose();
      }
      this.batches.clear();
    }
  }

  class EquipmentAnimationController {
    constructor(scene, nodes, works, colors){
      this.scene = scene; this.nodes = nodes; this.works = works; this.robots = new Map();
      this.colors = colors;
      this.robotParts = new Map();
      this.weldingCells = new Map();
      this.conveyors = new Map();
      this.stationaryWorks = new Map();
      this.returns = new Map();
      const T = world.THREE;
      this.materials = {robot:new T.MeshLambertMaterial({vertexColors:true,emissive:'#211b0a'})};
      this.cameraPosition = new T.Vector3();
      this.instances = new EquipmentBatches(scene,T);
    }
    prepare(camera,canvasHeight){
      const armCount = this.robots.size + 2 * this.weldingCells.size;
      const batch = armCount >= 6 && camera.projectionMatrix ? this.instances : null;
      if(batch){
        this.scene.updateWorldMatrix(true,true);
        batch.begin(camera);
      }else if(this.instances.batches.size) this.instances.dispose();
      const near = 5.5 * canvasHeight / 700 / Math.tan(camera.fov * Math.PI / 360) * Math.tan(0.4);
      const prepareArm = robot => {
        if(batch) this.cameraPosition.setFromMatrixPosition(robot.root.matrixWorld);
        else robot.root.getWorldPosition(this.cameraPosition);
        const distance = this.cameraPosition.distanceToSquared(camera.position);
        const scale = robot.root.matrixWorld.getMaxScaleOnAxis();
        const limit = near * robot.size * scale;
        const close = distance <= limit * limit;
        robot.setDetail(close);
        const group = batch && !close;
        const overview = distance > (limit * 4) ** 2;
        const visible = !group || batch.frustum.intersectsSphere(batch.bounds.set(this.cameraPosition,3.6 * scale));
        if(!group) robot.statusLamp.visible = true;
        else if(visible) batch.add(robot.statusLamp);
        else robot.statusLamp.visible = false;
        for(const {mesh,shared} of robot.assemblies){
          if(!group) mesh.visible = true;
          else if(visible) batch.add(mesh,overview ? shared.overview : shared.distant);
          else mesh.visible = false;
        }
      };
      for(const robot of this.robots.values()) prepareArm(robot);
      for(const cell of this.weldingCells.values()){
        for(const {robot} of cell.robots) prepareArm(robot);
        const visible = !batch || batch.frustum.intersectsSphere(batch.bounds.set(
          this.cameraPosition.setFromMatrixPosition(cell.fixture.matrixWorld),Math.max(1,cell.height) * cell.root.matrixWorld.getMaxScaleOnAxis()));
        for(const mesh of cell.hardware){
          if(!batch) mesh.visible = true;
          else if(visible) batch.add(mesh);
          else mesh.visible = false;
        }
      }
      batch?.flush();
    }
    update(state,renderOnFrame = false){
      const robotIds = new Set(), weldingIds = new Set();
      const conveyorReceivers = new Set(state.connections.filter(connection => connection.transport === 'conveyor').map(connection => String(connection.to)));
      for(const object of state.nodes){
        const entry = this.nodes.entries.get(object.id); if(!entry) continue;
        const enabled = object.animation.type === 'robot' && !entry.model;
        const welding = world.isWeldingCell(object);
        entry.mesh.visible = !enabled && !welding && !conveyorReceivers.has(String(object.nodeId));
        if(entry.model) entry.model.visible = !welding;
        if(welding){
          weldingIds.add(object.id);
          let cell = this.weldingCells.get(object.id);
          if(!cell || cell.color !== object.animation.color){
            cell?.dispose();
            this.weldingAssets ||= world.WeldingCellAnimator.makeAssets();
            cell = new world.WeldingCellAnimator(entry.parent,object,this.materials,this.robotParts,this.weldingAssets);
            this.weldingCells.set(object.id,cell);
          }
          cell.setObject(object);
        }
        if(!enabled) continue;
        robotIds.add(object.id);
        let robot = this.robots.get(object.id);
        if(!robot || robot.color !== object.animation.color){
          robot?.dispose();
          robot = new world.RobotAnimator(entry.parent,object,this.materials,this.robotParts);
          this.robots.set(object.id,robot);
        }
        robot.object = object;
        robot.statusLamp.material = entry.stateMaterial;
        robot.setSelected(entry.outline.visible);
      }
      for(const [id,robot] of this.robots) if(!robotIds.has(id)){ robot.dispose(); this.robots.delete(id); }
      for(const [id,cell] of this.weldingCells) if(!weldingIds.has(id)){ cell.dispose(); this.weldingCells.delete(id); }
      this.connections = new Map(state.connections.map(connection => [String(connection.id),connection]));
      const objects = new Map(state.nodes.map(object => [String(object.nodeId),object]));
      this.updateConveyors(objects);
      this.weldingDepartures = new Map();
      const previousWorks = this.stationaryWorks;
      this.stationaryWorks = new Map();
      for(const work of state.works){
        if(world.isMobileWork(work)) continue;
        const nodeId = String(work.nodeId);
        if(work.weldingSource) this.weldingDepartures.set(String(work.weldingSource.nodeId),work);
        if(work.stationary || work.processing){
          const current = this.stationaryWorks.get(nodeId);
          if(!current || !current.processing && (work.processing || work.waitingOutput && !current.waitingOutput)){
            this.stationaryWorks.set(nodeId,work);
          }
        }
      }
      const previous = this.returns;
      this.returns = new Map();
      for(const timer of state.recoveries || []){
        const nodeId = String(timer.nodeId);
        if(!this.robots.has(objects.get(nodeId)?.id)) continue;
        const last = previous.get(nodeId);
        const released = this.works.simulationStep > 0 && previousWorks.get(nodeId)?.robotRange;
        const start = last?.id === timer.id && last.progress <= timer.progress ? last.current :
          released ? 0 : timer.progress;
        this.returns.set(nodeId,{...timer,start,current:start});
      }
      for(const robot of this.robots.values()){
        const key = String(robot.object.nodeId);
        robot.returnMotion = this.returns.get(key);
        const work = this.stationaryWorks.get(key), prior = previousWorks.get(key);
        const released = this.works.simulationStep > 0 && prior?.id !== work?.id &&
          (prior?.processing || prior?.waitingOutput) ? prior.robotRange : null;
        // With no timer and no successor, finish the empty return in this sample.
        robot.idleFrom = !work && !robot.returnMotion ? released : null;
        if(!work?.processing || !work.robotRange) continue;
        const entry = this.works.entries.get(work.id);
        if(!entry) continue;
        const same = prior?.id === work.id && prior.operationId === work.operationId;
        if(same && prior.operationProgress <= work.operationProgress) continue;
        entry.returnFrom = released;
      }
      if(!renderOnFrame) this.render();
    }
    updateConveyors(objects){
      for(const [id,belt] of this.conveyors){
        if(this.connections.get(id)?.transport === 'conveyor') continue;
        belt.dispose(); this.conveyors.delete(id);
      }
      for(const [id,connection] of this.connections){
        if(connection.transport !== 'conveyor') continue;
        const receiver = objects.get(String(connection.to));
        const signature = JSON.stringify([connection.points,connection.floorFrom,connection.floorTo,receiver.id,receiver.animation.color]);
        const belt = this.conveyors.get(id);
        if(belt?.signature === signature) continue;
        belt?.dispose();
        this.conveyorAssets ||= world.ConveyorAnimator.makeAssets();
        const next = new world.ConveyorAnimator(this.scene,connection,receiver,this.conveyorAssets,this.colors);
        next.signature = signature;
        this.conveyors.set(id,next);
      }
    }
    render(){
      for(const robot of this.robots.values()){
        const object = robot.object, work = this.stationaryWorks.get(String(object.nodeId));
        const entry = work && this.works.entries.get(work.id);
        const motion = robot.returnMotion;
        const range = work?.robotRange || motion?.robotRange || object.robotRange;
        if(work?.robotRange && (work.processing || entry?.skippedProcess && entry.currentOperationProgress < 1)){
          const pose = world.robotProcessPose(range,entry?.currentOperationProgress ?? work.operationProgress,entry?.returnFrom);
          const reached = robot.aim(pose.position,pose.state,work.id,pose.yaw);
          this.works.attach(work.id,pose.holding && reached ? robot.tool : null,pose.holding ? pose.position : pose.work);
        }else if(work?.waitingOutput && work.robotRange){
          const pose = range.outputPose;
          const reached = robot.aim(pose.position,'UNLOAD',work.id,pose.yaw,pose.joints);
          this.works.attach(work.id,reached ? robot.tool : null,pose.work);
        }else if(motion && !motion.ready){
          motion.current = motion.start + (motion.progress - motion.start) * this.works.sampleFraction;
          const pose = world.robotRecoveryPose(range,motion.current);
          robot.aim(pose.position,'RECOVERY',null,pose.yaw);
        }else{
          const pose = robot.idleFrom && this.works.sampleFraction < 1
            ? world.robotRecoveryPose(robot.idleFrom,this.works.sampleFraction,range) : range.inputPose;
          robot.aim(pose.position,'IDLE',null,pose.yaw,pose.joints);
        }
      }
      for(const cell of this.weldingCells.values()){
        const nodeId = String(cell.object.nodeId), work = this.stationaryWorks.get(nodeId);
        const entry = work && this.works.entries.get(work.id);
        const progress = entry?.currentOperationProgress ?? 0;
        const placed = !!entry && (!work.jig.intake || progress >= world.weldingIntakeEnd);
        // Release any transport anchor at the end of the intake and seat the same Work on the fixture.
        if(placed) this.works.attach(work.id,null,work.jig.position);
        const departing = this.weldingDepartures.get(nodeId);
        const outgoing = departing && this.works.entries.get(departing.id);
        cell.pose(work,placed,!!outgoing && this.workAtJig(outgoing,departing.weldingSource.position),progress);
      }
      if(this.conveyors.size){
        const loads = new Map();
        for(const entry of this.works.entries.values()){
          const route = String(entry.displayConnectionId);
          if(entry.animator || !this.conveyors.has(route)) continue;
          if(!loads.has(route) || entry.displayProgress > loads.get(route).displayProgress) loads.set(route,entry);
        }
        for(const [route,belt] of this.conveyors) belt.render(loads.get(route));
      }
    }
    workAtJig(entry,point){
      const { mesh } = entry;
      return mesh.parent === this.scene && Math.hypot(mesh.position.x - point.x,mesh.position.y - point.y,mesh.position.z - point.z) < 0.035;
    }
    dispose(){
      this.works.detachAll();
      this.instances.dispose();
      for(const robot of this.robots.values()) robot.dispose();
      for(const cell of this.weldingCells.values()) cell.dispose();
      this.weldingCells.clear();
      for(const belt of this.conveyors.values()) belt.dispose();
      this.conveyors.clear();
      if(this.conveyorAssets) Object.values(this.conveyorAssets).forEach(asset => asset.dispose());
      if(this.weldingAssets){
        this.weldingAssets.box.dispose(); this.weldingAssets.sparks.dispose(); this.weldingAssets.sparkMaterial.dispose();
        Object.values(this.weldingAssets.materials).forEach(material => material.dispose());
      }
      this.robots.clear(); this.stationaryWorks.clear(); this.returns.clear(); this.materials.robot.dispose();
      this.materials.statusBox?.dispose();
    }
  }
  world.EquipmentAnimationController = EquipmentAnimationController;
})(window);
