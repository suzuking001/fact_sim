// Rendering-only orchestration. No graph objects, admissions or transport capacity.
(function(root){
  'use strict';
  const world = root.FactSim3D;
  class EquipmentAnimationController {
    constructor(scene, nodes, works, colors){
      this.scene = scene; this.nodes = nodes; this.works = works; this.robots = new Map(); this.vehicles = new Map();
      this.colors = colors;
      this.robotParts = new Map();
      this.weldingCells = new Map();
      this.stationaryWorks = new Map();
      this.returns = new Map();
      const T = world.THREE;
      this.materials = {
        robot:new T.MeshLambertMaterial({ vertexColors:true,emissive:'#211b0a' }),
        ...world.AGVAnimator.makeMaterials()
      };
      this.vehicleGeometry = world.AGVAnimator.makeGeometry();
      this.cameraPosition = new T.Vector3();
    }
    prepare(camera,canvasHeight){
      const distance = 5.5 * canvasHeight / 700 / Math.tan(camera.fov * Math.PI / 360) * Math.tan(0.4);
      for(const robot of this.robots.values()){
        robot.root.getWorldPosition(this.cameraPosition);
        robot.setDetail(this.cameraPosition.distanceToSquared(camera.position) <= (distance * robot.size) ** 2);
      }
      for(const cell of this.weldingCells.values()) for(const {robot} of cell.robots){
        robot.root.getWorldPosition(this.cameraPosition);
        robot.setDetail(this.cameraPosition.distanceToSquared(camera.position) <= (distance * robot.size) ** 2);
      }
    }
    update(state){
      const robotIds = new Set(), weldingIds = new Set();
      for(const object of state.nodes){
        const entry = this.nodes.entries.get(object.id); if(!entry) continue;
        const enabled = object.animation.type === 'robot' && !entry.model;
        const welding = world.isWeldingCell(object);
        entry.mesh.visible = !enabled && !welding;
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
      const vehicles = new Map();
      this.weldingDeliveries = new Map();
      this.weldingDepartures = new Map();
      this.stationaryWorks.clear();
      for(const work of state.works){
        if(world.isMobileWork(work)) continue;
        const nodeId = String(work.nodeId), object = objects.get(nodeId);
        if(work.weldingSource) this.weldingDepartures.set(String(work.weldingSource.nodeId),work);
        if(work.jig?.intake){
          const {intake,upstreamRange} = work.jig;
          if(upstreamRange) this.weldingDeliveries.set(String(intake.from),work);
          else if(intake.transport === 'agv' && Math.min(work.operationProgress,
            this.works.entries.get(work.id)?.currentOperationProgress ?? 1) < world.weldingIntakeEnd){
            vehicles.set('work:' + work.id,{work,connection:intake,intake:true});
          }
        }
        if(work.stationary || work.processing){
          const current = this.stationaryWorks.get(nodeId);
          if(!current || !current.processing && (work.processing || work.waitingOutput && !current.waitingOutput)){
            this.stationaryWorks.set(nodeId,work);
          }
          if(!object || !world.isCarrier(object)) continue;
        }
        const connection = this.connections.get(String(work.connectionId ?? work.incomingLink));
        if(connection?.transport === 'agv'){
          const receiver = objects.get(String(connection.to));
          const color = receiver && world.animationChoice(receiver,connection) === 'agv' ? receiver.animation.color : undefined;
          vehicles.set('work:' + work.id,{ work,connection,color });
        }
      }
      const returns = new Map();
      for(const timer of state.recoveries || []){
        const nodeId = String(timer.nodeId), object = objects.get(nodeId);
        if(!object || this.stationaryWorks.get(nodeId)?.processing) continue;
        const connection = this.connections.get(String(timer.connectionId));
        const last = this.returns.get(nodeId);
        const previous = state.running && last?.id === timer.id && last.progress <= timer.progress ? last.current : timer.progress;
        const visualFloor = last?.id === timer.id && last.progress <= timer.progress ? last.visualFloor : 0;
        const motion = { ...timer, connection, previous, current:previous, visualFloor };
        returns.set(nodeId,motion);
        if(world.isCarrier(object) && connection?.transport === 'agv'){
          vehicles.set('return:' + timer.id,{ motion,connection,color:object.animation.color });
        }
      }
      this.returns = returns;
      for(const [id,vehicle] of this.vehicles) if(!vehicles.has(id)){ vehicle.dispose(); this.vehicles.delete(id); }
      for(const [id,assignment] of vehicles){
        if(!this.vehicles.has(id)) this.vehicles.set(id,new world.AGVAnimator(this.scene,id,this.materials,this.vehicleGeometry));
        const vehicle = this.vehicles.get(id);
        vehicle.assignment = assignment;
        vehicle.chassis.material = this.colors.material(this.materials.agv,assignment.color);
      }
      for(const robot of this.robots.values()) robot.returnMotion = returns.get(String(robot.object.nodeId));
      this.render();
    }
    render(){
      for(const motion of this.returns.values()){
        motion.current = motion.previous + (motion.progress - motion.previous) * (this.works.frameProgress ?? 1);
        if(!motion.robotRange){
          motion.routeProgress = 1 - world.easeMotion(motion.current);
          motion.position = world.pointOnRoute(motion.connection?.points,motion.routeProgress);
        }
      }
      const handoffs = new Map();
      for(const robot of this.robots.values()){
        const object = robot.object, work = this.stationaryWorks.get(String(object.nodeId));
        const motion = robot.returnMotion;
        const delivery = this.weldingDeliveries.get(String(object.nodeId));
        if(delivery && motion?.workId === delivery.id && !motion.ready){
          const entry = this.works.entries.get(delivery.id);
          if(entry){
            entry.weldingRecovery = delivery.operationId;
            // The source can keep recovering while the jig's timed process runs.
            const intake = Math.min(1,entry.currentOperationProgress / world.weldingIntakeEnd);
            motion.visualFloor = Math.max(motion.visualFloor || 0,intake * world.robotHandoffEnd);
          }
        }
        if(motion && (!motion.ready || !delivery)){
          const range = motion.robotRange || object.robotRange;
          const progress = Math.max(motion.current,motion.visualFloor || 0);
          const {position,yaw} = world.robotRecoveryPose(range,progress);
          const transferred = this.works.entries.get(motion.workId);
          const holding = !motion.ready && progress < world.robotPlacementEnd && !!transferred;
          if(progress >= world.robotHandoffEnd && transferred?.mesh.parent === robot.tool) this.works.attach(motion.workId,null);
          robot.aim(position,motion.ready ? 'IDLE' : 'RECOVERY',holding ? motion.workId : null,yaw);
          if(motion.workId && !motion.ready && progress < world.robotHandoffEnd){
            handoffs.set(motion.workId,{robot,progress,position,placement:range.placement});
          }
        }else if(work?.processing && work.robotRange){
          const entry = this.works.entries.get(work.id);
          const pose = world.robotProcessPose(work.robotRange,entry?.currentOperationProgress ?? work.operationProgress);
          const holding = robot.aim(pose.position,pose.state,work.id,pose.yaw) && pose.holding;
          this.works.attach(work.id,holding ? robot.tool : null,holding ? pose.position : undefined);
        }else if(work?.waitingOutput && work.robotRange){
          const reached = robot.aim(work.robotRange.waitOutput,'UNLOAD',work.id,work.robotRange.outputYaw);
          this.works.attach(work.id,reached ? robot.tool : null);
        }else if(!delivery || !this.deliverToJig(robot,delivery)){
          robot.aim(object.robotRange.waitInput,'IDLE',null,object.robotRange.inputYaw);
        }
      }
      for(const vehicle of this.vehicles.values()){
        const {work,connection,motion,intake} = vehicle.assignment;
        if(motion){
          vehicle.update(motion.position,connection,motion.routeProgress,null);
          if(motion.ready) vehicle.state = 'IDLE';
          continue;
        }
        const entry = this.works.entries.get(work.id);
        vehicle.root.visible = !intake || (entry?.currentOperationProgress ?? work.operationProgress) < world.weldingIntakeEnd;
        if(!vehicle.root.visible) continue;
        const route = this.connections.get(String(entry?.displayConnectionId)) || connection;
        vehicle.update(entry?.displayPosition || work.position,route,entry?.displayProgress ?? work.progress,work.id);
        this.works.attach(work.id,vehicle.loadAnchor);
      }
      // The receiver already owns this Work in the simulation. Transfer the same
      // mesh from the outgoing gripper to the receiver's visual path after release.
      for(const [id,{robot,progress,position,placement}] of handoffs){
        const entry = this.works.entries.get(id);
        if(!entry) continue;
        if(progress < world.robotPlacementEnd){
          this.works.attach(id,robot.tool,position);
        }else if(String(entry.work.nodeId) === String(robot.object.nodeId)){
          this.works.attach(id,null,placement);
        }else{
          const blend = world.easeMotion((progress - world.robotPlacementEnd) / (world.robotHandoffEnd - world.robotPlacementEnd));
          const delivered = world.vector(placement).lerp(entry.displayPosition,blend);
          this.works.attach(id,null,delivered);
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
    }
    deliverToJig(robot,work){
      const entry = this.works.entries.get(work.id);
      if(!entry || entry.weldingRecovery === work.operationId) return false;
      if(entry.currentOperationProgress >= world.weldingIntakeEnd){
        if(entry.mesh.parent === robot.tool) this.works.attach(work.id,null);
        return false;
      }
      const progress = entry.currentOperationProgress / world.weldingIntakeEnd;
      const range = work.jig.upstreamRange, pose = world.robotRecoveryPose(range,progress);
      const holding = progress < world.robotPlacementEnd;
      const reached = robot.aim(pose.position,'RECOVERY',holding ? work.id : null,pose.yaw);
      if(holding && reached) this.works.attach(work.id,robot.tool,pose.position);
      else {
        const blend = world.easeMotion((progress - world.robotPlacementEnd) / (0.86 - world.robotPlacementEnd));
        const step = world.vector(range.placement).lerp(world.vector(work.jig.position),blend);
        this.works.attach(work.id,null,step);
      }
      return true;
    }
    workAtJig(entry,point){
      const { mesh } = entry;
      return mesh.parent === this.scene && Math.hypot(mesh.position.x - point.x,mesh.position.y - point.y,mesh.position.z - point.z) < 0.035;
    }
    dispose(){
      this.works.detachAll();
      for(const robot of this.robots.values()) robot.dispose(); for(const vehicle of this.vehicles.values()) vehicle.dispose();
      for(const cell of this.weldingCells.values()) cell.dispose();
      this.weldingCells.clear();
      if(this.weldingAssets){
        this.weldingAssets.box.dispose(); this.weldingAssets.sparks.dispose(); this.weldingAssets.sparkMaterial.dispose();
        Object.values(this.weldingAssets.materials).forEach(material => material.dispose());
      }
      this.robots.clear(); this.vehicles.clear(); this.stationaryWorks.clear(); this.returns.clear(); Object.values(this.materials).forEach(material => material.dispose());
      Object.values(this.vehicleGeometry).forEach(geometry => geometry.dispose());
    }
  }
  world.EquipmentAnimationController = EquipmentAnimationController;
})(window);
