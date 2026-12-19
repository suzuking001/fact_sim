(function(root){
  'use strict';
  const world = root.FactSim3D;
  class AGVAnimator {
    constructor(scene, id, materials){
      const B = root.BABYLON;
      this.root = new B.TransformNode('agv:' + id, scene); this.state = 'IDLE'; this.workId = null; this.lastPosition = null;
      const part = (name, options, position, material, shape = 'box') => {
        const mesh = shape === 'cylinder' ? B.MeshBuilder.CreateCylinder(name, options, scene) : B.MeshBuilder.CreateBox(name, options, scene);
        mesh.parent = this.root; mesh.position.set(position.x,position.y,position.z); mesh.material = material; mesh.isPickable = false; return mesh;
      };
      part('agv-chassis', { width:0.72,height:0.22,depth:1 }, {x:0,y:0.27,z:0},materials.agv);
      part('agv-bumper', { width:0.78,height:0.12,depth:1.08 }, {x:0,y:0.18,z:0},materials.dark);
      part('agv-sensor', { diameter:0.13,height:0.1,tessellation:12 }, {x:0,y:0.43,z:0.38},materials.metal,'cylinder');
      this.lift = part('agv-lift', { width:0.13,height:1,depth:0.13 }, {x:0,y:0.5,z:0},materials.metal);
      this.deck = part('agv-load-deck', { width:0.62,height:0.08,depth:0.65 }, {x:0,y:0.5,z:0},materials.dark);
      this.wheels = [];
      for(const x of [-0.38,0.38]) for(const z of [-0.32,0.32]){
        const wheel = part('agv-wheel', { diameter:0.24,height:0.08,tessellation:12 }, {x,y:0.12,z},materials.dark,'cylinder');
        wheel.rotation.z = Math.PI / 2; this.wheels.push(wheel);
      }
      this.loadAnchor = new B.TransformNode('agv-load-anchor:' + id,scene); this.loadAnchor.parent = this.root;
    }
    update(position, connection, progress, workId){
      const B = root.BABYLON, p = Math.max(0,Math.min(1,progress || 0));
      const floorY = (connection.floorFrom || 0) + ((connection.floorTo || 0) - (connection.floorFrom || 0)) * p;
      const floorPosition = new B.Vector3(position.x,floorY,position.z);
      const distance = this.lastPosition ? B.Vector3.Distance(this.lastPosition, floorPosition) : 0;
      // Heading uses the route tangent, not a wall-clock speed or invented trip.
      const next = world.pointOnRoute(connection.points, Math.min(1,p + 0.025));
      const previous = world.pointOnRoute(connection.points, Math.max(0,p - 0.025));
      const dx = next.x - previous.x, dz = next.z - previous.z;
      if(Math.hypot(dx,dz) > 0.00001) this.root.rotation.y = Math.atan2(dx,dz);
      this.root.position.set(position.x,floorY,position.z);
      this.loadAnchor.position.set(0,position.y - floorY,0);
      const height = Math.max(0.45,position.y - floorY);
      this.lift.scaling.y = Math.max(0.05,height - 0.36); this.lift.position.y = (height + 0.36) / 2;
      this.deck.position.y = height - 0.15;
      for(const wheel of this.wheels) wheel.rotation.x += (workId == null ? -distance : distance) / 0.12;
      this.lastPosition = floorPosition; this.state = workId == null ? 'RECOVERY' : p < 0.03 ? 'PICKUP' : p > 0.97 ? 'DROP' : 'TRANSPORT'; this.workId = workId;
      this.loadAnchor.computeWorldMatrix(true);
    }
    dispose(){ this.root.dispose(); }
  }
  world.AGVAnimator = AGVAnimator;
})(window);
