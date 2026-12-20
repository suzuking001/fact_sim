// Procedural six-joint robot. Its targets come from logical Work, never a loop clock.
(function(root){
  'use strict';
  const world = root.FactSim3D;
  const lerp = (a,b,t) => ({ x:a.x + (b.x - a.x) * t, y:a.y + (b.y - a.y) * t, z:a.z + (b.z - a.z) * t });
  // Reference dimensions in meters for the built-in robot at 1× scale.
  const arm = Object.freeze({ shoulderY:0.67,upper:1.075,lower:1.28,reach:2.655 });
  world.robotArmDimensions = () => arm;
  const robotColors = { paint:'#ffd122', casting:'#edb51a', graphite:'#565b5c', rubber:'#222528',
    steel:'#a7afb5', cable:'#8c9595', motor:'#272b2e', connector:'#ad342c', copper:'#bc824f' };
  const housingScale = 1.12;
  const flangeLength = 0.13;
  const toolReach = arm.reach - arm.upper - arm.lower;
  const flangeOffset = flangeLength / housingScale, gripOffset = (toolReach - flangeLength) / housingScale;
  // Flange-to-wire offset of the long, curved CO₂/MAG torch, in meters.
  const torchTip = { y:0.426,z:-0.128 };
  const shoulderMin = -Math.PI / 3;
  const shoulderMax = 4 * Math.PI / 9;
  const shoulderMargin = Math.PI / 60;
  const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
  const subtract = (a,b) => ({ x:a.x - b.x, y:a.y - b.y, z:a.z - b.z });
  const dot = (a,b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const distance = (a,b) => Math.hypot(a.x - b.x,a.y - b.y,a.z - b.z);
  const angleDelta = (from,to) => Math.atan2(Math.sin(to - from),Math.cos(to - from));
  const heading = (point,fallback) => Math.hypot(point.x,point.z) > 1e-8 ? Math.atan2(point.x,point.z) : fallback;
  const pickupEnd = 0.2;
  world.robotPickupEnd = pickupEnd;
  const turnStart = 0.4;
  const turnEnd = 0.67;
  world.robotPlacementEnd = 0.2;
  world.robotHandoffEnd = 0.35;

  world.robotToolRange = (object,previous,next) => {
    const maxReach = arm.reach - 0.001;
    const minReach = Math.abs(Math.hypot(arm.lower,toolReach) - arm.upper) + 0.02;
    const localToWorld = point => world.transformLocalPoint(point,object);
    const basis = {
      x:subtract(localToWorld({x:1}),object.position),
      y:subtract(localToWorld({y:1}),object.position),
      z:subtract(localToWorld({z:1}),object.position)
    };
    const toLocal = point => {
      const offset = subtract(point,object.position);
      return { x:dot(offset,basis.x) / dot(basis.x,basis.x),
        y:dot(offset,basis.y) / dot(basis.y,basis.y), z:dot(offset,basis.z) / dot(basis.z,basis.z) };
    };
    const shoulder = { x:0,y:arm.shoulderY,z:0 };
    const height = toLocal(world.portPosition(object)).y - shoulder.y;
    const transferCenter = { ...shoulder,y:shoulder.y + clamp(height,minReach,maxReach * 0.9) };
    // Lift the folded arm over the first axis for turning. The pickup and drop heights
    // still come from the transfer endpoints.
    const center = { ...shoulder,y:shoulder.y + clamp(height,maxReach * 0.60,maxReach * 0.9) };
    const fromShoulder = subtract(transferCenter,shoulder);
    const remaining = maxReach ** 2 - dot(fromShoulder,fromShoulder);
    const limitReach = end => {
      const direction = subtract(end,transferCenter);
      const lengthSquared = dot(direction,direction);
      if(lengthSquared < 1e-12) return transferCenter;
      const projection = dot(fromShoulder,direction);
      const fraction = (Math.sqrt(projection ** 2 + lengthSquared * remaining) - projection) / lengthSquared;
      return lerp(transferCenter,end,Math.min(1,fraction));
    };
    const limitPosture = (from,end) => {
      const withinLimits = progress => {
        const target = lerp(from,end,progress);
        const pose = solveGripPose(Math.hypot(target.x,target.z),target.y - shoulder.y,arm,toolReach);
        return pose.shoulder >= shoulderMin + shoulderMargin && pose.shoulder <= shoulderMax - shoulderMargin;
      };
      for(let step = 1; step <= 8; step++){
        if(withinLimits(step / 8)) continue;
        // Keep the complete extension path inside the shoulder's working range.
        let low = (step - 1) / 8, high = step / 8;
        for(let i = 0; i < 16; i++){
          const middle = (low + high) / 2;
          if(withinLimits(middle)) low = middle;
          else high = middle;
        }
        return lerp(from,end,low);
      }
      return end;
    };
    const transferPath = target => {
      const reachable = limitReach(target);
      const direct = limitPosture(center,reachable);
      if(direct === reachable) return { end:direct,lift:null };
      // Extend at a comfortable height before lowering the tool to a nearby or low station.
      const level = Math.sqrt(Math.max(0,maxReach ** 2 - reachable.x ** 2 - reachable.z ** 2));
      const lift = limitPosture(center,{ ...reachable,y:Math.min(center.y,shoulder.y + level) });
      const end = limitPosture(lift,{ ...lift,y:reachable.y });
      return distance(end,reachable) < distance(direct,reachable) ? { end,lift } : { end:direct,lift:null };
    };
    const backward = previous ? toLocal(previous) : next ? lerp(transferCenter,toLocal(next),-1) : { ...transferCenter,z:-maxReach };
    const forward = next ? toLocal(next) : previous ? lerp(transferCenter,toLocal(previous),-1) : { ...transferCenter,z:maxReach };
    const input = transferPath(backward), output = transferPath(forward);
    const pickup = localToWorld(input.end), placement = localToWorld(output.end), midpoint = localToWorld(center);
    const pickupLift = input.lift ? localToWorld(input.lift) : null;
    const placementLift = output.lift ? localToWorld(output.lift) : null;
    const inputYaw = heading(input.end,heading(output.end,0) + Math.PI);
    return {
      pickup,pickupLift,waitInput:lerp(pickupLift || pickup,midpoint,0.5),center:midpoint,
      waitOutput:lerp(midpoint,placementLift || placement,0.5),placement,placementLift,
      inputYaw,outputYaw:heading(output.end,inputYaw + Math.PI)
    };
  };

  function move(from,to,progress,lift){
    if(lift){
      const first = distance(from,lift), second = distance(lift,to);
      if(first > 1e-6 && second > 1e-6){
        const split = first / (first + second);
        return progress < split ? lerp(from,lift,world.easeMotion(progress / split))
          : lerp(lift,to,world.easeMotion((progress - split) / (1 - split)));
      }
    }
    return lerp(from,to,world.easeMotion(progress));
  }

  function turnPose(center,from,to,progress){
    const fraction = world.easeMotion((progress - turnStart) / (turnEnd - turnStart));
    return { position:center,yaw:from + angleDelta(from,to) * fraction };
  }

  world.robotProcessPose = (range,progress) => {
    progress = Number(progress) || 0;
    if(progress < pickupEnd){
      return { state:'LOAD',position:move(range.waitInput,range.pickup,progress / pickupEnd,range.pickupLift),
        yaw:range.inputYaw,holding:false };
    }
    if(progress < turnStart){
      return { state:'PROCESS',position:move(range.pickup,range.center,(progress - pickupEnd) / (turnStart - pickupEnd),range.pickupLift),
        yaw:range.inputYaw,holding:true };
    }
    if(progress < turnEnd){
      return { state:'PROCESS',...turnPose(range.center,range.inputYaw,range.outputYaw,progress),holding:true };
    }
    return { state:progress < 0.8 ? 'PROCESS' : 'UNLOAD',
      position:lerp(range.center,range.waitOutput,world.easeMotion((progress - turnEnd) / (1 - turnEnd))),
      yaw:range.outputYaw,holding:true };
  };

  world.robotRecoveryPose = (range,progress) => {
    const release = world.robotPlacementEnd;
    if(progress < release){
      return { position:move(range.waitOutput,range.placement,progress / release,range.placementLift),yaw:range.outputYaw };
    }
    if(progress < turnStart){
      return { position:move(range.placement,range.center,(progress - release) / (turnStart - release),range.placementLift),yaw:range.outputYaw };
    }
    if(progress < turnEnd) return turnPose(range.center,range.outputYaw,range.inputYaw,progress);
    return { position:lerp(range.center,range.waitInput,world.easeMotion((progress - turnEnd) / (1 - turnEnd))),yaw:range.inputYaw };
  };

  function solveArm(radius,height,upper,lower){
    const distance = Math.min(upper + lower - 0.0001, Math.max(Math.abs(upper - lower) + 0.0001, Math.hypot(radius,height)));
    const elbow = Math.acos(clamp((distance * distance - upper * upper - lower * lower) / (2 * upper * lower),-1,1));
    const shoulder = Math.atan2(radius,height) - Math.atan2(lower * Math.sin(elbow), upper + lower * Math.cos(elbow));
    return { shoulder, elbow };
  }

  function solveGripPose(radius,height,arm,reach){
    const {upper,lower} = arm;
    const extended = solveArm(radius,height,upper,lower + reach);
    const distance = Math.hypot(radius,height);
    const required = Math.max(0,distance - upper + 0.0001);
    const bendLimit = Math.acos(clamp((required ** 2 - lower ** 2 - reach ** 2) / (2 * lower * reach),0,1));
    const bendWeight = world.easeMotion((upper + lower + reach - distance) / (2 * reach));
    const desiredBend = clamp(Math.PI - extended.shoulder - extended.elbow,-Math.PI / 2,Math.PI / 2);
    const bend = clamp(desiredBend * bendWeight,-bendLimit,bendLimit);
    const along = lower + reach * Math.cos(bend), across = reach * Math.sin(bend);
    const pose = solveArm(radius,height,upper,Math.hypot(along,across));
    return { shoulder:pose.shoulder, elbow:pose.elbow - Math.atan2(across,along), wrist:bend };
  }

  // Rounded cross-sections follow the taper and offset of the cast housing.
  function castHousing(T,sections,radius,segments){
    const positions = [], indices = [], count = 4 * (segments + 1);
    const corners = [[1,-1],[1,1],[-1,1],[-1,-1]];
    for(const [y,width,depth,x = 0,z = 0] of sections){
      const round = Math.min(width,depth) * radius;
      for(let corner = 0; corner < corners.length; corner++){
        const [sideX,sideZ] = corners[corner];
        const centerX = x + sideX * (width / 2 - round);
        const centerZ = z + sideZ * (depth / 2 - round);
        for(let i = 0; i <= segments; i++){
          const angle = (corner - 1 + i / segments) * Math.PI / 2;
          positions.push(centerX + round * Math.cos(angle),y,centerZ + round * Math.sin(angle));
        }
      }
    }
    for(let ring = 0; ring < sections.length - 1; ring++){
      for(let i = 0; i < count; i++){
        const a = ring * count + i, b = ring * count + (i + 1) % count;
        indices.push(a,a + count,b + count,a,b + count,b);
      }
    }
    for(const end of [0,sections.length - 1]){
      const cap = positions.length / 3;
      positions.push(...positions.slice(end * count * 3,(end + 1) * count * 3));
      for(let i = 1; i < count - 1; i++){
        if(end === 0) indices.push(cap,cap + i,cap + i + 1);
        else indices.push(cap,cap + i + 1,cap + i);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    return geometry;
  }

  // One indexed, vertex-colored geometry per rigid part and level of detail.
  function buildAssembly(T,build,detailed,palette){
    const positions = [], normals = [], colors = [], indices = [];
    const paint = (geometry,color,position = [0,0,0],across = false) => {
      if(across) geometry.rotateZ(Math.PI / 2);
      geometry.translate(...position);
      const tint = new T.Color(palette[color]), offset = positions.length / 3;
      for(const value of geometry.attributes.position.array) positions.push(value);
      for(const value of geometry.attributes.normal.array) normals.push(value);
      for(let i = 0; i < geometry.attributes.position.count; i++) colors.push(tint.r,tint.g,tint.b);
      for(const index of geometry.index.array) indices.push(offset + index);
      geometry.dispose();
    };
    const box = (size,position,color) => paint(new T.BoxGeometry(...size),color,position);
    const cylinder = (diameter,height,position,color,across = false,tessellation = 12) => {
      const radius = diameter / 2;
      paint(new T.CylinderGeometry(radius,radius,height,detailed ? tessellation : Math.min(tessellation,8)),color,position,across);
    };
    const casting = (sections,color,radius = 0.24) => paint(castHousing(T,sections,radius,detailed ? 4 : 1),color);
    const cable = (points,radius,color = 'cable') => {
      const path = new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point)));
      paint(new T.TubeGeometry(path,(points.length - 1) * (detailed ? 4 : 2),radius,detailed ? 8 : 5),color);
    };
    const sleeve = (from,to,diameter,endDiameter,color) => {
      const start = new T.Vector3(...from), end = new T.Vector3(...to);
      const direction = end.clone().sub(start);
      const geometry = new T.CylinderGeometry(endDiameter / 2,diameter / 2,direction.length(),detailed ? 18 : 8);
      const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),direction.normalize());
      geometry.applyQuaternion(rotation);
      paint(geometry,color,start.lerp(end,0.5).toArray());
    };
    const bolts = (x,y,radius,count = 8) => {
      for(let i = 0; i < count; i++){
        const angle = i * 2 * Math.PI / count;
        cylinder(0.018,0.012,[x,y + radius * Math.cos(angle),radius * Math.sin(angle)],'motor',true,6);
      }
    };
    const motor = ([length,height,depth],[x,y,z],vertical = false) => {
      const motorBox = (size,[along,up,side],color) => {
        if(vertical) box([size[1],size[0],size[2]],[x - up,y + along,z + side],color);
        else box(size,[x + along,y + up,z + side],color);
      };
      motorBox([length,height,depth],[0,0,0],'motor');
      motorBox([0.025,height * 0.91,depth * 0.91],[length / 2 + 0.01,0,0],'connector');
      if(detailed){
        for(const offset of [-0.29,0,0.29]){
          motorBox([length * 0.82,0.012,0.014],[0,offset * height,depth / 2],'graphite');
        }
        motorBox([length * 0.42,0.034,depth * 0.37],[0,height / 2,0],'rubber');
      }
    };
    build({ box,cylinder,casting,cable,sleeve,bolts,motor,detailed });
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices);
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    return geometry;
  }

  class RobotAnimator {
    constructor(parent,object,materials,parts,toolType = 'gripper'){
      const T = world.THREE, dimensions = arm;
      const welding = toolType === 'torch';
      this.toolReach = welding ? Math.hypot(flangeLength + torchTip.y,torchTip.z) : toolReach;
      this.toolPitch = welding ? Math.atan2(torchTip.z,flangeLength + torchTip.y) : 0;
      this.color = object.animation.color;
      const palette = this.color ? { ...robotColors,paint:this.color,casting:new T.Color(this.color).multiplyScalar(0.74) } : robotColors;
      this.dimensions = dimensions; this.state = 'IDLE'; this.workId = null;
      this.root = new T.Group(); this.root.name = 'robot:' + object.id; parent.add(this.root);
      this.parts = parts; this.assemblies = []; this.target = new T.Vector3(); this.toolPosition = new T.Vector3();
      const pivot = (name,parent,y = 0) => {
        const node = new T.Group(); node.name = 'robot-' + name + ':' + object.id;
        parent.add(node); node.position.y = y;
        return node;
      };
      const size = housingScale;
      this.size = size;
      const height = dimensions.shoulderY / size, upper = dimensions.upper / size, lower = dimensions.lower / size;
      const assembly = (name,parent,span,build) => {
        const key = JSON.stringify([name,span,this.color]);
        let shared = parts.get(key);
        if(!shared){
          shared = { detail:buildAssembly(T,build,true,palette), distant:buildAssembly(T,build,false,palette), count:0 };
          parts.set(key,shared);
        }
        shared.count++;
        const mesh = new T.Mesh(shared.detail,materials.robot);
        mesh.name = name; mesh.scale.setScalar(size);
        parent.add(mesh);
        this.assemblies.push({ key,mesh,shared });
      };
      assembly('robot-base', this.root, 0, ({ casting,cylinder,detailed }) => {
        casting([[0,0.67,0.65],[0.034,0.67,0.65],[0.045,0.64,0.62]],'graphite',0.085);
        casting([[0.039,0.59,0.55],[0.064,0.58,0.54],[0.125,0.45,0.43],[0.164,0.428,0.42]],'graphite',0.34);
        cylinder(0.486,0.056,[0,0.171,0],'rubber',false,24);
        cylinder(0.459,0.019,[0,0.207,0],'motor',false,24);
        if(detailed){
          for(const x of [-0.265,0.265]) for(const z of [-0.251,0.251]){
            cylinder(0.061,0.008,[x,0.05,z],'rubber');
            cylinder(0.038,0.014,[x,0.056,z],'steel',false,6);
          }
        }
      });
      this.statusLamp = new T.Mesh(new T.BoxGeometry(0.067 * size,0.028 * size,0.021 * size),materials.dark);
      this.statusLamp.name = 'robot-status';
      this.root.add(this.statusLamp); this.statusLamp.position.set(0,0.088 * size,-0.243 * size);

      this.base = pivot('base-yaw', this.root);
      assembly('robot-turret', this.base, height, ({ casting,box,cylinder,motor,bolts,detailed }) => {
        casting([[0.209,0.455,0.455],[0.25,0.51,0.5],[0.31,0.52,0.5],[0.393,0.41,0.39,0.038,-0.014]],'paint',0.37);
        casting([[0.278,0.26,0.36,0.104,-0.008],[0.379,0.252,0.35,0.122,-0.019],
          [height - 0.09,0.217,0.313,0.145,-0.019],[height + 0.061,0.221,0.31,0.145,0],
          [height + 0.13,0.184,0.204,0.153,0]],'paint',0.35);
        // The vertical J1 motor is offset to the rear and turns with the turret.
        casting([[0.247,0.25,0.245,0.109,-0.151],[0.302,0.234,0.228,0.138,-0.164],
          [0.383,0.181,0.176,0.17,-0.201]],'paint',0.27);
        cylinder(0.174,0.03,[0.17,0.392,-0.201],'casting',false,20);
        motor([0.171,0.151,0.151],[0.17,0.48,-0.201],true);
        cylinder(0.348,0.046,[0.235,height,0],'paint',true,28);
        cylinder(0.279,0.025,[0.268,height,0],'casting',true,24);
        cylinder(0.211,0.018,[0.285,height,0],'motor',true,24);
        motor([0.164,0.13,0.135],[0.35,height,-0.015]);
        if(detailed){
          bolts(0.284,height,0.118);
          box([0.102,0.067,0.034],[0.065,0.279,-0.232],'motor');
        }
      });
      this.shoulder = pivot('shoulder',this.base,dimensions.shoulderY);
      assembly('robot-upper-arm', this.shoulder, upper, ({ box,casting,cylinder,cable,bolts,detailed }) => {
        casting([[-0.157,0.18,0.195,-0.071],[-0.096,0.264,0.304,-0.068],[0.034,0.281,0.342,-0.056,0.01],
          [0.18,0.237,0.313,-0.045,0.069],[upper * 0.43,0.188,0.264,-0.045,0.097],
          [upper * 0.67,0.171,0.205,-0.066,0.061],[upper - 0.09,0.197,0.237,-0.061,0.008],
          [upper + 0.066,0.197,0.206,-0.048,-0.006],[upper + 0.114,0.166,0.145,-0.048,-0.006]],'paint',0.32);
        cylinder(0.331,0.023,[-0.174,0,0],'rubber',true,28);
        cylinder(0.355,0.033,[-0.198,0,0],'paint',true,28);
        cylinder(0.306,0.028,[-0.225,0,0],'casting',true,24);
        cylinder(0.258,0.016,[-0.243,0,0],'paint',true,24);
        cable([[-0.117,upper - 0.303,0.119],[-0.157,upper - 0.227,0.137],[-0.239,upper - 0.118,0.143],
          [-0.268,upper - 0.027,0.107],[-0.232,upper,0.068]],0.022);
        if(detailed){
          bolts(-0.254,0,0.112);
          casting([[0.14,0.018,0.15,-0.166,0.047],[0.27,0.028,0.145,-0.15,0.07],
            [upper * 0.57,0.027,0.106,-0.141,0.063],[upper * 0.72,0.018,0.055,-0.149,0.034]],'casting');
          box([0.044,0.049,0.032],[-0.117,upper - 0.306,0.112],'motor');
        }
      });
      this.elbow = pivot('elbow',this.shoulder,dimensions.upper);
      assembly('robot-forearm', this.elbow, lower, ({ casting,box,cylinder,cable,motor,bolts,detailed }) => {
        casting([[-0.122,0.193,0.192,-0.016],[-0.075,0.233,0.275,-0.013],[0.095,0.241,0.278,-0.005,0.019],
          [0.245,0.215,0.224,0.022,0.026],[lower * 0.49,0.164,0.173,0.007,0.012],
          [lower * 0.75,0.125,0.139,0,0.008],[lower - 0.14,0.114,0.118],[lower - 0.08,0.109,0.11]],'paint',0.41);
        // J3 motor and reducer share the elbow's local X axis.
        cylinder(0.213,0.034,[0.104,0,0],'casting',true,24);
        motor([0.148,0.147,0.147],[0.094,0,0]);
        cylinder(0.284,0.067,[-0.157,0,0],'paint',true,24);
        cylinder(0.262,0.025,[-0.2,0,0],'rubber',true,24);
        cylinder(0.238,0.019,[-0.22,0,0],'casting',true,24);
        if(detailed){
          bolts(-0.231,0,0.094);
          box([0.09,0.11,0.025],[0.02,0.158,-0.105],'casting');
          cable([[0.152,0.049,0.055],[0.156,0.102,0.073],[0.124,0.139,0.088],[0.065,0.169,0.084]],0.013);
        }
      });
      this.roll = pivot('forearm-roll',this.elbow,dimensions.lower);
      assembly('robot-roll-collar', this.roll, 0, ({ cylinder }) => {
        cylinder(0.129,0.046,[0,-0.073,0],'paint',false,18);
        cylinder(0.121,0.038,[0,-0.032,0],'rubber',false,20);
        cylinder(0.108,0.016,[0,-0.012,0],'steel',false,18);
      });
      this.wrist = pivot('wrist-pitch',this.roll);
      assembly('robot-wrist-housing', this.wrist, 0, ({ casting,cylinder }) => {
        casting([[-0.048,0.101,0.092],[-0.016,0.145,0.13],[0.027,0.144,0.132],
          [0.057,0.106,0.101],[0.084,0.101,0.098]],'paint',0.37);
        for(const x of [-0.07,0.07]){
          cylinder(0.111,0.021,[x,0,0],'casting',true,18);
          cylinder(0.083,0.016,[x * 1.19,0,0],'paint',true,16);
        }
        cylinder(0.106,0.02,[0,flangeOffset - 0.01,0],'motor',false,20);
        cylinder(0.084,0.007,[0,flangeOffset - 0.0035,0],'steel',false,20);
      });
      this.flange = pivot('tool-yaw',this.wrist,flangeOffset * size);
      this.tool = pivot(welding ? 'torch-tip' : 'grip-center',this.flange,welding ? torchTip.y : gripOffset * size);
      if(welding){
        this.tool.position.z = torchTip.z;
        assembly('robot-torch',this.flange,0,({ casting,cable,sleeve }) => {
          const local = point => point.map(value => value / size);
          const tube = (points,radius,color) => cable(points.map(local),radius / size,color);
          const section = (from,to,diameter,endDiameter,color) => sleeve(local(from),local(to),diameter / size,endDiameter / size,color);
          const axial = (from,to,diameter,endDiameter,color) => section([0,from,0],[0,to,0],diameter,endDiameter,color);
          axial(0,0.026,0.133,0.131,'steel');
          axial(0.025,0.052,0.105,0.102,'rubber');
          casting([[0.044,0.093,0.08],[0.075,0.093,0.079],[0.108,0.061,0.061]]
            .map(local),'graphite',0.38);
          axial(0.099,0.132,0.059,0.047,'steel');
          tube([[0,0.125,0],[0,0.175,0.002],[0,0.223,-0.016],[0,0.275,-0.043],
            [0,0.324,-0.070],[0,0.351,-0.086]],0.017,'steel');
          tube([[0.054,0.026,-0.014],[0.086,0.059,-0.025],[0.073,0.12,0.011],[0.034,0.142,0.026]],0.009,'rubber');
          section([0,0.334,-0.076],[0,0.358,-0.089],0.052,0.051,'graphite');
          section([0,0.353,-0.086],[0,0.378,-0.1],0.052,0.053,'steel');
          section([0,0.377,-0.1],[0,0.413,-0.12],0.053,0.039,'steel');
          section([0,0.412,-0.12],[0,0.414,-0.121],0.035,0.034,'motor');
          section([0,0.411,-0.119],[0,0.423,-0.126],0.013,0.01,'copper');
          section([0,0.422,-0.126],[0,torchTip.y,torchTip.z],0.004,0.004,'steel');
        });
      }else assembly('robot-gripper', this.flange, 0, ({ box,cylinder,detailed }) => {
        cylinder(0.135,0.024,[0,0.012,0],'graphite',false,16);
        cylinder(0.099,0.028,[0,0.037,0],'steel');
        box([0.285,0.065,0.108],[0,0.077,0],'graphite');
        for(const x of [-0.143,0.143]){
          box([0.034,0.135,0.061],[x,0.165,0],'steel');
          if(detailed) box([0.042,0.046,0.071],[x * 0.92,0.218,0],'rubber');
        }
      });
      this.joints = [this.base,this.shoulder,this.elbow,this.roll,this.wrist,this.flange];
    }
    aim(position,state,workId,yaw){
      const target = this.root.worldToLocal(this.target.set(position.x,position.y,-position.z));
      const radius = Math.hypot(target.x,target.z);
      const baseYaw = this.base.rotation.y;
      this.base.rotation.y += angleDelta(baseYaw,yaw ?? heading(target,baseYaw));
      const pose = solveGripPose(radius,target.y - this.dimensions.shoulderY,this.dimensions,this.toolReach);
      this.shoulder.rotation.x = clamp(pose.shoulder,shoulderMin,shoulderMax);
      this.elbow.rotation.x = pose.elbow;
      this.wrist.rotation.x = pose.wrist - this.toolPitch;
      this.state = state; this.workId = workId;
      const tool = this.tool.getWorldPosition(this.toolPosition);
      return (tool.x - position.x) ** 2 + (tool.y - position.y) ** 2 + (tool.z + position.z) ** 2 < 0.025 ** 2;
    }
    setDetail(detailed){
      if(this.detailed === detailed) return;
      this.detailed = detailed;
      for(const {mesh,shared} of this.assemblies) mesh.geometry = detailed ? shared.detail : shared.distant;
    }
    setSelected(selected){
      if(!selected){
        this.releaseSelectionRing();
        return;
      }
      if(this.selectionRing) return;
      const T = world.THREE, radius = this.size * 0.456;
      const points = Array.from({ length:32 },(_,i) => {
        const angle = i * Math.PI / 16;
        return new T.Vector3(radius * Math.cos(angle),0.013,radius * Math.sin(angle));
      });
      this.selectionRing = new T.LineLoop(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({ color:'#454d57' }));
      this.root.add(this.selectionRing);
    }
    releaseSelectionRing(){
      if(!this.selectionRing) return;
      this.selectionRing.removeFromParent();
      this.selectionRing.geometry.dispose();
      this.selectionRing.material.dispose();
      this.selectionRing = null;
    }
    dispose(){
      this.releaseSelectionRing();
      this.root.removeFromParent();
      this.statusLamp.geometry.dispose();
      for(const {key,shared} of this.assemblies){
        if(--shared.count) continue;
        shared.detail.dispose(); shared.distant.dispose();
        this.parts.delete(key);
      }
    }
  }
  world.RobotAnimator = RobotAnimator;
})(window);
