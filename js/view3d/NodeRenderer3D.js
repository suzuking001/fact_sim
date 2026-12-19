(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class NodeRenderer3D {
    constructor(scene, labels, models, requestRender){ this.scene = scene; this.labels = labels; this.models = models; this.requestRender = requestRender; this.entries = new Map(); this.materials = new Map(); }
    material(color){
      if(!this.materials.has(color)){
        const B = root.BABYLON, material = new B.StandardMaterial('state:' + color, this.scene);
        material.diffuseColor = B.Color3.FromHexString(color); material.specularColor = new B.Color3(0.12, 0.12, 0.12);
        this.materials.set(color, material);
      }
      return this.materials.get(color);
    }
    update(nodes, selectedIds, selectedObjectId){
      const B = root.BABYLON, live = new Set(nodes.map(node => node.id)), selected = new Set(selectedIds);
      for(const [id, entry] of this.entries) if(!live.has(id)){
        this.labels.remove(id); entry.model?.dispose(); entry.parent.dispose(); this.entries.delete(id);
      }
      const bounds = { minX:Infinity, maxX:-Infinity, minZ:Infinity, maxZ:-Infinity, minY:0, maxY:1 };
      for(const node of nodes){
        let entry = this.entries.get(node.id);
        if(!entry){
          const parent = new B.TransformNode('node:' + node.id, this.scene);
          const mesh = B.MeshBuilder.CreateBox('equipment:' + node.id, { size:1 }, this.scene);
          mesh.parent = parent; mesh.metadata = { objectId:node.id, nodeId:node.nodeId }; mesh.outlineWidth = 0.045;
          entry = { parent, mesh, modelKey:null, model:null, modelError:null }; this.entries.set(node.id, entry);
        }
        entry.parent.position.set(node.position.x, node.position.y, node.position.z);
        entry.parent.rotationQuaternion = B.Quaternion.RotationYawPitchRoll(node.rotation.y * Math.PI / 180, node.rotation.x * Math.PI / 180, node.rotation.z * Math.PI / 180);
        entry.parent.scaling.set(node.scale.x, node.scale.y, node.scale.z);
        // Keep a carrier stop visible under the vehicle as a floor marking.
        const stop = (view3d.isCarrier(node) || node.vehiclePickup) && !node.model && node.equipmentType !== 'conveyor';
        const heightOnFloor = stop ? Math.min(0.012,node.dimensions.y) : node.dimensions.y;
        entry.mesh.position.y = heightOnFloor / 2;
        entry.mesh.scaling.set(node.dimensions.x, heightOnFloor, node.dimensions.z);
        entry.mesh.metadata.nodeId = node.nodeId;
        entry.mesh.material = this.material(node.color);
        entry.mesh.renderOutline = selected.has(node.nodeId) || selectedObjectId === node.id;
        entry.mesh.outlineColor = B.Color3.FromHexString('#202124');
        // GLB loading is lazy and optional; a failed model keeps its primitive.
        const modelKey = node.model || '';
        if(entry.modelKey !== modelKey){
          entry.model?.dispose(); entry.model = null; entry.modelError = null; entry.mesh.visibility = 1;
          entry.modelKey = modelKey;
          if(this.models.registry.get(modelKey)) this.models.instantiate(modelKey, entry.parent).then(instance => {
            if(!instance) return;
            if(entry.parent.isDisposed() || entry.modelKey !== modelKey){ instance.dispose(); return; }
            entry.model = instance;
            instance.rootNodes.forEach(model => model.getChildMeshes().forEach(mesh => { mesh.metadata = { objectId:node.id, nodeId:node.nodeId }; }));
            entry.mesh.visibility = 0.22; // shared state / selection envelope over optional model
            this.requestRender();
          }).catch(error => { entry.modelError = error.message; });
        }
        const arm = node.animation.type === 'robot' ? view3d.robotArmDimensions(node) : null;
        const equipmentHeight = Math.max(node.dimensions.y, arm ? arm.shoulderY + arm.upper + arm.lower : 0,
          stop ? Math.max(1,view3d.transferHeight(node) + 0.25) : 0);
        this.labels.update(node, entry.parent, equipmentHeight);
        // Include the full rotated footprint, so Fit never cuts off equipment.
        const height = equipmentHeight + 1.2;
        const corners = [-node.dimensions.x / 2, node.dimensions.x / 2].flatMap(x =>
          [0,height].flatMap(y => [-node.dimensions.z / 2,node.dimensions.z / 2].map(z => view3d.transformLocalPoint({x,y,z}, node))));
        for(const point of corners){
          bounds.minX = Math.min(bounds.minX, point.x); bounds.maxX = Math.max(bounds.maxX, point.x);
          bounds.minZ = Math.min(bounds.minZ, point.z); bounds.maxZ = Math.max(bounds.maxZ, point.z);
          bounds.minY = Math.min(bounds.minY, point.y);
          bounds.maxY = Math.max(bounds.maxY, point.y);
        }
      }
      return nodes.length ? bounds : { minX:-5, maxX:5, minZ:-5, maxZ:5, maxY:1 };
    }
    dispose(){
      for(const entry of this.entries.values()){ entry.model?.dispose(); entry.parent.dispose(); }
      for(const material of this.materials.values()) material.dispose();
      this.entries.clear(); this.materials.clear();
    }
  }
  view3d.NodeRenderer3D = NodeRenderer3D;
})(window);
