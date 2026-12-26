(function(root){
  'use strict';
  const world = root.FactSim3D;
  const mix = (from,to,t) => ({
    x:from.x + (to.x - from.x) * t,y:from.y + (to.y - from.y) * t,z:from.z + (to.z - from.z) * t
  });
  // Phase boundaries are fractions of the processing window, not absolute progress: pose()
  // remaps progress so p=0 at world.weldingIntakeEnd (workpiece intake completes, see
  // SpatialBinding.js) and p=1 at operation end. The two live in different spaces; do not unify.
  const clampEnd = 0.19, approachEnd = 0.35, weldEnd = 0.68, retractEnd = 0.87;

  class WeldingCellAnimator {
    static makeAssets(){
      const T = world.THREE, rays = [];
      for(let index = 0; index < 9; index++){
        const angle = index * Math.PI * 2 / 9;
        const x = Math.cos(angle), z = Math.sin(angle);
        rays.push(x * 0.013,0.006,z * 0.013,x * 0.09,0.027 + index % 3 * 0.028,z * 0.09);
      }
      const sparks = new T.BufferGeometry();
      sparks.setAttribute('position',new T.Float32BufferAttribute(rays,3));
      return {
        box:new T.BoxGeometry(1,1,1), sparks,
        materials:Object.fromEntries(Object.entries({
          frame:'#38444c', table:'#586f7b', steel:'#98a3aa', clamp:'#dd8846', grip:'#454b4f'
        }).map(([name,color]) => [name,new T.MeshLambertMaterial({color})])),
        sparkMaterial:new T.LineBasicMaterial({color:'#ffcf77',transparent:true,opacity:0.9,depthWrite:false})
      };
    }
    constructor(parent,object,materials,parts,assets){
      const T = world.THREE;
      this.root = new T.Group();
      this.root.name = 'welding-cell:' + object.id;
      parent.add(this.root);
      this.target = new T.Vector3();
      this.object = object; this.color = object.animation.color;
      this.fixture = new T.Group(); this.fixture.name = 'welding-fixture'; this.root.add(this.fixture);
      const box = (parent,name,material,x,y,z,width,height,depth) => {
        const mesh = new T.Mesh(assets.box,assets.materials[material]);
        mesh.name = name; mesh.position.set(x,y,z); mesh.scale.set(width,height,depth);
        parent.add(mesh); this.hardware.push(mesh);
        return mesh;
      };
      this.hardware = [];
      this.legs = [];
      this.clamps = [];
      for(const side of [-1,1]){
        for(const z of [-0.28,0.28]){
          this.legs.push(box(this.root,'jig-leg','frame',side * 0.29,0,z,0.083,1,0.083));
          box(this.root,'jig-foot','steel',side * 0.29,0.03,z,0.14,0.057,0.14);
        }
        for(const z of [-0.092,0.092]){
          box(this.fixture,'clamp-housing','steel',side * 0.258,-0.09,z,0.095,0.136,0.082);
          const pivot = new T.Group();
          pivot.name = 'welding-clamp';
          pivot.position.set(side * 0.249,-0.02,z);
          this.fixture.add(pivot);
          box(pivot,'clamp-arm','clamp',-side * 0.054,0,0,0.145,0.038,0.047);
          box(pivot,'clamp-pad','grip',-side * 0.105,-0.035,0,0.05,0.076,0.057);
          this.clamps.push({pivot,side});
        }
      }
      box(this.fixture,'jig-table','frame',0,-0.18,0,0.82,0.094,0.78);
      box(this.fixture,'jig-plate','table',0,-0.138,0,0.74,0.036,0.67);
      for(const z of [-0.165,0.165]){
        box(this.fixture,'jig-locator','steel',0,-0.094,z,0.18,0.052,0.041);
      }
      this.robots = [-1,1].map(side => {
        const robot = new world.RobotAnimator(this.root,{id:object.id + ':welder:' + side,animation:object.animation},materials,parts,'torch');
        robot.root.position.x = side * 1.64;
        const spark = new T.LineSegments(assets.sparks,assets.sparkMaterial);
        spark.name = 'welding-arc'; spark.visible = false; this.root.add(spark);
        return {side,robot,spark};
      });
      this.setObject(object);
      this.pose(null,false,false,0);
    }
    setObject(object){
      this.object = object;
      this.root.rotation.y = object.weldingYaw ?? 0;
      this.height = world.weldingWorkHeight(object);
      this.fixture.position.y = this.height;
      for(const leg of this.legs){
        leg.scale.y = this.height - 0.19;
        leg.position.y = leg.scale.y / 2;
      }
    }
    pose(work,placed,departing,progress){
      // The parked joints are identical across frames until the fixture moves.
      if(!work && !departing && this.state === 'WAIT_INPUT' && this.parkedHeight === this.height) return;
      this.parkedHeight = this.height;
      const start = work?.jig?.intake ? world.weldingIntakeEnd : 0;
      const processing = work?.processing && placed;
      const p = processing ? Math.max(0,Math.min(1,(progress - start) / (1 - start))) : 0;
      const clamp = processing ? world.easeMotion(p / clampEnd) * (1 - world.easeMotion((p - retractEnd) / (1 - retractEnd))) : 0;
      const arcOn = clamp === 1 && p >= approachEnd && p < weldEnd;
      this.state = !work ? departing ? 'UNLOAD' : 'WAIT_INPUT' :
        !placed ? 'LOAD' : !processing ? 'WAIT_OUTPUT' :
        p < clampEnd ? 'CLAMP' : p < retractEnd ? 'PROCESS' : 'UNCLAMP';
      for(const {pivot,side} of this.clamps) pivot.rotation.z = side * -1.42 * (1 - clamp);
      for(const {side,robot,spark} of this.robots){
        const home = {x:side * 0.99,y:this.height + 0.66,z:side * 0.27};
        const lead = {x:side * 0.128,y:this.height + 0.132,z:-side * 0.107};
        const tail = {...lead,z:side * 0.107};
        let target = home;
        if(processing && p >= clampEnd && p < approachEnd){
          target = mix(home,lead,world.easeMotion((p - clampEnd) / (approachEnd - clampEnd)));
        }else if(processing && p >= approachEnd && p < weldEnd){
          target = mix(lead,tail,world.easeMotion((p - approachEnd) / (weldEnd - approachEnd)));
        }else if(processing && p >= weldEnd && p < retractEnd){
          target = mix(tail,home,world.easeMotion((p - weldEnd) / (retractEnd - weldEnd)));
        }
        const position = this.root.localToWorld(this.target.set(target.x,target.y,target.z));
        // localToWorld gives render space; aim takes layout space.
        const reached = robot.aim(world.reflectZ({ x:position.x,y:position.y,z:position.z }),this.state,work?.id ?? null);
        spark.visible = arcOn && reached;
        if(spark.visible){
          spark.position.set(target.x,target.y,target.z);
          spark.rotation.y = p * 230 + side;
          spark.scale.setScalar(0.76 + 0.26 * Math.sin(p * 310 + side));
        }
      }
    }
    dispose(){
      for(const {robot} of this.robots) robot.dispose();
      this.root.removeFromParent();
    }
  }
  world.WeldingCellAnimator = WeldingCellAnimator;
  // Exposed so tests can pin the schedule ordering without duplicating the numbers.
  WeldingCellAnimator.phases = { clampEnd, approachEnd, weldEnd, retractEnd };
})(window);
