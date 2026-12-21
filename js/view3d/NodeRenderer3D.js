(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  const radians = Math.PI / 180;
  const carrierStop = node => view3d.isCarrier(node) &&
    !node.model && (node.equipmentType !== 'conveyor' || node.animation.type === 'conveyor');
  view3d.equipmentHeight = node => {
    const arm = node.animation.type === 'robot' || view3d.isWeldingCell(node) ? view3d.robotArmDimensions() : null;
    return Math.max(view3d.isBuffer(node) ? view3d.bufferSurface(node) : node.dimensions.y,arm ? arm.shoulderY + arm.reach : 0,
      carrierStop(node) ? Math.max(1,view3d.transferHeight(node) + 0.25) : 0);
  };
  view3d.equipmentBounds = (node,equipmentHeight) => {
    const bounds = { minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity,minY:0,maxY:1 };
    const welding = view3d.isWeldingCell(node);
    const halfWidth = Math.max(node.dimensions.x / 2,welding ? 2.5 : 0);
    const halfDepth = Math.max(node.dimensions.z / 2,welding ? 1.4 : 0);
    const angle = welding ? node.weldingYaw ?? 0 : 0;
    const c = Math.cos(angle), s = Math.sin(angle);
    for(const x of [-halfWidth,halfWidth]){
      for(const y of [0,equipmentHeight + 1.2]) for(const z of [-halfDepth,halfDepth]){
        const point = view3d.transformLocalPoint({x:c * x + s * z,y,z:-s * x + c * z},node);
        bounds.minX = Math.min(bounds.minX,point.x); bounds.maxX = Math.max(bounds.maxX,point.x);
        bounds.minY = Math.min(bounds.minY,point.y); bounds.maxY = Math.max(bounds.maxY,point.y);
        bounds.minZ = Math.min(bounds.minZ,point.z); bounds.maxZ = Math.max(bounds.maxZ,point.z);
      }
    }
    return bounds;
  };

  class NodeRenderer3D {
    constructor(scene,labels,models,onModelChange){
      const T = view3d.THREE;
      this.scene = scene; this.labels = labels; this.models = models; this.onModelChange = onModelChange;
      this.entries = new Map(); this.materials = new Map(); this.envelopes = new Map();
      this.geometry = new T.BoxGeometry(1,1,1);
      this.selectionGeometry = new T.EdgesGeometry(this.geometry);
      this.selectionMaterial = new T.LineBasicMaterial({ color:'#202124' });
    }
    material(color,envelope){
      const bank = envelope ? this.envelopes : this.materials;
      if(!bank.has(color)){
        const options = envelope ? { color,transparent:true,opacity:0.22,depthWrite:false } : { color };
        bank.set(color,new view3d.THREE.MeshLambertMaterial(options));
      }
      return bank.get(color);
    }
    create(node){
      const T = view3d.THREE;
      const parent = new T.Group(), mesh = new T.Mesh(this.geometry);
      parent.name = 'node:' + node.id; mesh.name = 'equipment:' + node.id;
      parent.userData = { objectId:node.id,nodeId:node.nodeId };
      mesh.userData.pickWhenHidden = true;
      const outline = new T.LineSegments(this.selectionGeometry,this.selectionMaterial);
      outline.scale.setScalar(1.012); outline.visible = false;
      mesh.add(outline); parent.add(mesh); this.scene.add(parent);
      const entry = { parent,mesh,outline,model:null,modelError:null };
      this.entries.set(node.id,entry);
      return entry;
    }
    releaseModel(model){
      if(!model) return;
      model.removeFromParent();
      const skeletons = new Set();
      model.traverse(object => { if(object.skeleton) skeletons.add(object.skeleton); });
      for(const skeleton of skeletons) skeleton.dispose();
    }
    updateModel(entry,source){
      if(entry.source === source) return;
      entry.source = source;
      this.releaseModel(entry.model);
      entry.model = null; entry.modelError = null;
      if(!source){ entry.request = null; return; }
      const request = this.models.instantiate(source);
      entry.request = request;
      request.then(model => {
        if(!model) return;
        if(!entry.parent.parent || entry.request !== request){ this.releaseModel(model); return; }
        entry.model = model;
        entry.parent.add(model);
        this.onModelChange();
      }).catch(error => { if(entry.request === request) entry.modelError = error.message; });
    }
    remove(id,entry){
      this.labels.remove(id);
      this.releaseModel(entry.model);
      entry.parent.removeFromParent();
      this.entries.delete(id);
    }
    update(nodes,selectedIds,selectedObjectId){
      const live = new Set(nodes.map(node => node.id)), selected = new Set(selectedIds);
      for(const [id,entry] of this.entries) if(!live.has(id)) this.remove(id,entry);
      const bounds = { minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity,minY:0,maxY:1 };
      for(const node of nodes){
        const entry = this.entries.get(node.id) || this.create(node);
        const { parent,mesh,outline } = entry;
        const equipmentHeight = view3d.equipmentHeight(node);
        const key = JSON.stringify([node.position,node.rotation,node.scale,node.dimensions,equipmentHeight,carrierStop(node),view3d.isBuffer(node),node.weldingYaw]);
        if(entry.spatialKey !== key){
          entry.spatialKey = key;
          parent.position.set(node.position.x,node.position.y,node.position.z);
          parent.rotation.set(node.rotation.x * radians,node.rotation.y * radians,node.rotation.z * radians,'YXZ');
          parent.scale.set(node.scale.x,node.scale.y,node.scale.z);
          const height = carrierStop(node) ? Math.min(0.012,node.dimensions.y) : view3d.isBuffer(node) ? equipmentHeight : node.dimensions.y;
          mesh.position.y = height / 2;
          mesh.scale.set(node.dimensions.x,height,node.dimensions.z);
          entry.bounds = view3d.equipmentBounds(node,equipmentHeight);
        }
        parent.userData.nodeId = node.nodeId;
        outline.visible = selected.has(node.nodeId) || selectedObjectId === node.id;
        this.updateModel(entry,this.models.registry.get(node.model));
        entry.stateMaterial = this.material(node.color,false);
        mesh.material = entry.model ? this.material(node.color,true) : entry.stateMaterial;
        this.labels.update(node,parent,equipmentHeight);
        const box = entry.bounds;
        bounds.minX = Math.min(bounds.minX,box.minX); bounds.maxX = Math.max(bounds.maxX,box.maxX);
        bounds.minY = Math.min(bounds.minY,box.minY); bounds.maxY = Math.max(bounds.maxY,box.maxY);
        bounds.minZ = Math.min(bounds.minZ,box.minZ); bounds.maxZ = Math.max(bounds.maxZ,box.maxZ);
      }
      return nodes.length ? bounds : { minX:-5,maxX:5,minZ:-5,maxZ:5,maxY:1 };
    }
    dispose(){
      for(const [id,entry] of this.entries) this.remove(id,entry);
      for(const material of [...this.materials.values(),...this.envelopes.values(),this.selectionMaterial]) material.dispose();
      this.geometry.dispose(); this.selectionGeometry.dispose();
    }
  }
  view3d.NodeRenderer3D = NodeRenderer3D;
})(window);
