// Rendering-only orchestration. No graph objects, admissions or transport capacity.
(function(root){
  'use strict';
  const world = root.FactSim3D;
  class EquipmentAnimationController {
    constructor(scene, nodes, works){
      this.scene = scene; this.nodes = nodes; this.works = works; this.robots = new Map(); this.vehicles = new Map();
      this.robotParts = new Map();
      this.stationaryWorks = new Map();
      this.returns = new Map();
      const B = root.BABYLON;
      this.materials = Object.fromEntries(Object.entries({ robot:'#ffffff', agv:'#477daa', dark:'#333c46', metal:'#a6afb8' }).map(([key,color]) => {
        const material = new B.StandardMaterial('animation-' + key,scene); material.diffuseColor = B.Color3.FromHexString(color);
        material.specularColor = new B.Color3(0.25,0.25,0.25); return [key,material];
      }));
      this.materials.robot.emissiveColor.set(0.065,0.05,0.012);
    }
    update(state){
      const robotIds = new Set();
      for(const object of state.nodes){
        const entry = this.nodes.entries.get(object.id); if(!entry) continue;
        const enabled = object.animation.type === 'robot' && !entry.model;
        if(entry.model) entry.mesh.visibility = 0.22;
        else if(enabled) entry.mesh.visibility = 0;
        else entry.mesh.visibility = 1;
        if(!enabled) continue;
        robotIds.add(object.id);
        const signature = JSON.stringify(object.dimensions);
        let robot = this.robots.get(object.id);
        if(robot && robot.signature !== signature){ robot.dispose(); this.robots.delete(object.id); robot = null; }
        if(!robot){ robot = new world.RobotAnimator(this.scene,entry.parent,object,this.materials,this.robotParts); robot.signature = signature; this.robots.set(object.id,robot); }
        robot.object = object; robot.updateMetadata(object);
        robot.statusLamp.material = entry.mesh.material;
        robot.setSelected(entry.mesh.renderOutline);
      }
      for(const [id,robot] of this.robots) if(!robotIds.has(id)){ robot.dispose(); this.robots.delete(id); }
      this.connections = new Map(state.connections.map(connection => [String(connection.id),connection]));
      const objects = new Map(state.nodes.map(object => [String(object.nodeId),object]));
      const inbound = new Map();
      for(const connection of state.connections){
        if(!inbound.has(String(connection.to))) inbound.set(String(connection.to),connection);
      }
      const vehicles = new Map();
      this.stationaryWorks.clear();
      for(const work of state.works){
        const nodeId = String(work.nodeId), object = objects.get(nodeId);
        if(work.stationary || work.processing){
          const current = this.stationaryWorks.get(nodeId);
          if(!current || work.processing && !current.processing) this.stationaryWorks.set(nodeId,work);
          if(!object || !world.isCarrier(object)) continue;
        }
        const connection = this.connections.get(String(work.connectionId ?? work.incomingLink));
        if(connection?.transport === 'agv') vehicles.set('work:' + work.id,{ work,connection });
      }
      const returns = new Map();
      for(const timer of state.recoveries || []){
        const nodeId = String(timer.nodeId), object = objects.get(nodeId);
        if(!object || this.stationaryWorks.get(nodeId)?.processing) continue;
        const connection = this.connections.get(String(timer.connectionId));
        const last = this.returns.get(nodeId);
        const previous = state.running && last?.id === timer.id && last.progress <= timer.progress ? last.current : timer.progress;
        const motion = { ...timer, connection, previous, current:previous };
        returns.set(nodeId,motion);
        if(world.isCarrier(object) && connection?.transport === 'agv'){
          vehicles.set('return:' + timer.id,{ motion,connection });
        }
      }
      this.returns = returns;
      for(const [id,vehicle] of this.vehicles) if(!vehicles.has(id)){ vehicle.dispose(); this.vehicles.delete(id); }
      for(const [id,assignment] of vehicles){
        if(!this.vehicles.has(id)) this.vehicles.set(id,new world.AGVAnimator(this.scene,id,this.materials));
        this.vehicles.get(id).assignment = assignment;
      }
      for(const robot of this.robots.values()){
        const object = robot.object, work = this.stationaryWorks.get(String(object.nodeId));
        robot.returnMotion = returns.get(String(object.nodeId));
        if(work?.processing || robot.returnMotion) continue;
        if(work) robot.aim(work.position,'UNLOAD',work.id);
        else {
          const route = inbound.get(String(object.nodeId));
          robot.aim(route?.points[0] || world.portPosition(object),'IDLE',null);
        }
      }
      this.render();
    }
    render(){
      for(const motion of this.returns.values()){
        motion.current = motion.previous + (motion.progress - motion.previous) * (this.works.frameProgress ?? 1);
        motion.routeProgress = 1 - world.easeMotion(motion.current);
        motion.position = world.pointOnRoute(motion.connection?.points,motion.routeProgress);
      }
      for(const robot of this.robots.values()){
        const object = robot.object, work = this.stationaryWorks.get(String(object.nodeId));
        if(robot.returnMotion){
          robot.aim(robot.returnMotion.position || world.portPosition(object),robot.returnMotion.ready ? 'IDLE' : 'RECOVERY',null);
        }else if(work?.processing){
          const entry = this.works.entries.get(work.id), plan = world.robotWorkTarget(object,{ ...work, operationProgress:entry?.currentOperationProgress ?? work.operationProgress },entry?.route);
          const reached = robot.aim(entry?.displayPosition || plan.position,plan.state,work.id);
          this.works.attach(work.id,reached ? robot.tool : null);
        }
      }
      for(const vehicle of this.vehicles.values()){
        const {work,connection,motion} = vehicle.assignment;
        if(motion){
          vehicle.update(motion.position,connection,motion.routeProgress,null);
          if(motion.ready) vehicle.state = 'IDLE';
          continue;
        }
        const entry = this.works.entries.get(work.id);
        const route = this.connections.get(String(entry?.displayConnectionId)) || connection;
        vehicle.update(entry?.displayPosition || work.position,route,entry?.displayProgress ?? work.progress,work.id);
        this.works.attach(work.id,vehicle.loadAnchor);
      }
    }
    dispose(){
      this.works.detachAll();
      for(const robot of this.robots.values()) robot.dispose(); for(const vehicle of this.vehicles.values()) vehicle.dispose();
      this.robots.clear(); this.vehicles.clear(); this.stationaryWorks.clear(); this.returns.clear(); Object.values(this.materials).forEach(material => material.dispose());
    }
  }
  world.EquipmentAnimationController = EquipmentAnimationController;
})(window);
