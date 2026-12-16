// Rendering-only orchestration. No graph objects, admissions or transport capacity.
(function(root){
  'use strict';
  const world = root.FactSim3D;
  class EquipmentAnimationController {
    constructor(scene, nodes, works){
      this.scene = scene; this.nodes = nodes; this.works = works; this.robots = new Map(); this.vehicles = new Map();
      this.stationaryWorks = new Map();
      const B = root.BABYLON;
      this.materials = Object.fromEntries(Object.entries({ robot:'#ed8d29', agv:'#477daa', dark:'#333c46', metal:'#a6afb8' }).map(([key,color]) => {
        const material = new B.StandardMaterial('animation-' + key,scene); material.diffuseColor = B.Color3.FromHexString(color);
        material.specularColor = new B.Color3(0.25,0.25,0.25); return [key,material];
      }));
    }
    update(state){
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
      const connections = new Map(state.connections.map(connection => [String(connection.id),connection]));
      const vehicles = new Map();
      this.stationaryWorks.clear();
      for(const work of state.works){
        if(work.stationary){
          const nodeId = String(work.nodeId), current = this.stationaryWorks.get(nodeId);
          if(!current || work.processing && !current.processing) this.stationaryWorks.set(nodeId,work);
          continue;
        }
        const connection = connections.get(String(work.connectionId));
        if(connection?.transport === 'agv') vehicles.set('work:' + work.id,{ work,connection });
      }
      for(const [id,vehicle] of this.vehicles) if(!vehicles.has(id)){ vehicle.dispose(); this.vehicles.delete(id); }
      for(const [id,assignment] of vehicles){
        if(!this.vehicles.has(id)) this.vehicles.set(id,new world.AGVAnimator(this.scene,id,this.materials));
        this.vehicles.get(id).assignment = assignment;
      }
      this.render();
    }
    render(){
      for(const robot of this.robots.values()){
        const object = robot.object, work = this.stationaryWorks.get(String(object.nodeId));
        if(work?.processing){
          const entry = this.works.entries.get(work.id), plan = world.robotWorkTarget(object,{ ...work, operationProgress:entry?.currentOperationProgress ?? work.operationProgress });
          const reached = robot.aim(entry?.displayPosition || plan.position,plan.state,work.id);
          this.works.attach(work.id,reached ? robot.tool : null);
        }else if(work){
          robot.aim(work.position,'UNLOAD',work.id);
        }else robot.aim(world.transformLocalPoint({x:0,y:object.dimensions.y + 0.1,z:0.3},object),'IDLE',null);
      }
      for(const vehicle of this.vehicles.values()){
        const {work,connection} = vehicle.assignment, entry = this.works.entries.get(work.id);
        vehicle.update(entry?.displayPosition || work.position,connection,entry?.currentProgress ?? work.progress,work.id);
        this.works.attach(work.id,vehicle.loadAnchor);
      }
    }
    dispose(){
      this.works.detachAll();
      for(const robot of this.robots.values()) robot.dispose(); for(const vehicle of this.vehicles.values()) vehicle.dispose();
      this.robots.clear(); this.vehicles.clear(); this.stationaryWorks.clear(); Object.values(this.materials).forEach(material => material.dispose());
    }
  }
  world.EquipmentAnimationController = EquipmentAnimationController;
})(window);
