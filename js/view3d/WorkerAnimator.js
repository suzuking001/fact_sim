(function(root){
  'use strict';
  const world = root.FactSim3D;
  const thighLength = 0.415, shinLength = 0.4, ankleHeight = 0.082;
  const upperArm = 0.273, forearm = 0.269;
  const hipHeight = thighLength + shinLength + ankleHeight;
  const stride = 1.08, stance = 0.58;
  const clampCosine = value => Math.max(-1,Math.min(1,value));

  class WorkerAnimator {
    constructor(parent,{ geometry,materials }){
      const T = world.THREE;
      this.root = new T.Group(); this.root.name = 'worker';
      this.body = new T.Group(); this.root.add(this.body); parent.add(this.root);
      this.travel = 0;
      this.armTarget = new T.Vector3(); this.armDirection = new T.Vector3(); this.elbowPole = new T.Vector3();
      this.elbowOffset = new T.Vector3(); this.forearmOffset = new T.Vector3();
      this.armRestAxis = new T.Vector3(0,-1,0);
      this.gripRotation = new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI / 2);
      this.armRotation = new T.Quaternion();
      this.restRotations = Array.from({length:3},() => new T.Quaternion());
      const part = (parent,name,shape,color,position,scale) => {
        const mesh = new T.Mesh(geometry[shape],materials[color]);
        mesh.name = name; mesh.position.set(...position); mesh.scale.set(...scale);
        parent.add(mesh);
        return mesh;
      };
      const joint = (parent,x,y,z = 0) => {
        const group = new T.Group(); group.position.set(x,y,z); parent.add(group);
        return group;
      };
      const box = (parent,name,color,position,scale) => part(parent,name,'box',color,position,scale);
      // The visor, nose and boot toes mark the model's local +Z as forward.
      part(this.body,'worker-hips','round','trousers',[0,0.901,0],[0.161,0.123,0.102]);
      this.vest = part(this.body,'worker-vest','vest','vest',[0,0.9,0],[0.205,0.46,0.128]);
      part(this.body,'worker-reflective-band','band','reflector',[0,1.044,0],[0.193,0.033,0.124]);
      this.zipper = part(this.body,'worker-zipper','round','vestTrim',[0,1.144,0.126],[0.005,0.145,0.005]);
      part(this.body,'worker-zipper-pull','round','hatTrim',[0,1.281,0.126],[0.009,0.013,0.008]);
      part(this.body,'worker-neck','round','skin',[0,1.355,0.009],[0.051,0.076,0.048]);
      part(this.body,'worker-collar','round','shirtTrim',[0,1.325,0.01],[0.084,0.048,0.069]);
      part(this.body,'worker-badge','round','reflector',[-0.066,1.222,0.121],[0.023,0.011,0.008]);
      const hatTop = 1.701, headHeightScale = 1.09;
      const head = joint(this.body,0,hatTop * (1 - headHeightScale));
      head.scale.set(1.14,headHeightScale,1.05);
      part(head,'worker-head','head','skin',[0,1.475,0.012],[0.102,0.119,0.104]);
      part(head,'worker-nose','round','skin',[0,1.474,0.113],[0.012,0.016,0.012]);
      part(head,'worker-smile','smile','faceDetail',[0,1.433,0.113],[1,1,1]);
      part(head,'worker-hair','round','trim',[0,1.538,-0.034],[0.101,0.059,0.079]);
      this.arms = []; this.legs = []; this.pockets = [];
      for(const side of [-1,1]){
        part(head,'worker-ear','round','skin',[side * 0.094,1.477,0.003],[0.018,0.025,0.024]);
        const eye = part(head,'worker-eye','round','trim',[side * 0.038,1.494,0.108],[0.0125,0.018,0.008]);
        eye.rotation.y = side * 0.36;
        part(head,'worker-eye-highlight','round','highlight',[side * 0.038 - 0.003,1.5,0.115],[0.004,0.005,0.003]);
        const brow = part(head,'worker-brow','brow','trim',[side * 0.038,1.521,0.106],[1,1,1]);
        brow.rotation.y = side * 0.38;
        const cheek = part(head,'worker-cheek','round','blush',[side * 0.059,1.466,0.097],[0.019,0.011,0.0045]);
        cheek.rotation.y = side * 0.55;
        const tape = part(this.body,'worker-shoulder-tape','patch','reflector',[side * 0.105,1.193,0.107],[0.014,0.112,0.012]);
        tape.rotation.set(0,side * 0.28,side * -0.09);
        const pocket = part(this.body,'worker-pocket','patch','vestTrim',[side * 0.102,0.996,0.1],[0.01,0.042,0.007]);
        pocket.rotation.y = side * 0.38;
        pocket.rotation.z = Math.PI / 2;
        this.pockets.push(pocket);
        const shoulder = joint(this.body,side * 0.207,1.298);
        const elbow = joint(shoulder,0,-upperArm);
        const wrist = joint(elbow,0,-forearm);
        part(shoulder,'worker-upper-sleeve','limb','shirt',[-side * 0.012,0.045,0],[0.071,0.35,0.069]);
        part(elbow,'worker-elbow','round','shirt',[0,-0.012,0],[0.054,0.047,0.052]);
        part(elbow,'worker-lower-sleeve','limb','shirt',[0,0.039,0],[0.059,0.307,0.056]);
        part(elbow,'worker-cuff','round','shirtTrim',[0,-0.25,0],[0.045,0.035,0.042]);
        part(wrist,'worker-glove','round','glove',[0,-0.027,0.004],[0.045,0.068,0.033]);
        part(wrist,'worker-thumb','round','glove',[-side * 0.033,-0.025,0.02],[0.021,0.037,0.02]);
        this.arms.push({shoulder,elbow,wrist,side});

        const hip = joint(this.body,side * 0.083,hipHeight);
        const knee = joint(hip,0,-thighLength);
        const ankle = joint(knee,0,-shinLength);
        part(hip,'worker-thigh','limb','trousers',[0,0.055,0],[0.088,0.502,0.09]);
        part(knee,'worker-knee','round','trousers',[0,0.005,0],[0.067,0.059,0.067]);
        part(knee,'worker-shin','limb','trousers',[0,0.043,0],[0.068,0.429,0.071]);
        part(ankle,'worker-boot','shoe','boots',[0,-0.07,0.047],[0.068,0.108,0.136]);
        part(ankle,'worker-sole','sole','sole',[0,-0.082,0.047],[0.07,0.024,0.138]);
        this.legs.push({hip,knee,ankle});
      }
      part(head,'worker-hard-hat','helmet','helmet',[0,1.56,-0.002],[0.12,0.141,0.127]);
      part(head,'worker-helmet-rim','round','hatTrim',[0,1.557,0.012],[0.122,0.012,0.134]);
      const visor = part(head,'worker-visor','round','helmet',[0,1.566,0.059],[0.116,0.014,0.117]);
      visor.rotation.x = 0.085;
      const mark = joint(head,0,1.608,0.121);
      mark.rotation.x = -0.42;
      box(mark,'worker-safety-cross','safety',[0,0,0],[0.012,0.033,0.004]);
      box(mark,'worker-safety-cross-bar','safety',[0,0,0.001],[0.033,0.012,0.004]);
    }
    static makeAssets(){
      const T = world.THREE;
      const lathe = profile => new T.LatheGeometry(profile.map(([radius,y]) => new T.Vector2(radius,y)),16);
      const curve = (start,control,end,radius) => new T.TubeGeometry(new T.QuadraticBezierCurve3(
        new T.Vector3(...start),new T.Vector3(...control),new T.Vector3(...end)),10,radius,6);
      return {
        geometry:{
          box:new T.BoxGeometry(1,1,1),
          round:new T.SphereGeometry(1,14,10),
          vest:lathe([[0,0],[0.63,0],[0.79,0.035],[0.9,0.13],[0.94,0.36],[1,0.64],[0.97,0.79],
            [0.84,0.89],[0.57,0.965],[0.34,1],[0,1]]),
          band:lathe([[0.99,0],[1,0.12],[0.99,0.9],[0.98,1]]),
          patch:lathe([[0,-1],[0.65,-0.99],[0.94,-0.94],[1,-0.88],[1,0.88],[0.94,0.94],[0.65,0.99],[0,1]]),
          limb:lathe([[0,-1],[0.38,-1],[0.62,-0.95],[0.72,-0.79],[0.83,-0.55],[0.97,-0.27],
            [1,-0.17],[0.86,-0.07],[0.57,-0.02],[0,0]]),
          shoe:lathe([[0,0],[0.87,0],[0.99,0.12],[1,0.28],[0.88,0.51],[0.69,0.74],[0.48,0.92],[0.22,1],[0,1]]),
          sole:lathe([[0,0],[0.85,0],[0.97,0.14],[1,0.46],[0.99,0.74],[0.87,1],[0,1]]),
          head:lathe([[0,-1],[0.42,-0.97],[0.69,-0.83],[0.9,-0.61],[1,-0.23],[1,0.16],
            [0.93,0.55],[0.75,0.82],[0.35,0.98],[0,1]]),
          smile:curve([-0.027,0.008,-0.004],[0,-0.018,0.005],[0.027,0.008,-0.004],0.0034),
          brow:curve([-0.017,-0.002,-0.003],[0,0.01,0.003],[0.017,-0.002,-0.003],0.0034),
          helmet:lathe([[0,0],[0.99,0],[1,0.14],[0.91,0.43],[0.65,0.76],[0.32,0.94],[0,1]])
        },
        materials:Object.fromEntries(Object.entries({
          vest:'#f5a264', vestTrim:'#ba754c', reflector:'#fff0cd', helmet:'#fff4d9', skin:'#e0a887',
          shirt:'#537487', shirtTrim:'#425e70', trousers:'#506777', boots:'#3d5059', glove:'#687e88', sole:'#34434a',
          trim:'#352924', faceDetail:'#814737', blush:'#d38678', highlight:'#fff8ea',
          hatTrim:'#8c9185', safety:'#278258'
        }).map(([part,color]) => [part,new T.MeshLambertMaterial({ color })]))
      };
    }
    poseLeg({hip,knee,ankle},ahead,lift){
      const down = hipHeight + this.body.position.y - ankleHeight - lift;
      const extension = Math.min(thighLength + shinLength,Math.hypot(ahead,down));
      const straight = thighLength + shinLength - extension < 1e-8;
      const hipFlex = straight ? 0 : Math.acos(clampCosine((thighLength ** 2 + extension ** 2 - shinLength ** 2) / (2 * thighLength * extension)));
      const bend = straight ? 0 : Math.acos(clampCosine((extension ** 2 - thighLength ** 2 - shinLength ** 2) / (2 * thighLength * shinLength)));
      hip.rotation.x = -Math.atan2(ahead,down) - hipFlex;
      knee.rotation.x = bend;
      ankle.rotation.x = -hip.rotation.x - bend;
    }
    walk(distance,moving,remaining = Infinity){
      this.travel = moving ? this.travel + distance : 0;
      const cycle = this.travel / stride % 1;
      const blend = world.easeMotion(Math.min(this.travel,remaining) / 0.32);
      const extension = thighLength + shinLength - 0.004 * blend;
      let drop = 0;
      for(const [index,leg] of this.legs.entries()){
        const phase = (cycle + index / 2) % 1;
        const swing = Math.max(0,(phase - stance) / (1 - stance));
        leg.ahead = (phase < stance ? stride * (stance / 2 - phase) :
          stride * stance * (swing * swing * (3 - 2 * swing) - 0.5)) * blend;
        leg.lift = 0.085 * Math.sin(swing * Math.PI) * blend;
        // Keep the stance foot planted while the hips rise over it between steps.
        const maxDown = Math.sqrt(extension ** 2 - leg.ahead ** 2);
        drop = Math.max(drop,hipHeight - ankleHeight - leg.lift - maxDown);
        const { shoulder,elbow,wrist,side } = this.arms[index], armSwing = Math.cos(phase * Math.PI * 2) * blend;
        shoulder.rotation.set(0.32 * armSwing,0,side * 0.07);
        elbow.rotation.set(-0.16 - 0.14 * Math.max(0,-armSwing),0,0);
        wrist.rotation.set(0,0,0);
      }
      this.body.position.y = -drop;
      for(const leg of this.legs) this.poseLeg(leg,leg.ahead,leg.lift);
    }
    holdCargo(heldCount,gesture){
      if(gesture) this.body.worldToLocal(this.armTarget.copy(gesture.position));
      for(const arm of this.arms){
        if(heldCount){
          this.reachCargo(arm,arm.side * (heldCount === 1 ? 0.128 : 0.217),0.99,0.32);
        }
        if(gesture && (!heldCount || arm.side === 1)){
          this.reachCargo(arm,this.armTarget.x + arm.side * 0.103,this.armTarget.y - 0.087,this.armTarget.z,gesture.weight);
        }
      }
    }
    reachCargo({shoulder,elbow,wrist,side},x,y,z,weight = 1){
      const [restShoulder,restElbow,restWrist] = this.restRotations;
      if(weight < 1){
        restShoulder.copy(shoulder.quaternion);
        restElbow.copy(elbow.quaternion);
        restWrist.copy(wrist.quaternion);
      }
      const direction = this.armDirection.set(x,y,Math.max(0.17,z)).sub(shoulder.position);
      const distance = Math.max(0.04,Math.min(upperArm + forearm - 0.001,direction.length()));
      direction.normalize();
      const along = (upperArm ** 2 + distance ** 2 - forearm ** 2) / (2 * distance);
      const pole = this.elbowPole.set(side * 0.37,-1,-0.15);
      pole.addScaledVector(direction,-pole.dot(direction)).normalize();
      const upper = this.elbowOffset.copy(direction).multiplyScalar(along)
        .addScaledVector(pole,Math.sqrt(Math.max(0,upperArm ** 2 - along ** 2)));
      const lower = this.forearmOffset.copy(direction).multiplyScalar(distance).sub(upper);
      shoulder.quaternion.setFromUnitVectors(this.armRestAxis,upper.normalize());
      lower.applyQuaternion(this.armRotation.copy(shoulder.quaternion).invert()).normalize();
      elbow.quaternion.setFromUnitVectors(this.armRestAxis,lower);
      wrist.quaternion.copy(shoulder.quaternion).multiply(elbow.quaternion).invert().multiply(this.gripRotation);
      if(weight < 1){
        shoulder.quaternion.slerp(restShoulder,1 - weight);
        elbow.quaternion.slerp(restElbow,1 - weight);
        wrist.quaternion.slerp(restWrist,1 - weight);
      }
    }
  }
  world.WorkerAnimator = WorkerAnimator;
})(window);
