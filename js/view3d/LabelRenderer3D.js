(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class LabelRenderer3D {
    constructor(scene){
      this.scene = scene; this.labels = new Map(); this.enabled = true;
      this.workLabels = new Map();
      this.cameraPosition = new view3d.THREE.Vector3();
    }
    createSprite(entry,name){
      const T = view3d.THREE;
      const canvas = document.createElement('canvas');
      canvas.width = 256; canvas.height = 64;
      const texture = new T.CanvasTexture(canvas);
      texture.colorSpace = T.SRGBColorSpace;
      texture.generateMipmaps = false; texture.minFilter = T.LinearFilter;
      const material = new T.SpriteMaterial({ map:texture, depthWrite:false });
      const mesh = new T.Sprite(material);
      mesh.name = name;
      this.scene.add(mesh);
      Object.assign(entry,{ mesh, texture, context:canvas.getContext('2d') });
    }
    update(node, parent, height){
      let entry = this.labels.get(node.id);
      if(!entry){
        entry = { parent, node, height, mesh:null, text:'' };
        this.labels.set(node.id,entry);
      }
      entry.node = node; entry.height = height;
      if(!this.enabled) return;
      if(!entry.mesh) this.createSprite(entry,'label:' + node.id);
      const clearance = view3d.isBuffer(node) && node.queueHasMobile ? 1.5 / node.scale.y : 0.6;
      entry.mesh.position.set(0,height + clearance,0).multiply(parent.scale).applyQuaternion(parent.quaternion).add(parent.position);
      // Labels live in the root scene, so the layout position crosses into render space.
      view3d.reflectZ(entry.mesh.position);
      if(entry.scaleX !== node.scale.x || entry.scaleY !== node.scale.y){
        entry.scaleX = node.scale.x; entry.scaleY = node.scale.y;
        this.scale = null;
      }
      const animation = node.animation?.type;
      const label = view3d.isBuffer(node) ? 'Buffer' : animation === 'conveyor' ? 'Conveyor' :
        animation === 'direct' ? 'Work only' : node.kind.charAt(0).toUpperCase() + node.kind.slice(1);
      const kind = root.App.i18n?.t(label) ?? label;
      const state = root.App.equipmentStateLabel?.(node.state) || node.state;
      const status = kind + ' · ' + state + (view3d.isBuffer(node) ? ' · ×' + (node.queueCount ?? 0) : '');
      const text = node.name + '\n' + status;
      if(entry.text === text) return;
      entry.text = text;
      const ctx = entry.context;
      ctx.clearRect(0,0,256,64);
      const nameFont = '600 27px sans-serif', statusFont = '21px sans-serif';
      ctx.font = nameFont;
      const nameWidth = ctx.measureText(node.name).width;
      ctx.font = statusFont;
      const width = Math.min(256,Math.ceil(Math.max(nameWidth,ctx.measureText(status).width)) + 20);
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.beginPath(); ctx.roundRect(128 - width / 2,0,width,64,9); ctx.fill();
      ctx.fillStyle = '#202124'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = nameFont; ctx.fillText(node.name,128,19,245);
      ctx.font = statusFont; ctx.fillText(status,128,47,245);
      entry.texture.needsUpdate = true;
    }
    updateWork(work,parent,height){
      let entry = this.workLabels.get(work.id);
      if(!entry){
        entry = { parent };
        this.workLabels.set(work.id,entry);
      }
      entry.work = work; entry.height = height;
      if(!this.enabled) return;
      if(!entry.mesh){
        this.createSprite(entry,'work-label:' + work.id);
        entry.mesh.center.set(0.5,0);
        entry.mesh.renderOrder = 1;
      }
      const id = String(work.name || work.id);
      const type = String(work.type || '');
      const count = work.contents?.length;
      if(entry.id === id && entry.type === type && entry.count === count) return;
      entry.id = id; entry.type = type; entry.count = count;
      const details = count ? [type,'×' + count].filter(Boolean).join(' · ') : type;
      const ctx = entry.context;
      const idFont = '600 27px sans-serif', typeFont = '22px sans-serif';
      ctx.font = idFont;
      const idWidth = ctx.measureText(id).width;
      ctx.font = typeFont;
      const width = Math.min(ctx.canvas.width,Math.max(72,Math.ceil(Math.max(idWidth,ctx.measureText(details).width) + 24)));
      entry.aspect = width / ctx.canvas.height;
      entry.texture.repeat.x = width / ctx.canvas.width;
      ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
      ctx.beginPath(); ctx.roundRect(0,0,width,ctx.canvas.height,10);
      ctx.fillStyle = 'rgba(229,231,234,0.6)'; ctx.fill();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = idFont; ctx.fillStyle = '#23262b';
      ctx.fillText(id,width / 2,details ? 18 : 32,width - 20);
      if(details){
        ctx.font = typeFont; ctx.fillStyle = '#39404a';
        ctx.fillText(details,width / 2,46,width - 20);
      }
      entry.texture.needsUpdate = true;
    }
    prepare(camera, targetDistance, canvasHeight){
      if(!this.enabled || !canvasHeight) return;
      const pixelScale = 2 * Math.tan(camera.fov * Math.PI / 360) / canvasHeight;
      const scale = Math.min(1,40 * targetDistance * pixelScale / 0.7);
      const verticalUp = Math.abs(camera.matrixWorld.elements[5]);
      const lift = 1.6 * (1 - verticalUp);
      if(this.scale !== scale || this.lift !== lift){
        this.scale = scale;
        this.lift = lift;
        for(const {mesh,scaleX,scaleY} of this.labels.values()){
          if(!mesh) continue;
          mesh.scale.set(2.8 * scale * scaleX,0.7 * scale * scaleY,1);
          mesh.center.y = 0.5 - lift;
        }
      }
      for(const {parent,mesh,aspect,height:offset,work} of this.workLabels.values()){
        // Read the final world position after this frame's handoff has placed the work.
        parent.getWorldPosition(mesh.position);
        mesh.position.y += offset;
        const depth = -this.cameraPosition.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse).z;
        const height = Math.min(0.62,30 * depth * pixelScale);
        const queueGap = view3d.isMobileWork(work) ? 0.95 : 0.34;
        const clearLabel = work.queueSlot == null || height * aspect * 1.12 <= queueGap;
        mesh.visible = parent.visible && depth > camera.near && clearLabel;
        if(mesh.visible) mesh.scale.set(height * aspect,height,1);
      }
    }
    setEnabled(enabled){
      this.enabled = !!enabled;
      for(const entry of this.labels.values()){
        if(enabled) this.update(entry.node,entry.parent,entry.height);
        if(entry.mesh) entry.mesh.visible = this.enabled;
      }
      for(const entry of this.workLabels.values()){
        if(enabled) this.updateWork(entry.work,entry.parent,entry.height);
        if(entry.mesh) entry.mesh.visible = this.enabled;
      }
    }
    removeLabel(labels,id){
      const entry = labels.get(id);
      if(!entry) return;
      entry.mesh?.removeFromParent();
      entry.mesh?.material.dispose();
      entry.texture?.dispose();
      labels.delete(id);
    }
    remove(id){ this.removeLabel(this.labels,id); }
    removeWork(id){ this.removeLabel(this.workLabels,id); }
    dispose(){
      for(const id of this.labels.keys()) this.remove(id);
      for(const id of this.workLabels.keys()) this.removeWork(id);
    }
  }
  view3d.LabelRenderer3D = LabelRenderer3D;
})(window);
