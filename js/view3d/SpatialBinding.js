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
    constructor(store){ this.store = store; }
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
      const connections = logical.connections.flatMap(link => {
        const from = bindings.get(String(link.from)), to = bindings.get(String(link.to)); if(!from || !to) return [];
        const route = routeByConnection.get(String(link.id));
        const type = to.animation.type;
        const conveyor = type === 'conveyor' || !carrierAnimations.has(type) && route?.transport === 'conveyor';
        const transport = conveyor && (!link.kind || link.kind === 'entity') ? 'conveyor' : 'direct';
        return [{ ...link, transport, floorFrom:from.position.y, floorTo:to.position.y,
          points:[world.portPosition(from), ...(route?.points || []), world.portPosition(to)] }];
      });
      const routes = new Map(connections.map(link => [String(link.id), link]));
      const inbound = new Map(), outbound = new Map(), outputBySlot = new Map();
      for(const route of connections){
        const to = String(route.to), from = String(route.from), slot = from + ':' + route.fromSlot;
        if(!inbound.has(to)) inbound.set(to,route);
        if(!outbound.has(from)) outbound.set(from,route);
        if(!outputBySlot.has(slot)) outputBySlot.set(slot,route);
      }
      const robotRanges = new Map();
      const robotRange = (object,input,output) => {
        const key = String(object.nodeId);
        if(String(input?.to) !== key) input = inbound.get(key);
        if(String(output?.from) !== key) output = outbound.get(key);
        const rangeKey = JSON.stringify([object.id,input?.id,output?.id]);
        if(!robotRanges.has(rangeKey)){
          robotRanges.set(rangeKey,world.robotToolRange(object,input?.points[0],output?.points.at(-1)));
        }
        return robotRanges.get(rangeKey);
      };
      for(const object of objects){
        if(object.animation.type === 'robot') object.robotRange = robotRange(object);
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
        const intake = route || routes.get(String(work.incomingLink));
        const source = intake && bindings.get(String(intake.from));
        const weldingSource = !mobile && world.isWeldingCell(source)
          ? {nodeId:source.nodeId,position:world.portPosition(source)} : null;
        const robotWaiting = robot && work.waitingOutput;
        const robotRangeForWork = robot && (processing || robotWaiting || work.operation === 'recovery')
          ? robotRange(object,route || routes.get(String(work.incomingLink)),outputBySlot.get(key + ':' + work.slot)) : null;
        const stationary = buffer || welding || work.stationary || !route || work.operation === 'recovery';
        const progress = work.processing ? world.easeMotion(work.operationProgress ?? work.progress) : work.progress;
        let position;
        if(robotRangeForWork && processing){
          const pose = world.robotProcessPose(robotRangeForWork,work.operationProgress);
          position = pose.holding ? pose.position : robotRangeForWork.pickup;
        }else if(robotWaiting) position = robotRangeForWork.waitOutput;
        else if(robotRangeForWork) position = robotRangeForWork.placement;
        else if(stationary) position = mobile ? object.position : world.portPosition(object);
        else {
          position = world.pointOnRoute(route.points,progress);
          if(mobile) position.y = world.routeFloorHeight(route,progress);
        }
        const jig = welding ? { intake:processing ? intake : null,position,
          upstreamRange:processing && source?.animation.type === 'robot' ? robotRange(source,null,intake) : null } : null;
        const bound = { ...work, processing, stationary, progress, position, robotRange:robotRangeForWork,jig,weldingSource,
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
