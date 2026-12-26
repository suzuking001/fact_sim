(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  const quarter = Math.PI / 2, pole = 0.001;
  const views = {
    default:[Math.PI / 3,Math.acos(1 / Math.sqrt(3))],
    front:[quarter,quarter], back:[-quarter,quarter],
    right:[0,quarter], left:[Math.PI,quarter],
    top:[quarter,pole], bottom:[quarter,Math.PI - pole]
  };
  class CameraController {
    constructor(canvas, { getSelectedMesh, canPanWithLeftButton }){
      const T = view3d.THREE;
      this.camera = new T.PerspectiveCamera(0.8 * 180 / Math.PI,1,0.01,1000000);
      this.canvas = canvas; this.getSelectedMesh = getSelectedMesh; this.canPanWithLeftButton = canPanWithLeftButton;
      this.target = new T.Vector3();
      [this.alpha,this.beta] = views.default; this.radius = 20;
      this.up = new T.Vector3(0,1,0);
      this.bounds = { minX:-5, maxX:5, minZ:-5, maxZ:5, maxY:1 };
      this.gestures = new Map();
      this.listeners = new AbortController();
      const options = { capture:true, signal:this.listeners.signal };
      canvas.addEventListener('pointerdown',event => this.begin(event),options);
      canvas.addEventListener('pointermove',event => this.drag(event),options);
      for(const name of ['pointerup','pointercancel','lostpointercapture']){
        canvas.addEventListener(name,event => this.end(event),options);
      }
      canvas.addEventListener('wheel',event => {
        if(!event.deltaY) return;
        event.preventDefault();
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
        this.zoom(Math.exp(Math.max(-1,Math.min(1,event.deltaY * unit * 0.0015))));
      },{ ...options, passive:false });
      canvas.addEventListener('mousedown',event => { if(event.button === 1) event.preventDefault(); },options);
      root.addEventListener('blur',() => this.cancel(),{ signal:this.listeners.signal });
      this.updateTransform();
    }
    begin(event){
      this.completedDrag = null;
      if(event.button === 0 && !this.canPanWithLeftButton(event)) return;
      if(event.button !== 0 && event.button !== 1) return;
      const gesture = { x:event.clientX, y:event.clientY, button:event.button, touch:event.pointerType === 'touch', moved:false };
      this.gestures.set(event.pointerId,gesture);
      if(event.button > 0) this.canvas.setPointerCapture(event.pointerId);
      if(gesture.touch && this.gestures.size > 1) for(const active of this.gestures.values()) active.moved = true;
    }
    drag(event){
      const gesture = this.gestures.get(event.pointerId);
      if(!gesture) return;
      const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
      if(!gesture.moved && Math.hypot(dx,dy) < 4) return;
      gesture.moved = true;
      this.canvas.setPointerCapture(event.pointerId);
      const other = gesture.touch && [...this.gestures.values()].find(active => active !== gesture && active.touch);
      if(other){
        const before = Math.hypot(gesture.x - other.x,gesture.y - other.y);
        const after = Math.hypot(event.clientX - other.x,event.clientY - other.y);
        this.pan(dx / 2,dy / 2);
        if(before > 1 && after > 1) this.zoom(before / after);
      }else if(!gesture.touch && (gesture.button === 0 || (gesture.button === 1 && event.shiftKey))){
        this.pan(dx,dy);
      }else{
        if(gesture.pivot === undefined) gesture.pivot = this.selectedPosition();
        this.rotateOrbit(dx,dy,gesture.pivot);
      }
      gesture.x = event.clientX; gesture.y = event.clientY;
    }
    end(event){
      const gesture = this.gestures.get(event.pointerId);
      if(!gesture) return;
      if(event.type === 'pointerup' && gesture.moved) this.completedDrag = event;
      this.gestures.delete(event.pointerId);
    }
    cancel(){
      for(const id of this.gestures.keys()) if(this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
      this.gestures.clear();
    }
    isClick(event){ return event.button === 0 && event !== this.completedDrag; }
    selectedPosition(){
      return this.getSelectedMesh()?.getWorldPosition(new view3d.THREE.Vector3()) ?? null;
    }
    updateTransform(){
      const horizontal = this.radius * Math.sin(this.beta);
      this.camera.position.set(horizontal * Math.cos(this.alpha),this.radius * Math.cos(this.beta),horizontal * Math.sin(this.alpha))
        .add(this.target);
      this.camera.lookAt(this.target);
      this.camera.updateMatrixWorld();
    }
    rotateOrbit(dx,dy,pivot){
      const T = view3d.THREE;
      const alpha = this.alpha + dx * 0.006;
      const beta = Math.max(pole,Math.min(Math.PI - pole,this.beta - dy * 0.006));
      if(pivot){
        // Rotate the camera and target together about the selected equipment.
        const pitchAxis = new T.Vector3(Math.sin(this.alpha),0,-Math.cos(this.alpha));
        const pitch = new T.Quaternion().setFromAxisAngle(pitchAxis,beta - this.beta);
        const yaw = new T.Quaternion().setFromAxisAngle(this.up,this.alpha - alpha);
        this.target.sub(pivot).applyQuaternion(yaw.multiply(pitch)).add(pivot);
      }
      this.alpha = alpha; this.beta = beta;
      this.updateTransform();
    }
    pan(dx,dy){
      const scale = 2 * this.radius * Math.tan(this.camera.fov * Math.PI / 360) / Math.max(1,this.canvas.clientHeight);
      this.target.add(new view3d.THREE.Vector3(-dx,dy,0).applyQuaternion(this.camera.quaternion).multiplyScalar(scale));
      this.updateTransform();
    }
    zoom(factor){
      const T = view3d.THREE, camera = this.camera;
      const forward = camera.getWorldDirection(new T.Vector3());
      const mesh = this.getSelectedMesh(), selected = this.selectedPosition();
      const depth = selected ? new T.Vector3().subVectors(selected,camera.position).dot(forward) : 0;
      const pivot = depth > camera.near ? selected : this.target;
      const distance = pivot === selected ? depth : this.radius;
      const lowerLimit = camera.near * 4;
      let minimum = lowerLimit;
      if(pivot === selected){
        const offset = new T.Vector3();
        for(const x of [-0.5,0.5]) for(const y of [-0.5,0.5]) for(const z of [-0.5,0.5]){
          offset.set(x,y,z).applyMatrix4(mesh.matrixWorld).sub(pivot);
          minimum = Math.max(minimum,lowerLimit - offset.dot(forward));
        }
      }
      const next = Math.max(Math.min(minimum,distance),Math.min(Math.max(100000,distance),distance * factor));
      if(next === distance) return;
      this.target.lerpVectors(pivot,camera.position,next / distance).addScaledVector(forward,next);
      this.radius = next;
      this.updateTransform();
    }
    move(keys,delta){
      if(!keys.size || !delta) return;
      const T = view3d.THREE, direction = this.camera.getWorldDirection(new T.Vector3());
      direction.y = 0;
      if(direction.lengthSq() < 0.001) direction.set(0,0,-1);
      direction.normalize();
      const right = new T.Vector3().crossVectors(direction,this.up).normalize(), offset = new T.Vector3();
      if(keys.has('w')) offset.add(direction);
      if(keys.has('s')) offset.sub(direction);
      if(keys.has('d')) offset.add(right);
      if(keys.has('a')) offset.sub(right);
      if(!offset.lengthSq()) return;
      this.target.add(offset.normalize().multiplyScalar(Math.min(delta,0.05) * (keys.has('shift') ? 18 : 6)));
      this.updateTransform();
    }
    setView(preset,bounds){
      if(!Object.hasOwn(views,preset)) return;
      [this.alpha,this.beta] = views[preset];
      if(preset === 'default') this.fit(bounds);
      else this.updateTransform();
    }
    fit(bounds = this.bounds){
      this.bounds = bounds;
      const minY = bounds.minY || 0;
      const dx = Math.max(3,bounds.maxX - bounds.minX), dz = Math.max(3,bounds.maxZ - bounds.minZ), dy = Math.max(1,(bounds.maxY || 1) - minY);
      this.target.set((bounds.minX + bounds.maxX) / 2,minY + dy / 2,-(bounds.minZ + bounds.maxZ) / 2);
      const ca = Math.cos(this.alpha), sa = Math.sin(this.alpha), cb = Math.cos(this.beta), sb = Math.sin(this.beta);
      const tanV = Math.tan(this.camera.fov * Math.PI / 360), tanH = tanV * Math.max(0.1,this.camera.aspect);
      let distance = 1;
      for(const x of [-dx / 2,dx / 2]) for(const y of [-dy / 2,dy / 2]) for(const z of [-dz / 2,dz / 2]){
        const horizontal = sa * x - ca * z, vertical = -ca * cb * x + sb * y - sa * cb * z;
        const near = ca * sb * x + cb * y + sa * sb * z;
        distance = Math.max(distance,near + Math.abs(horizontal) / tanH,near + Math.abs(vertical) / tanV);
      }
      this.radius = distance * 1.2;
      this.updateTransform();
    }
    focus(node){
      if(!node) return false;
      this.fit(view3d.equipmentBounds(node,view3d.equipmentHeight(node)));
      return true;
    }
    resize(width,height){
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }
    dispose(){ this.cancel(); this.listeners.abort(); }
  }
  view3d.CameraController = CameraController;
})(window);
