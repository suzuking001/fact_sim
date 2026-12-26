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
  // J2 balancer pivots in the turret's YZ plane. Values use unscaled casting coordinates.
  const trunnion = { x:-0.04,y:0.442,z:-0.418 };
  const crankRadius = 0.078;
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
  const lowerStart = 0.85;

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
    const outputYaw = heading(output.end,inputYaw + Math.PI);
    const waitInput = lerp(pickupLift || pickup,midpoint,0.5);
    const posture = (hand,yaw,work,holding) => {
      const point = toLocal(hand);
      const joints = solveGripPose(Math.hypot(point.x,point.z),point.y - shoulder.y,arm,toolReach);
      return { position:hand,yaw,joints:{...joints,base:yaw,roll:0,tool:0},work,holding };
    };
    return {
      pickup,pickupLift,waitInput,center:midpoint,waitOutput:placement,placement,placementLift,
      inputYaw,outputYaw,
      inputPose:posture(waitInput,inputYaw,pickup,false),
      outputPose:posture(placement,outputYaw,placement,true),
      approach:placementLift || lerp(midpoint,placement,0.5)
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

  world.robotProcessPose = (range,progress,returnFrom) => {
    progress = clamp(Number(progress) || 0,0,1);
    if(returnFrom){
      // Back-to-back jobs have no recovery clock. Use the next process's opening
      // travel while the accepted part stays at the input port.
      const returnEnd = 0.35;
      if(progress < returnEnd){
        const pose = world.robotRecoveryPose(returnFrom,progress / returnEnd,range);
        return { ...pose,state:'LOAD',work:range.inputPose.work,holding:false };
      }
      progress = (progress - returnEnd) / (1 - returnEnd);
    }
    if(progress === 1) return { ...range.outputPose,state:'UNLOAD' };
    if(progress < pickupEnd){
      const fraction = progress / pickupEnd;
      const from = range.inputPose.work;
      // Out-of-reach layouts need a visible transfer leg after model acceptance.
      // At a shared port both points coincide and the part stays put until grasp.
      const work = lerp(from,range.pickup,world.easeMotion(fraction));
      return { state:'LOAD',work,position:move(range.waitInput,range.pickup,fraction,range.pickupLift),
        yaw:range.inputYaw,holding:false };
    }
    if(progress < turnStart){
      return { state:'PROCESS',position:move(range.pickup,range.center,(progress - pickupEnd) / (turnStart - pickupEnd),range.pickupLift),
        yaw:range.inputYaw,holding:true };
    }
    if(progress < turnEnd){
      return { state:'PROCESS',...turnPose(range.center,range.inputYaw,range.outputYaw,progress),holding:true };
    }
    if(progress < lowerStart){
      return { state:'PROCESS',position:lerp(range.center,range.approach,world.easeMotion((progress - turnEnd) / (lowerStart - turnEnd))),
        yaw:range.outputYaw,holding:true };
    }
    return { state:'UNLOAD',position:lerp(range.approach,range.placement,world.easeMotion((progress - lowerStart) / (1 - lowerStart))),
      yaw:range.outputYaw,holding:true };
  };

  // Release occurs at the model transfer. Retrace the empty path to the input pose.
  world.robotRecoveryPose = (range,progress,input = range) => {
    if(progress < turnStart){
      return {position:move(range.placement,range.center,progress / turnStart,range.placementLift),yaw:range.outputYaw};
    }
    if(progress < turnEnd) return turnPose(range.center,range.outputYaw,input.inputYaw,progress);
    const amount = world.easeMotion((progress - turnEnd) / (1 - turnEnd));
    return { position:lerp(range.center,input.waitInput,amount),yaw:input.inputYaw };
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
      const end = length / 2;
      if(vertical){
        motorBox([length,height,depth],[0,0,0],'motor');
        motorBox([0.025,height * 0.91,depth * 0.91],[end + 0.01,0,0],'connector');
      }else{
        const housing = (from,to,scale,color) => {
          const geometry = castHousing(T,[[from,height * scale,depth * scale],[to,height * scale,depth * scale]],0.28,detailed ? 2 : 1);
          paint(geometry,color,[x,y,z],true);
        };
        housing(-end,end,1,'motor');
        housing(-end - 0.024,-end + 0.001,0.96,'connector');
        if(detailed){
          cylinder(height * 0.52,0.012,[x + end + 0.025,y,z],'connector',true,8);
          for(const dy of [-1,1]) for(const dz of [-1,1]){
            cylinder(0.013,0.009,[x + end + 0.026,y + dy * height * 0.31,z + dz * depth * 0.31],'steel',true,6);
          }
        }
      }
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

  // J4–J6 servos point back along the forearm (-Y), above the J3 reducer.
  function wristDrives({ casting,cylinder,cable,detailed },axisZ){
    const mount = 0.124;
    const drives = [[-0.067,axisZ - 0.065,0.185],[0.067,axisZ - 0.065,0.185],[0.069,axisZ + 0.065,0.175]];
    for(const [x,z,length] of drives){
      const rear = mount - length;
      casting([[rear,0.112,0.112,x,z],[mount,0.112,0.112,x,z]],'motor',0.29);
      casting([[rear - 0.025,0.094,0.094,x,z],[rear - 0.015,0.112,0.112,x,z],
        [rear,0.112,0.112,x,z]],'connector',0.26);
      if(!detailed) continue;
      casting([[mount - 0.014,0.128,0.128,x,z],[mount + 0.003,0.128,0.128,x,z]],'graphite',0.1);
      cylinder(0.075,0.006,[x,rear - 0.026,z],'rubber',false,16);
      cylinder(0.046,0.009,[x,rear - 0.029,z],'graphite');
      const side = Math.sign(x);
      cylinder(0.031,0.026,[x + side * 0.037,rear - 0.029,z + 0.033],'steel');
      cable([[x + side * 0.037,rear - 0.041,z + 0.033],[x + side * 0.05,rear - 0.065,z + 0.026],
        [x + side * 0.087,rear - 0.04,z],[x + side * 0.09,0.073,z],[x + side * 0.056,0.14,z]],0.009,'rubber');
    }
  }

  function balancerSupport({ casting,cylinder,box,cable,detailed },height){
    const {y,z} = trunnion;
    // The outer cheek sweeps up from the turntable to the trunnion.
    casting([[0.224,0.089,0.366,-0.19,-0.055],[0.241,0.09,0.438,-0.195,-0.075],
      [0.31,0.086,0.51,-0.199,-0.119],[0.329,0.081,0.511,-0.201,-0.145],
      [0.352,0.071,0.341,-0.205,-0.261],[0.402,0.063,0.196,-0.205,-0.353],
      [y,0.062,0.12,-0.205,z]],'paint',0.18);
    cylinder(0.123,0.062,[-0.205,y,z],'paint',true,24);
    cylinder(0.106,0.079,[-0.15,y,z],'casting',true,20);
    cylinder(0.094,0.014,[-0.24,y,z],'motor',true,24);
    if(!detailed) return;
    cylinder(0.072,0.008,[-0.251,y,z],'rubber',true,20);
    for(const side of [-1,1]) cylinder(0.012,0.008,[-0.257,y,z + side * 0.024],'graphite',true,6);
    for(const [up,rear] of [[0.249,0.131],[0.294,-0.169],[0.336,-0.309]]){
      box([0.017,0.045,0.099],[-0.246,up,rear],'casting');
      box([0.005,0.039,0.093],[-0.255,up,rear],'paint');
      for(const dz of [-0.032,0.032]) cylinder(0.014,0.009,[-0.258,up,rear + dz],'motor',true,6);
    }
    // Route the shoulder loom through the front clamp to the center of J2.
    cylinder(0.112,0.047,[-0.266,height,0],'motor',true,24);
    cable([[-0.279,height,0],[-0.302,0.502,0.093],[-0.291,0.432,0.162],
      [-0.269,0.381,0.169],[-0.236,0.348,0.116],[-0.216,0.33,0.044]],0.033,'graphite');
    casting([[0.278,0.099,0.132,-0.239,0.083],[0.361,0.099,0.132,-0.239,0.083],
      [0.38,0.095,0.135,-0.239,0.105]],'paint',0.09);
    for(const z of [0.043,0.122]) cylinder(0.014,0.01,[-0.291,0.307,z],'motor',true,6);
  }

  // The barrel runs along local +Y toward the shoulder, with the back cap at -Y.
  function balancerBarrel({ cylinder,casting,sleeve,detailed }){
    const band = (from,to,diameter,color) => cylinder(diameter,to - from,[0,(from + to) / 2,0],color,false,32);
    band(-0.175,0.212,0.252,'paint');
    band(-0.184,-0.173,0.251,'casting');
    band(-0.198,-0.184,0.242,'paint');
    band(0.21,0.236,0.26,'paint');
    band(0.236,0.248,0.238,'casting');
    band(0.247,0.275,0.16,'motor');
    band(0.274,0.292,0.116,'rubber');
    cylinder(0.142,0.289,[0,0,0],'paint',true,24);
    // Drain boss projects below the rear cover.
    sleeve([0,-0.125,0.11],[0,-0.125,0.16],0.048,0.036,'paint');
    if(!detailed) return;
    band(-0.204,-0.198,0.204,'casting');
    band(-0.211,-0.204,0.185,'paint');
    band(-0.22,-0.211,0.069,'casting');
    band(-0.228,-0.22,0.044,'motor');
    band(0.205,0.211,0.254,'casting');
    band(0.278,0.284,0.12,'graphite');
    casting([[-0.038,0.126,0.032,0,-0.118],[0.13,0.126,0.032,0,-0.118],
      [0.194,0.094,0.019,0,-0.117]],'paint',0.16);
    sleeve([0,-0.125,0.158],[0,-0.125,0.171],0.034,0.034,'motor');
    for(let i = 0; i < 8; i++){
      const angle = (i + 0.5) * Math.PI / 4;
      const x = Math.cos(angle), z = Math.sin(angle);
      cylinder(0.015,0.011,[x * 0.084,-0.215,z * 0.084],'graphite',false,6);
      cylinder(0.018,0.012,[x * 0.1,0.253,z * 0.1],'motor',false,6);
    }
  }

  // At factory scale a complete arm is only a few dozen pixels tall. Keep each
  // joint independent, but omit the cables and fasteners smaller than a pixel.
  function overviewPart(T,name,span,palette){
    return buildAssembly(T,({ box,cylinder,sleeve })=>{
      switch(name){
        case 'robot-base':
          box([0.67,0.12,0.65],[0,0.06,0],'graphite');
          cylinder(0.46,0.1,[0,0.165,0],'motor',false,6);
          break;
        case 'robot-turret':
          cylinder(0.49,0.163,[0,0.29,0],'paint',false,6);
          box([0.225,span - 0.18,0.28],[0.136,(span + 0.42)/2,0],'paint');
          box([0.148,0.19,0.15],[0.17,0.48,-0.201],'motor');
          box([0.172,0.141,0.14],[0.347,span,0],'motor');
          break;
        case 'robot-balancer':
          cylinder(0.252,0.45,[0,0.024,0],'paint',false,6);
          break;
        case 'robot-balancer-piston':
          box([0.08,0.27,0.08],[0,-0.135,0],'steel');
          break;
        case 'robot-upper-arm':
          box([0.218,span,0.274],[-0.056,span / 2,0.052],'paint');
          cylinder(0.339,0.128,[-0.174,0,0],'paint',true,6);
          break;
        case 'robot-forearm': {
          const axis = -0.225 / housingScale;
          cylinder(0.293,0.437,[0,0,0],'paint',true,6);
          box([0.273,0.223,0.33],[0,0.153,axis * 0.68],'paint');
          for(const [x,z] of [[-0.067,axis - 0.065],[0.067,axis - 0.065],[0.069,axis + 0.065]]){
            box([0.112,0.185,0.112],[x,0.031,z],'motor');
            box([0.097,0.025,0.097],[x,-0.074,z],'connector');
          }
          cylinder(0.168,span - 0.46,[0,span / 2 + 0.02,axis],'paint',false,6);
          break;
        }
        case 'robot-roll-collar':
          cylinder(0.192,0.215,[0,-0.109,0],'paint',false,6);
          break;
        case 'robot-wrist-housing':
          cylinder(0.156,0.19,[0,0,0],'paint',true,6);
          box([0.11,0.123,0.11],[0,0.058,0],'paint');
          break;
        case 'robot-torch':
          sleeve([0,0,0],[0,torchTip.y / housingScale,torchTip.z / housingScale],0.078,0.022,'steel');
          break;
        case 'robot-gripper':
          box([0.285,0.096,0.108],[0,0.06,0],'graphite');
          for(const x of [-0.143,0.143]) box([0.034,0.135,0.061],[x,0.165,0],'steel');
          break;
      }
    },false,palette);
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
          shared = {
            detail:buildAssembly(T,build,true,palette), distant:buildAssembly(T,build,false,palette),
            overview:overviewPart(T,name,span,palette), count:0
          };
          parts.set(key,shared);
        }
        shared.count++;
        const mesh = new T.Mesh(shared.detail,materials.robot);
        mesh.name = name; mesh.scale.setScalar(size);
        parent.add(mesh);
        this.assemblies.push({ key,mesh,shared });
        return mesh;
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
      materials.statusBox ||= new T.BoxGeometry(0.067 * size,0.028 * size,0.021 * size);
      this.statusLamp = new T.Mesh(materials.statusBox,materials.dark);
      this.statusLamp.name = 'robot-status';
      this.root.add(this.statusLamp); this.statusLamp.position.set(0,0.088 * size,-0.243 * size);

      this.base = pivot('base-yaw', this.root);
      assembly('robot-turret', this.base, height, parts => {
        const { casting,box,cylinder,motor,bolts,detailed } = parts;
        casting([[0.209,0.455,0.455],[0.25,0.51,0.5],[0.31,0.52,0.5],[0.393,0.41,0.39,0.038,-0.014]],'paint',0.37);
        casting([[0.278,0.26,0.36,0.104,-0.008],[0.379,0.252,0.35,0.122,-0.019],
          [height - 0.09,0.217,0.313,0.145,-0.019],[height + 0.061,0.221,0.31,0.145,0],
          [height + 0.13,0.184,0.204,0.153,0]],'paint',0.35);
        // The vertical J1 motor is offset to the rear and turns with the turret.
        casting([[0.247,0.25,0.245,0.109,-0.151],[0.302,0.234,0.228,0.138,-0.164],
          [0.383,0.181,0.176,0.17,-0.201]],'paint',0.27);
        cylinder(0.174,0.03,[0.17,0.392,-0.201],'casting',false,20);
        motor([0.171,0.151,0.151],[0.17,0.48,-0.201],true);
        balancerSupport(parts,height);
        cylinder(0.348,0.046,[0.235,height,0],'paint',true,28);
        cylinder(0.279,0.025,[0.268,height,0],'casting',true,24);
        cylinder(0.211,0.018,[0.285,height,0],'motor',true,24);
        motor([0.164,0.13,0.135],[0.35,height,-0.015]);
        if(detailed){
          bolts(0.284,height,0.118);
          box([0.102,0.067,0.034],[0.065,0.279,-0.232],'motor');
        }
      });
      this.balancer = assembly('robot-balancer',this.base,0,balancerBarrel);
      this.balancer.position.set(trunnion.x * size,trunnion.y * size,trunnion.z * size);
      this.piston = assembly('robot-balancer-piston',this.base,0,({ cylinder,detailed }) => {
        cylinder(0.075,0.259,[0,-0.149,0],'steel',false,20);
        cylinder(0.111,0.064,[0,-0.056,0],'graphite',false,18);
        cylinder(0.14,0.178,[0,0,0],'motor',true,20);
        if(detailed){
          cylinder(0.106,0.018,[0,-0.092,0],'rubber',false,18);
          cylinder(0.079,0.016,[-0.092,0,0],'rubber',true,18);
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
        cable([[-0.271,0,0],[-0.307,0.042,-0.028],[-0.291,0.092,0],[-0.214,0.189,0.057],
          [-0.183,upper * 0.46,0.081],[-0.185,upper * 0.74,0.039],[-0.275,upper - 0.066,0.005],
          [-0.282,upper + 0.051,0.013],[-0.18,upper + 0.085,0.057],[-0.12,upper,0.044]],0.035,'graphite');
        if(detailed){
          bolts(-0.254,0,0.112);
          casting([[0.14,0.018,0.15,-0.166,0.047],[0.27,0.028,0.145,-0.15,0.07],
            [upper * 0.57,0.027,0.106,-0.141,0.063],[upper * 0.72,0.018,0.055,-0.149,0.034]],'casting');
          for(const [x,y,z] of [[-0.197,0.246,0.066],[-0.183,upper * 0.64,0.05]]){
            box([0.103,0.048,0.128],[x,y,z],'paint');
            cylinder(0.022,0.014,[x - 0.055,y,z - 0.047],'motor',true,6);
            cylinder(0.022,0.014,[x - 0.055,y,z + 0.047],'motor',true,6);
          }
        }
      });
      this.elbow = pivot('elbow',this.shoulder,dimensions.upper);
      // Offset the casting above J3 and aim its centerline back at the existing J5 pivot.
      const axisZ = -0.225 / size;
      const span = Math.sqrt(lower ** 2 - axisZ ** 2);
      const tilt = Math.atan2(-axisZ,span);
      const forearm = assembly('robot-forearm', this.elbow, span, parts => {
        const { casting,box,cylinder,cable,motor,bolts,sleeve,detailed } = parts;
        casting([[-0.126,0.174,0.147,0.008],[-0.08,0.235,0.231,0.01],[0.043,0.248,0.263,0.015],
          [0.119,0.251,0.276,0.023,-0.035],[0.208,0.227,0.257,0.03,-0.096],
          [0.251,0.195,0.201,0.026,axisZ]],'paint',0.32);
        // Stepped gearbox and motor mounting plate.
        casting([[0.123,0.304,0.278,0,axisZ],[0.149,0.304,0.278,0,axisZ],
          [0.195,0.275,0.27,0,axisZ],[0.223,0.3,0.3,0,axisZ],[0.259,0.3,0.3,0,axisZ]],'paint',0.24);
        wristDrives(parts,axisZ);
        cylinder(0.285,0.018,[0,0.261,axisZ],'casting',false,28);
        cylinder(0.273,0.013,[0,0.275,axisZ],'rubber',false,28);
        cylinder(0.269,0.033,[0,0.296,axisZ],'paint',false,28);
        casting([[0.308,0.232,0.232,0,axisZ],[0.344,0.188,0.188,0,axisZ],
          [0.402,0.16,0.16,0,axisZ],[span - 0.305,0.142,0.142,0,axisZ],
          [span - 0.26,0.158,0.158,0,axisZ],[span - 0.22,0.219,0.219,0,axisZ]],'paint',0.48);
        // J3 motor and reducer share the elbow's local X axis.
        cylinder(0.308,0.058,[-0.158,0,0],'paint',true,28);
        cylinder(0.264,0.025,[-0.196,0,0],'casting',true,24);
        cylinder(0.222,0.016,[-0.214,0,0],'paint',true,24);
        cylinder(0.274,0.055,[0.145,0,0],'paint',true,28);
        cylinder(0.235,0.019,[0.179,0,0],'casting',true,24);
        motor([0.143,0.147,0.147],[0.257,0,0]);
        if(detailed){
          bolts(-0.224,0,0.095,12);
          bolts(0.191,0,0.101);
          box([0.041,0.134,0.102],[0.19,0.16,0],'paint');
          box([0.012,0.082,0.055],[0.215,0.16,0],'graphite');
          cable([[0.288,-0.021,-0.072],[0.28,-0.025,-0.106],[0.233,0.071,-0.122],[0.185,0.142,-0.09]],0.012,'rubber');
          for(const y of [0.429,0.605,0.781]){
            box([0.076,0.047,0.018],[0,y,axisZ - 0.075],'casting');
            sleeve([0,y,axisZ - 0.083],[0,y,axisZ - 0.091],0.02,0.02,'graphite');
          }
        }
      });
      forearm.rotation.x = tilt;
      this.roll = pivot('forearm-roll',this.elbow,dimensions.lower);
      const collar = assembly('robot-roll-collar', this.roll, 0, ({ cylinder }) => {
        cylinder(0.229,0.039,[0,-0.206,0],'paint',false,24);
        cylinder(0.215,0.024,[0,-0.176,0],'rubber',false,24);
        cylinder(0.203,0.016,[0,-0.156,0],'steel',false,24);
        cylinder(0.191,0.03,[0,-0.136,0],'paint',false,24);
        cylinder(0.114,0.117,[0,-0.068,0],'paint',false,18);
        cylinder(0.108,0.016,[0,-0.012,0],'steel',false,18);
      });
      collar.rotation.x = tilt;
      this.wrist = pivot('wrist-pitch',this.roll);
      assembly('robot-wrist-housing', this.wrist, 0, ({ casting,cylinder }) => {
        casting([[-0.048,0.101,0.092],[-0.016,0.145,0.13],[0.027,0.144,0.132],
          [0.057,0.106,0.101],[0.084,0.101,0.098]],'paint',0.37);
        for(const x of [-0.07,0.07]){
          cylinder(0.174,0.028,[x,0,0],'paint',true,28);
          cylinder(0.148,0.012,[x * 1.24,0,0],'casting',true,24);
          cylinder(0.13,0.014,[x * 1.39,0,0],'paint',true,24);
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
      this.updateBalancer();
      this.joints = [this.base,this.shoulder,this.elbow,this.roll,this.wrist,this.flange];
    }
    updateBalancer(){
      // The rod eye follows the eccentric pin on J2. The barrel swivels about its fixed trunnion.
      const angle = this.shoulder.rotation.x;
      const y = this.shoulder.position.y - this.size * crankRadius * Math.cos(angle);
      const z = -this.size * crankRadius * Math.sin(angle);
      const mount = this.balancer.position;
      this.piston.position.set(mount.x,y,z);
      this.balancer.rotation.x = this.piston.rotation.x = Math.atan2(z - mount.z,y - mount.y);
    }
    aim(position,state,workId,yaw,joints){
      // Callers pass layout-space targets; worldToLocal reads render space.
      this.target.set(position.x,position.y,position.z);
      const target = this.root.worldToLocal(world.reflectZ(this.target));
      const radius = Math.hypot(target.x,target.z);
      const baseYaw = this.base.rotation.y;
      this.base.rotation.y += angleDelta(baseYaw,joints?.base ?? yaw ?? heading(target,baseYaw));
      const pose = joints || solveGripPose(radius,target.y - this.dimensions.shoulderY,this.dimensions,this.toolReach);
      this.shoulder.rotation.x = clamp(pose.shoulder,shoulderMin,shoulderMax);
      this.updateBalancer();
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
      for(const {key,shared} of this.assemblies){
        if(--shared.count) continue;
        shared.detail.dispose(); shared.distant.dispose(); shared.overview.dispose();
        this.parts.delete(key);
      }
    }
  }
  world.RobotAnimator = RobotAnimator;
})(window);
