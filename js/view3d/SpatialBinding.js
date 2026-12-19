// Binds logical IDs/progress to stored spatial transforms, ports and routes.
(function(root){
  'use strict';
  const world = root.FactSim3D;
  const vector = value => ({ x:Number(value?.x) || 0, y:Number(value?.y) || 0, z:Number(value?.z) || 0 });
  world.transformLocalPoint = (point, object) => {
    // Babylon's Euler convention: local scale, then roll (Z), pitch (X), yaw (Y).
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
  world.portPosition = object => ({
    x:object.position.x, z:object.position.z, y:object.position.y + world.transferHeight(object) * object.scale.y
  });
  world.isLegacyCarrier = object => ['agv','carrier','conveyor'].includes(object.equipmentType);
  world.isCarrier = object => ['agv','direct'].includes(object.animation.type) ||
    (object.animation.type === 'none' && world.isLegacyCarrier(object));
  world.animationChoice = (object, inbound) => {
    if(world.isCarrier(object)) return inbound?.transport || (object.animation.type === 'direct' ? 'direct' : 'agv');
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
        const transport = ['agv','direct'].includes(to.animation.type) ? to.animation.type : route?.transport || 'agv';
        if(world.isCarrier(to) && transport === 'agv') from.vehiclePickup = true;
        return [{ ...link, transport, floorFrom:from.position.y, floorTo:to.position.y,
          points:[world.portPosition(from), ...(route?.points || []), world.portPosition(to)] }];
      });
      const routes = new Map(connections.map(link => [String(link.id), link]));
      const inbound = new Map();
      for(const route of connections){
        const key = String(route.to);
        if(!inbound.has(key)) inbound.set(key, route);
      }
      const recoveries = (logical.recoveries || []).flatMap(recovery => {
        const key = String(recovery.nodeId);
        if(!bindings.has(key)) return [];
        const connection = recovery.connectionId == null ? inbound.get(key) : routes.get(String(recovery.connectionId));
        return [{ ...recovery, connectionId:connection?.id ?? null }];
      });
      const works = logical.works.flatMap(work => {
        if(work.signal) return [];
        const object = bindings.get(String(work.nodeId)), route = routes.get(String(work.connectionId));
        if(!object) return [];
        const carrier = world.isCarrier(object);
        const processing = work.processing && !carrier && work.operation !== 'recovery';
        const robot = processing && object.animation.type === 'robot';
        const stationary = work.stationary || !route || work.operation === 'recovery';
        const progress = work.processing ? world.easeMotion(work.operationProgress ?? work.progress) : work.progress;
        let position;
        if(robot) position = world.robotWorkTarget(object,work,route?.points).position;
        else if(stationary) position = world.portPosition(object);
        else position = world.pointOnRoute(route.points,progress);
        return [{ ...work, processing, stationary, progress, position, connectionId:stationary ? null : route.id,
          routeSignature:stationary ? 'held:' + object.id : JSON.stringify(route.points) }];
      });
      return { ...logical, schemaVersion:2, nodes:objects, logicalNodes:logical.nodes, connections, works, recoveries };
    }
  }
  world.SpatialBinding = SpatialBinding;
  root.App.spatialBinding = new SpatialBinding(root.App.factoryLayout3D);
})(window);
