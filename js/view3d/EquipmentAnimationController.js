// Rendering-only orchestration. No graph objects, admissions or transport capacity.
(function(root){
  'use strict';
  const world = root.FactSim3D;
  class EquipmentAnimationController {
    constructor(scene, nodes, works){
      this.scene = scene; this.nodes = nodes; this.works = works; this.robots = new Map(); this.vehicles = new Map(); this.state = null;
      this.owners = new Map(); this.delivered = new Set(); this.lastTime = 0;
      const B = root.BABYLON;
      this.materials = Object.fromEntries(Object.entries({ robot:'#ed8d29', agv:'#477daa', dark:'#333c46', metal:'#a6afb8' }).map(([key,color]) => {
        const material = new B.StandardMaterial('animation-' + key,scene); material.diffuseColor = B.Color3.FromHexString(color);
        material.specularColor = new B.Color3(0.25,0.25,0.25); return [key,material];
      }));
    }
    update(state){
      if(state.time < this.lastTime || state.time === 0 && !state.works.length){ this.owners.clear(); this.delivered.clear(); }
      this.lastTime = state.time;
      this.state = state;
      const robotIds = new Set();
      for(const object of state.nodes){
        const entry = this.nodes.entries.get(object.id); if(!entry) continue;
        const enabled = object.animation.type === 'robot' && !entry.model;
        entry.mesh.visibility = entry.model ? 0.22 : enabled ? 0.08 : 1;
        if(!enabled) continue;
        robotIds.add(object.id);
        const signature = JSON.stringify(object.dimensions);
        let robot = this.robots.get(object.id);
        if(robot && robot.signature !== signature){ robot.dispose(); this.robots.delete(object.id); robot = null; }
        if(!robot){ robot = new world.RobotAnimator(this.scene,entry.parent,object,this.materials); robot.signature = signature; this.robots.set(object.id,robot); }
        robot.object = object; robot.updateMetadata(object);
        robot.statusLamp.material = entry.mesh.material;
      }
      for(const [id,robot] of this.robots) if(!robotIds.has(id)){ robot.dispose(); this.robots.delete(id); }
      this.connections = new Map(state.connections.map(connection => [String(connection.id),connection]));
      const owners = new Map();
      for(const work of state.works){
        if(work.signal) continue;
        const previous = this.owners.get(work.id) ?? (work.processing ? work.from : work.nodeId);
        if(String(previous) !== String(work.nodeId)){
          const connection = state.connections.find(connection => String(connection.from) === String(previous) && String(connection.to) === String(work.nodeId));
          if(connection) this.delivered.add(String(connection.id));
        }
        owners.set(work.id,work.nodeId);
      }
      this.owners = owners;
      const activeConnections = new Set(), vehicles = new Map();
      for(const work of state.works){
        const connection = this.connections.get(String(work.connectionId));
        if(work.stationary || work.signal || connection?.transport !== 'agv') continue;
        activeConnections.add(String(connection.id)); vehicles.set('work:' + work.id,{ work,connection });
      }
      for(const connection of state.connections) if(connection.transport === 'agv' && !activeConnections.has(String(connection.id))){
        vehicles.set('park:' + connection.id,{ work:null,connection });
      }
      for(const [id,vehicle] of this.vehicles) if(!vehicles.has(id)){ vehicle.dispose(); this.vehicles.delete(id); }
      for(const [id,assignment] of vehicles){
        if(!this.vehicles.has(id)) this.vehicles.set(id,new world.AGVAnimator(this.scene,id,this.materials));
        this.vehicles.get(id).assignment = assignment;
      }
      this.render();
    }
    render(){
      if(!this.state) return;
      const B = root.BABYLON, works = this.state.works;
      for(const robot of this.robots.values()){
        const object = robot.object, sameNode = id => String(id) === String(object.nodeId);
        const own = works.find(work => !work.signal && work.processing && sameNode(work.nodeId));
        const input = world.portPosition(object,'input'), output = world.portPosition(object,'output');
        const radius = Math.max(0,Number(object.animation.inputTriggerRadius ?? 1));
        const nearby = works.filter(work => !work.stationary && !work.signal && sameNode(work.to))
          .find(work => B.Vector3.Distance(world.vector(input),world.vector(this.works.entries.get(work.id)?.displayPosition || work.position)) < radius);
        const outgoing = works.find(work => !work.stationary && !work.signal && sameNode(work.from));
        const ready = works.find(work => work.stationary && !work.processing && !work.signal && sameNode(work.nodeId));
        if(own){
          const entry = this.works.entries.get(own.id), plan = world.robotWorkTarget(object,{ ...own, operationProgress:entry?.currentOperationProgress ?? own.operationProgress });
          const reached = robot.aim(entry?.displayPosition || plan.position,plan.state,own.id);
          if(reached) this.works.attach(own.id,robot.tool);
          else this.works.attach(own.id,null);
        }else if(nearby) robot.aim(input,'APPROACH',nearby.id);
        else if(ready) robot.aim(world.portPosition(object,'output',ready.portId,ready.slot),'UNLOAD',ready.id);
        else if(outgoing && outgoing.progress < 0.2){
          const home = world.transformLocalPoint({x:0,y:object.dimensions.y + 0.1,z:0.3},object), p = outgoing.progress / 0.2;
          robot.aim({x:output.x+(home.x-output.x)*p,y:output.y+(home.y-output.y)*p,z:output.z+(home.z-output.z)*p},'RETURN',null);
        }else robot.aim(world.transformLocalPoint({x:0,y:object.dimensions.y + 0.1,z:0.3},object),'IDLE',null);
      }
      for(const vehicle of this.vehicles.values()){
        const {work,connection} = vehicle.assignment, entry = work && this.works.entries.get(work.id);
        const parkedProgress = this.delivered.has(String(connection.id)) ? 1 : 0;
        const position = entry?.displayPosition || work?.position || connection.points[parkedProgress ? connection.points.length - 1 : 0];
        vehicle.update(position,connection,entry?.currentProgress ?? work?.progress ?? parkedProgress,work?.id || null);
        if(work && entry) this.works.attach(work.id,vehicle.loadAnchor);
      }
    }
    dispose(){
      this.works.detachAll();
      for(const robot of this.robots.values()) robot.dispose(); for(const vehicle of this.vehicles.values()) vehicle.dispose();
      this.robots.clear(); this.vehicles.clear(); Object.values(this.materials).forEach(material => material.dispose()); this.state = null;
    }
  }
  world.EquipmentAnimationController = EquipmentAnimationController;
})(window);
