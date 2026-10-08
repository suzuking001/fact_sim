// Procedural six-joint robot. Its targets come from logical Work, never a loop clock.
(function(root){
  'use strict';
  const world = root.FactSim3D;
  const lerp = (a,b,t) => ({ x:a.x + (b.x - a.x) * t, y:a.y + (b.y - a.y) * t, z:a.z + (b.z - a.z) * t });
  world.robotArmDimensions = object => ({ shoulderY:Math.max(0.22, object.dimensions.y * 0.22),
    upper:Math.max(0.4, object.dimensions.y * 0.55, object.dimensions.x * 0.38),
    lower:Math.max(0.4, object.dimensions.y * 0.55, object.dimensions.x * 0.38) });
  world.robotWorkTarget = (object, work) => {
    const progress = Math.max(0, Math.min(1, work.operationProgress || 0));
    const input = world.portPosition(object, 'input'), output = world.portPosition(object, 'output', work.portId, work.slot);
    const center = world.transformLocalPoint(object.animation.processingPosition || { x:0, y:object.dimensions.y + 0.22, z:object.dimensions.z * 0.25 }, object);
    if(progress < 0.18) return { state:'LOAD', position:lerp(input, center, progress / 0.18) };
    if(progress > 0.82) return { state:'UNLOAD', position:lerp(center, output, (progress - 0.82) / 0.18) };
    // A short working stroke responds only to real operation progress.
    const stroke = Math.sin((progress - 0.18) / 0.64 * Math.PI * 8) * Math.min(0.08, object.dimensions.z * 0.08);
    const offset = world.transformLocalPoint({ x:0, y:0, z:stroke }, { ...object, position:{x:0,y:0,z:0} });
    return { state:'PROCESS', position:{ x:center.x + offset.x, y:center.y + offset.y, z:center.z + offset.z } };
  };
  class RobotAnimator {
    constructor(scene, parent, object, materials){
      const B = root.BABYLON, dimensions = world.robotArmDimensions(object);
      this.dimensions = dimensions; this.state = 'IDLE'; this.workId = null;
      this.root = new B.TransformNode('robot:' + object.id, scene); this.root.parent = parent;
      const pivot = (name, parent, y = 0) => {
        const node = new B.TransformNode('robot-' + name + ':' + object.id, scene); node.parent = parent; node.position.y = y; return node;
      };
      const part = (name, options, parent, position, material, shape = 'box') => {
        const mesh = shape === 'cylinder' ? B.MeshBuilder.CreateCylinder(name, options, scene) : B.MeshBuilder.CreateBox(name, options, scene);
        mesh.parent = parent; mesh.position.copyFromFloats(position.x,position.y,position.z); mesh.material = material;
        mesh.metadata = { objectId:object.id, nodeId:object.nodeId }; return mesh;
      };
      const joint = parent => part('robot-joint', { diameter:0.25, height:0.2, tessellation:12 }, parent, {x:0,y:0,z:0}, materials.dark, 'cylinder');
      part('robot-base', { diameter:0.5, height:0.18, tessellation:16 }, this.root, {x:0,y:0.09,z:0}, materials.dark, 'cylinder');
      this.statusLamp = part('robot-status', { width:0.12,height:0.07,depth:0.06 }, this.root, {x:0,y:0.19,z:-0.23},materials.metal);
      this.base = pivot('base-yaw', this.root); this.shoulder = pivot('shoulder',this.base,dimensions.shoulderY); joint(this.shoulder);
      part('robot-upper-arm', { width:0.18, height:dimensions.upper, depth:0.2 }, this.shoulder, {x:0,y:dimensions.upper/2,z:0}, materials.robot);
      this.elbow = pivot('elbow',this.shoulder,dimensions.upper); joint(this.elbow);
      part('robot-forearm', { width:0.14, height:dimensions.lower, depth:0.16 }, this.elbow, {x:0,y:dimensions.lower/2,z:0}, materials.robot);
      this.roll = pivot('forearm-roll',this.elbow,dimensions.lower);
      this.wrist = pivot('wrist-pitch',this.roll); joint(this.wrist);
      this.tool = pivot('tool-yaw',this.wrist);
      part('robot-gripper', { width:0.3, height:0.1, depth:0.18 },this.tool,{x:0,y:0.06,z:0},materials.dark);
      for(const x of [-0.16,0.16]) part('robot-finger',{width:0.05,height:0.16,depth:0.09},this.tool,{x,y:-0.08,z:0},materials.metal);
      this.joints = [this.base,this.shoulder,this.elbow,this.roll,this.wrist,this.tool];
    }
    aim(position, state, workId){
      const B = root.BABYLON;
      const target = B.Vector3.TransformCoordinates(world.vector(position), B.Matrix.Invert(this.root.computeWorldMatrix(true)));
      const { upper:a, lower:b, shoulderY } = this.dimensions;
      const radius = Math.hypot(target.x,target.z), height = target.y - shoulderY;
      const distance = Math.min(a + b - 0.0001, Math.max(Math.abs(a - b) + 0.0001, Math.hypot(radius,height)));
      const elbow = Math.acos(Math.max(-1,Math.min(1,(distance * distance - a*a - b*b)/(2*a*b))));
      const shoulder = Math.atan2(radius,height) - Math.atan2(b * Math.sin(elbow), a + b * Math.cos(elbow));
      this.base.rotation.y = Math.atan2(target.x,target.z);
      this.shoulder.rotation.x = shoulder; this.elbow.rotation.x = elbow;
      this.wrist.rotation.x = -shoulder - elbow; this.roll.rotation.y = 0; this.tool.rotation.y = -this.base.rotation.y;
      this.state = state; this.workId = workId; this.tool.computeWorldMatrix(true);
      return B.Vector3.Distance(this.tool.getAbsolutePosition(), world.vector(position)) < 0.025;
    }
    updateMetadata(object){ for(const mesh of this.root.getChildMeshes()) mesh.metadata.nodeId = object.nodeId; }
    dispose(){ this.root.dispose(); }
  }
  world.RobotAnimator = RobotAnimator;
})(window);
