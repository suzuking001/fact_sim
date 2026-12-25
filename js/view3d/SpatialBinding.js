// Binds logical IDs/progress to stored spatial transforms, ports and routes.
(function(root){
  'use strict';
  const world = root.FactSim3D;
  const vector = value => ({ x:Number(value?.x) || 0, y:Number(value?.y) || 0, z:Number(value?.z) || 0 });
  world.transformLocalPoint = (point, object) => {
    // The stored Euler convention applies local scale, then roll (Z), pitch (X), yaw (Y).
    let { x,y,z } = vector(point);
    x *= object.scale.x; y *= object.scale.y; z *= object.scale.z;
    const angle = Object.fromEntries(['x','y','z'].map(axis => [axis, object.rotation[axis] * Math.PI / 180]));
    let a = x * Math.cos(angle.z) - y * Math.sin(angle.z), b = x * Math.sin(angle.z) + y * Math.cos(angle.z); x = a; y = b;
    a = y * Math.cos(angle.x) - z * Math.sin(angle.x); b = y * Math.sin(angle.x) + z * Math.cos(angle.x); y = a; z = b;
    a = x * Math.cos(angle.y) + z * Math.sin(angle.y); b = -x * Math.sin(angle.y) + z * Math.cos(angle.y); x = a; z = b;
    return { x:x + object.position.x, y:y + object.position.y, z:z + object.position.z };
  };
  // Old projects may have a different offset for every port. All routes now
  // share the equipment origin in plan view and a single transfer height.
  world.transferHeight = object => object.transferHeight ?? object.ports?.output?.y ?? object.ports?.input?.y ?? object.dimensions.y + 0.22;
  world.isWeldingCell = object => object?.animation?.type === 'welding';
  world.isBuffer = object => object?.animation?.type === 'buffer';
  world.bufferSurface = object => object.transferHeight == null ? 0.035 / object.scale.y :
    Math.max(0.035 / object.scale.y,object.transferHeight - 0.12 / object.scale.y);
  world.weldingWorkHeight = object => Math.max(0.68,world.transferHeight(object));
  world.weldingIntakeEnd = 0.18;
  world.portPosition = object => {
    if(world.isWeldingCell(object)) return world.transformLocalPoint({y:world.weldingWorkHeight(object)},object);
    if(world.isBuffer(object)) return world.transformLocalPoint({y:world.bufferSurface(object) + 0.12 / object.scale.y},object);
    return { x:object.position.x,z:object.position.z,y:object.position.y + world.transferHeight(object) * object.scale.y };
  };
  const carrierAnimations = new Set(['direct','conveyor']);
  world.isCarrier = object => carrierAnimations.has(object.animation.type);
  world.isMobileWork = work => work.animation3d === 'agv' || work.animation3d === 'worker';
  world.routeFloorHeight = (route,progress) => {
    const from = route.floorFrom ?? 0, to = route.floorTo ?? 0;
    return from + (to - from) * progress;
  };
  world.animationChoice = object => {
    if(carrierAnimations.has(object.animation.type)) return object.animation.type;
    if(world.isBuffer(object)) return 'buffer';
    if(world.isWeldingCell(object)) return 'welding';
    return object.animation.type === 'robot' ? 'robot' : 'none';
  };
  world.easeMotion = progress => {
    const p = Math.max(0, Math.min(1, Number(progress) || 0));
    return p * p * (3 - 2 * p);
  };
  world.pointOnRoute = (points, progress) => {
    if(!points?.length) return null;
    if(progress <= 0) return { ...points[0] };
    if(progress >= 1) return { ...points.at(-1) };
    const lengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y, point.z - points[index].z));
    let remaining = lengths.reduce((sum, length) => sum + length, 0) * Math.max(0, Math.min(1, Number(progress) || 0));
    for(let index = 0; index < lengths.length; index++){
      const length = lengths[index];
      if(remaining <= length && length > 0){
        const a = points[index], b = points[index + 1], amount = remaining / length;
        return { x:a.x + (b.x - a.x) * amount, y:a.y + (b.y - a.y) * amount, z:a.z + (b.z - a.z) * amount };
      }
      remaining -= length;
    }
    return { ...points.at(-1) };
  };
  world.routeHeading = (points,progress,fallback = 0) => {
    if(!points?.length) return fallback;
    const a = world.pointOnRoute(points,Math.max(0,progress - 0.025));
    const b = world.pointOnRoute(points,Math.min(1,progress + 0.025));
    const dx = b.x - a.x, dz = b.z - a.z;
    return Math.hypot(dx,dz) > 0.00001 ? Math.atan2(dx,dz) : fallback;
  };
  function routePose(route,progress,mobile){
    const work = world.pointOnRoute(route.points,progress);
    if(mobile) work.y = world.routeFloorHeight(route,progress);
    return {work,yaw:world.routeHeading(route.points,progress)};
  }

  function weldingYaw(object,previous,next){
    const origin = object.position;
    const from = previous || origin, to = next || origin;
    let dx = to.x - from.x, dz = to.z - from.z;
    if(Math.hypot(dx,dz) < 1e-5){
      dx = to.x - origin.x; dz = to.z - origin.z;
      if(Math.hypot(dx,dz) < 1e-5) return 0;
    }
    const xAxis = world.transformLocalPoint({x:1},object), zAxis = world.transformLocalPoint({z:1},object);
    const xx = xAxis.x - origin.x, xz = xAxis.z - origin.z;
    const zx = zAxis.x - origin.x, zz = zAxis.z - origin.z;
    const determinant = xx * zz - xz * zx;
    if(Math.abs(determinant) < 1e-8) return 0;
    // Local X follows the world-space normal to the transfer line, even under equipment scale.
    const sideX = (zz * dz + zx * dx) / determinant;
    const sideZ = (-xz * dz - xx * dx) / determinant;
    return Math.atan2(-sideZ,sideX);
  }
  function arrangeBuffer(object,works){
    object.queueCount = works.length;
    object.queueHasMobile = works.some(world.isMobileWork);
    const gap = object.queueHasMobile ? 0.95 : 0.34;
    const columns = Math.max(1,Math.min(6,Math.floor(object.dimensions.x * object.scale.x / gap)));
    const rows = Math.max(1,Math.min(4,Math.floor(object.dimensions.z * object.scale.z / gap)));
    for(const [index,work] of works.entries()){
      const x = ((index % columns) - (columns - 1) / 2) * gap / object.scale.x;
      const z = (Math.floor(index / columns) - (rows - 1) / 2) * gap / object.scale.z;
      work.queueSlot = index;
      work.queueHidden = index >= columns * rows;
      if(!work.queueHidden){
        const y = world.bufferSurface(object) + (world.isMobileWork(work) ? 0 : 0.12 / object.scale.y);
        work.position = world.transformLocalPoint({x,y,z},object);
      }
    }
  }
  class SpatialBinding {
    constructor(store){
      this.store = store;
      this.reachCache = new Map();
    }
    bind(logical){
      const layout = this.store.ensure();
      const byNode = new Map(logical.nodes.map(node => [String(node.id), node]));
      const objects = layout.objects.filter(object => object.nodeId == null || byNode.has(String(object.nodeId))).map(object => ({ ...JSON.parse(JSON.stringify(object)),
        state:byNode.get(String(object.nodeId))?.state || 'UNBOUND', color:byNode.get(String(object.nodeId))?.color || '#b8bec8',
        name:byNode.get(String(object.nodeId))?.name || object.name || object.id, kind:object.equipmentType }));
      const bindings = new Map(objects.filter(object => object.nodeId !== null).map(object => [String(object.nodeId), object]));
      const routeByConnection = new Map();
      for(const route of layout.routes){
        const id = String(route.connectionId);
        if(!routeByConnection.has(id)) routeByConnection.set(id, route);
      }
      // Use the same physical reference for the sender, the receiving tool and
      // the beginning of the next transport leg. Keep mobile floor routes separate.
      for(const object of bindings.values()){
        const port = world.portPosition(object);
        object.inputPose = object.outputPose = { work:port,yaw:object.rotation.y * Math.PI / 180 };
      }
      // The arm envelope depends on geometry only. Keep at most one solution
      // per link and endpoint across snapshots; never retain graph or Work objects.
      const oldReach = this.reachCache;
      this.reachCache = new Map();
      const reach = (key,arm,previous,next) => {
        const signature = JSON.stringify([arm.position,arm.rotation,arm.scale,world.portPosition(arm),previous,next]);
        const prior = oldReach.get(key);
        const hit = prior?.signature === signature ? prior : {signature,range:world.robotToolRange(arm,previous,next)};
        this.reachCache.set(key,hit);
        return hit.range;
      };
      const connections = logical.connections.flatMap(link => {
        const from = bindings.get(String(link.from)), to = bindings.get(String(link.to));
        if(!from || !to) return [];
        const route = routeByConnection.get(String(link.id));
        const physical = !link.kind || link.kind === 'entity';
        const conveyor = to.animation.type === 'conveyor' || !world.isCarrier(to) && route?.transport === 'conveyor';
        const start = world.portPosition(from), end = world.portPosition(to);
        const sender = physical && from.animation.type === 'robot';
        const receiver = physical && to.animation.type === 'robot';
        let transfer;
        if(sender && receiver){
          const midpoint = world.pointOnRoute([start,end],0.5);
          const placed = reach('mid:'+link.id,from,null,midpoint).placement;
          const picked = reach('pick:'+link.id,to,placed,null).pickup;
          transfer = reach('place:'+link.id,from,null,picked).placement;
        }else if(sender){
          transfer = reach('place:'+link.id,from,null,end).placement;
        }else if(receiver){
          transfer = reach('pick:'+link.id,to,start,null).pickup;
        }
        return [{ ...link, transport:physical && conveyor ? 'conveyor' : 'direct',
          floorFrom:from.position.y, floorTo:to.position.y,transfer,
          points:[sender && world.isCarrier(to) ? transfer : start, ...(route?.points || []), end] }];
      });
      const routes = new Map(connections.map(link => [String(link.id), link]));
      const inbound = new Map(), outbound = new Map(), outputBySlot = new Map();
      for(const route of connections){
        if(route.kind && route.kind !== 'entity') continue;
        const to = String(route.to), from = String(route.from), slot = from + ':' + route.fromSlot;
        if(!inbound.has(to)) inbound.set(to,route);
        if(!outbound.has(from)) outbound.set(from,route);
        if(!outputBySlot.has(slot)) outputBySlot.set(slot,route);
      }
      // Keep a passive support stationary even when the arm needs an off-centre port.
      for(const object of bindings.values()){
        if(object.animation.type === 'robot' || world.isCarrier(object) || world.isWeldingCell(object) || world.isBuffer(object)) continue;
        const point = inbound.get(String(object.nodeId))?.transfer;
        if(point) object.inputPose = object.outputPose = {...object.inputPose,work:point};
      }
      // End the transport leg at the actual pickup site. A blocked load must
      // stay on the same port when the downstream arm is admitted.
      for(const object of bindings.values()){
        if(!world.isCarrier(object)) continue;
        const key = String(object.nodeId), route = inbound.get(key);
        if(!route) continue;
        const end = outbound.get(key)?.transfer;
        if(end) route.points[route.points.length - 1] = end;
        object.inputPose = routePose(route,0,false);
        object.outputPose = routePose(route,1,false);
      }
      const robotRanges = new Map();
      const robotRange = (object,input,output) => {
        const key = String(object.nodeId);
        if(String(input?.to) !== key) input = inbound.get(key);
        if(String(output?.from) !== key) output = outbound.get(key);
        const rangeKey = JSON.stringify([object.id,input?.id,output?.id]);
        if(!robotRanges.has(rangeKey)){
          const pickup = input?.transfer ?? input?.points[0];
          const placement = output?.transfer ?? output?.points.at(-1);
          const range = reach(rangeKey,object,pickup,placement);
          // A station or an upstream arm may be outside the receiving arm's envelope.
          // Preserve the actual offered point until the entity enters this process.
          const previous = bindings.get(String(input?.from));
          const offered = previous?.animation.type === 'robot' ? input.transfer : previous?.outputPose.work;
          robotRanges.set(rangeKey,offered ? {...range,inputPose:{...range.inputPose,work:offered}} : range);
        }
        return robotRanges.get(rangeKey);
      };
      for(const object of objects){
        if(object.animation.type === 'robot'){
          object.robotRange = robotRange(object);
          object.inputPose = object.robotRange.inputPose;
          object.outputPose = object.robotRange.outputPose;
        }
        if(world.isWeldingCell(object)){
          const key = String(object.nodeId);
          const previous = bindings.get(String(inbound.get(key)?.from));
          const next = bindings.get(String(outbound.get(key)?.to));
          object.weldingYaw = weldingYaw(object,previous?.position,next?.position);
        }
      }
      const recoveries = (logical.recoveries || []).flatMap(recovery => {
        if(world.isMobileWork(recovery)) return [];
        const key = String(recovery.nodeId), object = bindings.get(key);
        if(!object) return [];
        const connection = recovery.connectionId == null ? inbound.get(key) : routes.get(String(recovery.connectionId));
        const result = { ...recovery, connectionId:connection?.id ?? null };
        if(object.animation.type === 'robot'){
          result.robotRange = robotRange(object,connection,routes.get(String(recovery.outgoingConnectionId)));
        }
        return [result];
      });
      const queues = new Map();
      const works = logical.works.flatMap(work => {
        if(work.signal) return [];
        const key = String(work.nodeId), object = bindings.get(key), route = routes.get(String(work.connectionId));
        if(!object) return [];
        const mobile = world.isMobileWork(work);
        const buffer = world.isBuffer(object);
        const processing = !mobile && work.processing && !world.isCarrier(object) && work.operation !== 'recovery';
        const welding = !mobile && world.isWeldingCell(object);
        const robot = !mobile && object.animation.type === 'robot';
        const intake = route || routes.get(String(work.incomingLink)) || inbound.get(key);
        const source = intake && bindings.get(String(intake.from));
        const weldingSource = !mobile && world.isWeldingCell(source)
          ? {nodeId:source.nodeId,position:world.portPosition(source)} : null;
        const robotWaiting = robot && work.waitingOutput;
        const output = outputBySlot.get(key + ':' + work.slot) || outbound.get(key);
        const robotRangeForWork = robot ? robotRange(object,intake,output) : null;
        const fixed = !mobile && !robot && !world.isCarrier(object);
        const stationary = fixed || (robot && (processing || robotWaiting)) || work.stationary || !route || work.operation === 'recovery';
        const progress = work.processing ? world.easeMotion(work.operationProgress ?? work.progress) : work.progress;
        const transport = (mobile || world.isCarrier(object)) && intake;
        const inputPose = transport ? routePose(intake,0,mobile) : robotRangeForWork?.inputPose ?? object.inputPose;
        const outputPose = transport ? routePose(intake,1,mobile) : robotRangeForWork?.outputPose ?? object.outputPose;
        let position;
        if(robotRangeForWork && processing){
          const pose = world.robotProcessPose(robotRangeForWork,work.operationProgress ?? work.progress);
          position = pose.holding ? pose.position : pose.work;
        }else if(robotWaiting) position = robotRangeForWork.outputPose.work;
        else if(robot && work.operation === 'recovery') position = robotRangeForWork.placement;
        else if(stationary){
          if(mobile) position = intake ? outputPose.work : object.position;
          else if(robot) position = inputPose.work;
          else if(work.waitingOutput) position = outputPose.work;
          else position = inputPose.work;
        }else {
          position = world.pointOnRoute(route.points,progress);
          if(mobile) position.y = world.routeFloorHeight(route,progress);
        }
        const delivered = source?.animation.type === 'robot' && intake?.transfer;
        const jig = welding ? {intake:processing ? intake : null,position} : null;
        // Only bridge a real gap. A reachable fixed station stays still for its entire cycle.
        if(delivered && welding && processing){
          const port = object.inputPose.work;
          if(Math.hypot(port.x - delivered.x,port.y - delivered.y,port.z - delivered.z) > 1e-5){
            const points = [delivered,...intake.points.slice(1,-1),port];
            const amount = world.easeMotion((work.operationProgress ?? work.progress) / world.weldingIntakeEnd);
            position = world.pointOnRoute(points,amount);
            jig.intake = {...intake,points};
          }else jig.delivered = true;
        }
        const bound = { ...work, processing, stationary, progress, position, inputPose,outputPose,
          operationProgress:work.operationProgress ?? work.progress,
          robotRange:robotRangeForWork,jig,weldingSource,
          connectionId:stationary ? null : route.id, routeSignature:stationary ? 'held:' + object.id : JSON.stringify(route.points) };
        if(buffer){
          if(!queues.has(object)) queues.set(object,[]);
          queues.get(object).push(bound);
        }
        return [bound];
      });
      for(const [object,queue] of queues) arrangeBuffer(object,queue);
      return { ...logical, schemaVersion:2, nodes:objects, logicalNodes:logical.nodes, connections, works, recoveries };
    }
  }
  world.SpatialBinding = SpatialBinding;
  root.App.spatialBinding = new SpatialBinding(root.App.factoryLayout3D);
})(window);
