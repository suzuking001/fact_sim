// Persistent spatial model for the factory layout.
(function(root){
  'use strict';
  const App = root.App, world = root.FactSim3D = root.FactSim3D || {};
  const clone = value => JSON.parse(JSON.stringify(value));
  const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) + 0 : fallback;
  const vector = (value, fallback) => Object.fromEntries(['x','y','z'].map(axis => [axis, number(value?.[axis], fallback[axis])]));
  const dimensions = {
    machine:[2.3,1,1.1], buffer:[2,0.6,1.2], source:[2,1,1.2], sink:[2,1,1.2],
    conveyor:[3,0.3,0.9], agv:[1.4,0.4,0.9], pallet:[1.2,0.2,1], robot:[1.6,1.8,1.6],
    robotCell:[3,1.8,2], welding:[2.8,1.5,2], inspection:[2,1.2,1.4], press:[2,2,1.5],
    wall:[4,2.5,0.2], fence:[3,1.5,0.1], table:[2,0.8,1], column:[0.4,3,0.4]
  };
  const routeTransport = value => value === 'conveyor' ? 'conveyor' : 'direct';
  world.isLegacyCarrier = object => ['agv','carrier','conveyor'].includes(object.equipmentType);
  world.defaultEquipmentAnimation = type => {
    if(type === 'buffer' || type === 'conveyor') return type;
    if(type === 'agv' || type === 'carrier') return 'direct';
    return ['machine','equipment','generic','robot','robotCell','welding','inspection','press'].includes(type) ? 'robot' : 'none';
  };
  function equipmentTypeForNode(node){
    const legacy = node.view3d || node.properties?.view3d || {}, role = node.properties?.role;
    if(legacy.equipmentType || legacy.kind) return legacy.equipmentType || legacy.kind;
    if(['source','sink','buffer','conveyor','agv'].includes(role)) return role;
    const name = node.title + ' ' + node.type;
    if(/carrier|shuttle|agv|transport route/i.test(name) || /^route R\d+$/i.test(node.title)) return 'agv';
    if(/conveyor/i.test(name)) return 'conveyor';
    if(/buffer/i.test(name)) return 'buffer';
    return 'machine';
  }
  class FactoryLayout3D {
    constructor(){ this.graph = null; this.data = null; this.undoStack = []; this.redoStack = []; this.transaction = null; }
    getData(graph = App.graph){
      if(!graph) return { schemaVersion:1, objects:[], routes:[], settings:{}, suppressedNodeIds:[] };
      graph.extra ||= {};
      const existing = graph.extra.factory3d;
      if(graph !== this.graph || existing !== this.data){
        this.graph = graph;
        if(existing && existing.schemaVersion !== 1) throw new Error('Unsupported factory3d schemaVersion: ' + existing.schemaVersion);
        this.data = existing || { schemaVersion:1, objects:[], routes:[], settings:{ snap:0.25, rotationSnap:15 }, suppressedNodeIds:[], nextId:1 };
        this.data.objects = (this.data.objects || []).map(object => this.normalize({ nodeId:null, ...object }));
        this.data.routes = (this.data.routes || []).map(route => ({ ...route, transport:routeTransport(route.transport) }));
        this.data.settings ||= {}; this.data.suppressedNodeIds ||= [];
        this.data.nextId ||= 1;
        graph.extra.factory3d = this.data;
        this.undoStack = []; this.redoStack = []; this.transaction = null;
      }
      return this.data;
    }
    normalize(spec){
      const type = spec.equipmentType || spec.kind || 'machine', defaults = dimensions[type] || dimensions.machine;
      const scale = typeof spec.scale === 'number' ? { x:spec.scale, y:spec.scale, z:spec.scale } : spec.scale;
      const rotation = typeof spec.rotation === 'number' ? { x:0, y:spec.rotation, z:0 } : spec.rotation;
      const result = { ...clone(spec), equipmentType:type,
        position:vector(spec.position, { x:0, y:0, z:0 }), rotation:vector(rotation, { x:0, y:0, z:0 }),
        scale:vector(scale, { x:1, y:1, z:1 }), dimensions:vector(spec.dimensions, { x:defaults[0], y:defaults[1], z:defaults[2] }),
        model:String(spec.model || ''), animation:clone(spec.animation || {}), ports:clone(spec.ports || {}) };
      for(const axis of ['x','y','z']){
        result.scale[axis] = Math.max(0.05, Math.min(100, result.scale[axis]));
        result.dimensions[axis] = Math.max(0.05, Math.min(1000, result.dimensions[axis]));
      }
      if(spec.transferHeight != null) result.transferHeight = number(spec.transferHeight,result.dimensions.y + 0.22);
      result.ports.input ||= { x:0, y:result.dimensions.y + 0.22, z:0 };
      result.ports.output ||= { x:0, y:result.ports.input.y ?? result.dimensions.y + 0.22, z:0 };
      result.animation.type ||= world.defaultEquipmentAnimation(type);
      if(result.animation.type === 'agv' || result.animation.type === 'none' && world.isLegacyCarrier(result)){
        result.animation.type = 'direct';
      }
      const animationColor = world.normalizeModelColor(result.animation.color);
      if(animationColor) result.animation.color = animationColor;
      else delete result.animation.color;
      return result;
    }
    ensure(graph = App.graph){
      const data = this.getData(graph);
      const bound = new Set(data.objects.map(object => String(object.nodeId)));
      const suppressed = new Set(data.suppressedNodeIds);
      for(const node of graph?._nodes || []){
        const id = String(node.id);
        if(bound.has(id) || suppressed.has(id)) continue;
        const legacy = node.view3d || node.properties?.view3d || {}, type = equipmentTypeForNode(node);
        const base = world.graphToWorldPosition([node.pos[0] + node.size[0] / 2, node.pos[1] + node.size[1] / 2]);
        const size = world.graphToWorldPosition(node.size);
        data.objects.push(this.normalize({ ...legacy, id:'node:' + node.id, nodeId:node.id, name:String(node.title || node.id), equipmentType:type,
          position:legacy.position || base, dimensions:legacy.dimensions || { x:Math.max(0.5,size.x), y:Number(legacy.height) || dimensions[type]?.[1] || 1, z:Math.max(0.5,size.z) } }));
        bound.add(id);
      }
      const routed = new Set(data.routes.map(route => String(route.connectionId)));
      for(const link of Object.values(graph?.links || {}).filter(Boolean)){
        const id = String(link.id);
        if(routed.has(id)) continue;
        data.routes.push({ connectionId:link.id, points:[], transport:'direct' });
        routed.add(id);
      }
      return data;
    }
    object(id){ return this.getData().objects.find(object => object.id === id); }
    objectForNode(nodeId){ return this.getData().objects.find(object => object.nodeId !== null && String(object.nodeId) === String(nodeId)); }
    canEdit(){ return !root.isSimRunning?.(); }
    begin(){
      if(!this.canEdit()) return false;
      this.getData(); if(!this.transaction) this.transaction = clone(this.data); return true;
    }
    commit(){
      if(!this.transaction) return false;
      const before = this.transaction; this.transaction = null;
      if(JSON.stringify(before) === JSON.stringify(this.data)) return false;
      this.undoStack.push(before); if(this.undoStack.length > 50) this.undoStack.shift();
      this.redoStack = []; this.changed(); return true;
    }
    cancel(){ if(this.transaction){ const data = this.transaction; this.transaction = null; this.replace(data); } }
    change(mutator){
      if(!this.begin()) return false;
      try{ mutator(this.data); return this.commit(); }catch(error){ this.cancel(); throw error; }
    }
    changed(){ root.dispatchEvent(new CustomEvent('factsim:factory3d-changed')); }
    replace(data){ this.graph.extra.factory3d = this.data = clone(data); this.changed(); }
    undo(){
      this.getData(); if(!this.canEdit() || !this.undoStack.length) return false;
      this.redoStack.push(clone(this.data)); this.replace(this.undoStack.pop()); return true;
    }
    redo(){
      this.getData(); if(!this.canEdit() || !this.redoStack.length) return false;
      this.undoStack.push(clone(this.data)); this.replace(this.redoStack.pop()); return true;
    }
    update(id, patch, preview = false){
      if(!this.canEdit()) return false;
      const mutate = () => {
        const object = this.object(id); if(!object) return;
        const next = { ...object, ...clone(patch) };
        if(patch.equipmentType && patch.equipmentType !== object.equipmentType && !patch.animation && object.animation.type === world.defaultEquipmentAnimation(object.equipmentType)){
          next.animation = { ...object.animation, type:world.defaultEquipmentAnimation(patch.equipmentType) };
        }
        Object.assign(object, this.normalize(next));
      };
      if(preview){ if(!this.transaction) return false; mutate(); this.changed(); return true; }
      return this.change(mutate);
    }
    setRoute(connectionId, points, preview = false){
      if(!this.canEdit()) return false;
      const mutate = data => {
        if(!App.graph?.links?.[connectionId]) throw new Error('Connection does not exist.');
        const normalized = points.map(point => vector(Array.isArray(point) ? { x:point[0], y:point[1], z:point[2] } : point, { x:0, y:0, z:0 }));
        const route = data.routes.find(route => String(route.connectionId) === String(connectionId));
        if(route) route.points = normalized;
        else data.routes.push({ connectionId, points:normalized, transport:'direct' });
      };
      if(preview){ if(!this.transaction) return false; mutate(this.data); this.changed(); return true; }
      return this.change(mutate);
    }
    setTransport(connectionId, transport){
      const mode = routeTransport(transport);
      return this.change(data => {
        if(!App.graph?.links?.[connectionId]) throw new Error('Connection does not exist.');
        const route = data.routes.find(route => String(route.connectionId) === String(connectionId));
        if(route) route.transport = mode;
        else data.routes.push({ connectionId, points:[], transport:mode });
      });
    }
    snap(position){
      const step = number(this.getData().settings.snap);
      return Object.fromEntries(['x','y','z'].map(axis => [axis, (step > 0 ? Math.round(position[axis] / step) * step : position[axis]) + 0]));
    }
  }
  world.FactoryLayout3D = FactoryLayout3D;
  App.factoryLayout3D = new FactoryLayout3D();
})(window);
