(function(root){
  'use strict';
  const world = root.FactSim3D;
  class AGVAnimator {
    constructor(parent,id,materials,geometry){
      const T = world.THREE;
      this.root = new T.Group(); this.root.name = 'agv:' + id; parent.add(this.root);
      const part = (name,shape,x,y,z,material) => {
        const mesh = new T.Mesh(geometry[shape],material);
        mesh.name = 'agv-' + name; mesh.position.set(x,y,z); this.root.add(mesh);
        return mesh;
      };
      this.chassis = part('chassis','chassis',0,0.27,0,materials.agv);
      part('bumper','bumper',0,0.18,0,materials.dark);
      part('sensor','sensor',0,0.43,0.38,materials.metal);
      const lift = part('lift','lift',0,0.43,0,materials.metal);
      lift.scale.y = 0.14;
      part('load-deck','deck',0,0.5,0,materials.dark);
      this.wheels = [];
      for(const x of [-0.38,0.38]) for(const z of [-0.32,0.32]){
        const wheel = part('wheel','wheel',x,0.12,z,materials.dark);
        wheel.rotation.z = Math.PI / 2; this.wheels.push(wheel);
      }
    }
    static makeGeometry(){
      const T = world.THREE;
      return {
        chassis:new T.BoxGeometry(0.72,0.22,1), bumper:new T.BoxGeometry(0.78,0.12,1.08),
        sensor:new T.CylinderGeometry(0.065,0.065,0.1,12), lift:new T.BoxGeometry(0.13,1,0.13),
        deck:new T.BoxGeometry(0.62,0.08,0.65), wheel:new T.CylinderGeometry(0.12,0.12,0.08,12)
      };
    }
    static makeMaterials(){
      const T = world.THREE;
      return {
        agv:new T.MeshLambertMaterial({ color:'#477daa' }),
        dark:new T.MeshLambertMaterial({ color:'#333c46' }),
        metal:new T.MeshLambertMaterial({ color:'#a6afb8' })
      };
    }
    drive(heading,distance){
      this.root.rotation.y = heading;
      for(const wheel of this.wheels) wheel.rotation.x += distance / 0.12;
    }
  }
  world.AGVAnimator = AGVAnimator;
})(window);
