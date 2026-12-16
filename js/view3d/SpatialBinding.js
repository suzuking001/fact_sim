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
  world.portPosition = (object, direction, portId, slot = 0) => {
    const port = object.ports[portId] || object.ports[direction]?.[portId] || object.ports[direction]?.[slot] || object.ports[direction];
    return world.transformLocalPoint(port, object);
  };
  world.pointOnRoute = (points, progress) => {
    if(!points?.length) return null;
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
      const objects = layout.objects.map(object => ({ ...JSON.parse(JSON.stringify(object)),
        state:byNode.get(String(object.nodeId))?.state || 'UNBOUND', color:byNode.get(String(object.nodeId))?.color || '#b8bec8',
        name:object.name || byNode.get(String(object.nodeId))?.name || object.id, kind:object.equipmentType }));
      const bindings = new Map(objects.filter(object => object.nodeId !== null).map(object => [String(object.nodeId), object]));
      const connections = logical.connections.flatMap(link => {
        const from = bindings.get(String(link.from)), to = bindings.get(String(link.to)); if(!from || !to) return [];
        const route = layout.routes.find(route => String(route.connectionId) === String(link.id));
        return [{ ...link, transport:route?.transport || 'agv', floorFrom:from.position.y, floorTo:to.position.y,
          points:[world.portPosition(from, 'output', link.fromPortId, link.fromSlot),
          ...(route?.points || []), world.portPosition(to, 'input', link.toPortId, link.toSlot)] }];
      });
      const routes = new Map(connections.map(link => [String(link.id), link]));
      const works = logical.works.flatMap(work => {
        if(work.signal) return [];
        const object = bindings.get(String(work.nodeId)), route = routes.get(String(work.connectionId));
        // Timed work at a carrier/conveyor describes a transport mission;
        // an explicit robot animation keeps the operation at the equipment.
        const transport = ['agv','carrier','conveyor'].includes(object?.equipmentType) && object.animation.type !== 'robot';
        const processing = work.processing && !transport;
        const stationary = work.stationary || processing;
        const robotWork = processing && object?.animation.type === 'robot';
        const position = robotWork ? world.robotWorkTarget(object, work).position :
          stationary ? object && world.portPosition(object, 'output', work.portId, work.slot) : world.pointOnRoute(route?.points, work.progress);
        return position ? [{ ...work, processing, stationary, connectionId:stationary ? null : work.connectionId,
          position, routeSignature:stationary ? 'held:' + object.id : JSON.stringify(route.points) }] : [];
      });
      return { ...logical, schemaVersion:2, nodes:objects, logicalNodes:logical.nodes, connections, works };
    }
  }
  world.SpatialBinding = SpatialBinding;
  root.App.spatialBinding = new SpatialBinding(root.App.factoryLayout3D);
})(window);
