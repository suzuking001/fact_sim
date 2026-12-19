(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class CameraController {
    constructor(scene, canvas, { getSelectedMesh, canPanWithLeftButton }){
      const B = root.BABYLON;
      this.camera = new B.ArcRotateCamera('factory-camera', -Math.PI / 2, Math.PI / 3, 20, B.Vector3.Zero(), scene);
      this.camera.attachControl(canvas, true, false, 0);
      this.canvas = canvas;
      this.getSelectedMesh = getSelectedMesh;
      this.canPanWithLeftButton = canPanWithLeftButton;
      this.camera.inputs.attached.pointers.buttons = [2];
      this.camera.movement.input.inputMap = [];
      this.camera.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
      this.camera.inputs.removeByType('ArcRotateCameraMouseWheelInput');
      this.camera.upperRadiusLimit = 100000;
      this.camera.minZ = 0.01;
      this.camera.maxZ = 1000000;
      this.camera.lowerRadiusLimit = this.camera.minZ * 4;
      this.bounds = { minX:-5, maxX:5, minZ:-5, maxZ:5, maxY:1 };
      this.mouseListeners = new AbortController();
      const pointerOptions = { capture:true, signal:this.mouseListeners.signal };
      canvas.addEventListener('pointerdown', event => this.beginMouseDrag(event), pointerOptions);
      canvas.addEventListener('pointermove', event => this.moveMouseDrag(event), pointerOptions);
      canvas.addEventListener('wheel', event => this.zoom(event), { ...pointerOptions, passive:false });
      for(const name of ['pointerup','pointercancel','lostpointercapture']){
        canvas.addEventListener(name, event => {
          const drag = this.mouseDrag;
          if(drag?.id !== event.pointerId) return;
          if(drag.button === 1) event.stopImmediatePropagation();
          if(drag.button === 0 && drag.started && name === 'pointerup') this.panReleaseEvent = event;
          this.endMouseDrag();
        }, pointerOptions);
      }
      canvas.addEventListener('mousedown', event => { if(event.button === 1) event.preventDefault(); }, pointerOptions);
      root.addEventListener('blur', () => this.endMouseDrag(), { signal:this.mouseListeners.signal });
    }
    beginMouseDrag(event){
      this.panReleaseEvent = null;
      if(event.pointerType !== 'mouse' || (event.button !== 1 && !(event.button === 0 && this.canPanWithLeftButton()))) return;
      const middle = event.button === 1;
      this.mouseDrag = { id:event.pointerId, button:event.button, x:event.clientX, y:event.clientY, started:middle };
      if(middle){
        event.preventDefault();
        event.stopImmediatePropagation();
        this.canvas.setPointerCapture(event.pointerId);
      }
    }
    moveMouseDrag(event){
      const drag = this.mouseDrag;
      if(!drag || event.pointerId !== drag.id) return;
      const middle = drag.button === 1;
      if(!(event.buttons & (middle ? 4 : 1))){ this.endMouseDrag(); return; }
      if(middle) event.stopImmediatePropagation();
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if(!drag.started){
        if(Math.hypot(dx,dy) < 4) return;
        drag.started = true;
        this.canvas.setPointerCapture(event.pointerId);
      }
      drag.x = event.clientX; drag.y = event.clientY;
      if(!middle || event.shiftKey) this.pan(dx,dy);
      else if(dx || dy){
        if(drag.pivot === undefined) drag.pivot = this.getSelectedMesh()?.getAbsolutePosition().clone() ?? null;
        this.rotateOrbit(dx,dy,drag.pivot);
      }
    }
    isClick(event){ return event.button === 0 && event !== this.panReleaseEvent; }
    rotateOrbit(dx,dy,pivot){
      const B = root.BABYLON, camera = this.camera;
      const alpha = camera.alpha - dx * 0.006;
      const beta = Math.max(camera.lowerBetaLimit ?? -Infinity,
        Math.min(camera.upperBetaLimit ?? Infinity, camera.beta - dy * 0.006));
      if(pivot){
        // Turn the camera and its look-at point together to keep the pivot fixed on screen.
        const pitchAxis = new B.Vector3(Math.sin(camera.alpha),0,-Math.cos(camera.alpha));
        const pitch = B.Quaternion.RotationAxis(pitchAxis,beta - camera.beta);
        const yaw = B.Quaternion.RotationAxis(B.Axis.Y,camera.alpha - alpha);
        camera.target.rotateByQuaternionAroundPointToRef(yaw.multiply(pitch),pivot,camera.target);
      }
      camera.alpha = alpha;
      camera.beta = beta;
    }
    endMouseDrag(){
      const drag = this.mouseDrag;
      this.mouseDrag = null;
      if(drag && this.canvas.hasPointerCapture(drag.id)) this.canvas.releasePointerCapture(drag.id);
    }
    hasInertia(){
      const camera = this.camera;
      return !!(camera.inertialAlphaOffset || camera.inertialBetaOffset || camera.inertialRadiusOffset ||
        camera.inertialPanningX || camera.inertialPanningY);
    }
    pan(dx,dy){
      const B = root.BABYLON, camera = this.camera;
      const height = 2 * camera.radius * Math.tan(camera.fov / 2);
      const offset = camera.getDirection(new B.Vector3(-dx,dy,0)).scaleInPlace(height / Math.max(1,this.canvas.clientHeight));
      camera.target.addInPlace(offset);
    }
    zoom(event){
      if(!event.deltaY) return;
      event.preventDefault();
      const B = root.BABYLON, camera = this.camera;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.canvas.clientHeight : 1;
      const factor = Math.exp(Math.max(-1, Math.min(1, event.deltaY * unit * 0.0015)));
      camera.getViewMatrix();
      const forward = camera.getForwardRay(1).direction;
      const mesh = this.getSelectedMesh();
      mesh?.computeWorldMatrix();
      const selected = mesh?.getAbsolutePosition();
      const depth = selected ? B.Vector3.Dot(selected.subtract(camera.position), forward) : 0;
      const pivot = depth > camera.minZ ? selected : camera.target;
      const distance = pivot === selected ? depth : camera.radius;
      let minimum = camera.lowerRadiusLimit;
      if(pivot === selected){
        // Stop just in front of the selected equipment, even when its center is far off-axis.
        for(const corner of mesh.getBoundingInfo().boundingBox.vectorsWorld){
          minimum = Math.max(minimum, B.Vector3.Dot(pivot.subtract(corner), forward) + camera.lowerRadiusLimit);
        }
      }
      const next = Math.max(Math.min(minimum, distance), Math.min(Math.max(camera.upperRadiusLimit, distance), distance * factor));
      if(next === distance) return;
      // Move along the line to the pivot so it stays at the same screen position.
      const position = B.Vector3.Lerp(pivot, camera.position, next / distance);
      camera.target.copyFrom(position.addInPlace(forward.scale(next)));
      camera.radius = next;
    }
    move(keys, delta){
      if(!keys.size || !delta) return;
      const B = root.BABYLON, forward = this.camera.getForwardRay().direction;
      const direction = new B.Vector3(forward.x, 0, forward.z);
      if(direction.lengthSquared() < 0.001) direction.set(0,0,1);
      direction.normalize(); const right = B.Vector3.Cross(B.Vector3.Up(), direction).normalize();
      const step = Math.min(delta, 0.05) * (keys.has('shift') ? 18 : 6), offset = B.Vector3.Zero();
      if(keys.has('w')) offset.addInPlace(direction); if(keys.has('s')) offset.subtractInPlace(direction);
      if(keys.has('d')) offset.addInPlace(right); if(keys.has('a')) offset.subtractInPlace(right);
      if(offset.lengthSquared() === 0) return;
      offset.normalize().scaleInPlace(step);
      this.camera.target.addInPlace(offset);
    }
    fit(bounds = this.bounds){
      this.bounds = bounds;
      const camera = this.camera, engine = camera.getScene().getEngine();
      const aspect = Math.max(0.1, engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()));
      const minY = bounds.minY || 0;
      const dx = Math.max(3, bounds.maxX - bounds.minX), dz = Math.max(3, bounds.maxZ - bounds.minZ), dy = Math.max(1, (bounds.maxY || 1) - minY);
      camera.setTarget(new root.BABYLON.Vector3((bounds.minX + bounds.maxX) / 2, minY + dy / 2, (bounds.minZ + bounds.maxZ) / 2), false, false, true);
      camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;
      camera.inertialPanningX = camera.inertialPanningY = 0;
      // Fit all eight corners in the current camera basis. A sphere is too
      // conservative for the long, shallow layouts common in factory graphs.
      const ca = Math.cos(camera.alpha), sa = Math.sin(camera.alpha), cb = Math.cos(camera.beta), sb = Math.sin(camera.beta);
      const tanV = Math.tan(camera.fov / 2), tanH = tanV * aspect;
      let distance = 1;
      for(const x of [-dx / 2, dx / 2]) for(const y of [-dy / 2, dy / 2]) for(const z of [-dz / 2, dz / 2]){
        const horizontal = -sa * x + ca * z, vertical = -ca * cb * x + sb * y - sa * cb * z;
        const near = ca * sb * x + cb * y + sa * sb * z;
        distance = Math.max(distance, near + Math.abs(horizontal) / tanH, near + Math.abs(vertical) / tanV);
      }
      camera.radius = distance * 1.2;
    }
    focus(node){
      if(!node) return false;
      const arm = node.animation.type === 'robot' ? view3d.robotArmDimensions(node) : null;
      const height = Math.max(node.dimensions.y,arm ? arm.shoulderY + arm.upper + arm.lower : 0) + 1.2;
      const corners = [-node.dimensions.x / 2,node.dimensions.x / 2].flatMap(x =>
        [0,height].flatMap(y => [-node.dimensions.z / 2,node.dimensions.z / 2].map(z => view3d.transformLocalPoint({x,y,z}, node))));
      this.fit({ minX:Math.min(...corners.map(point => point.x)), maxX:Math.max(...corners.map(point => point.x)),
        minZ:Math.min(...corners.map(point => point.z)), maxZ:Math.max(...corners.map(point => point.z)),
        minY:Math.min(...corners.map(point => point.y)), maxY:Math.max(...corners.map(point => point.y)) });
      return true;
    }
    dispose(){
      this.endMouseDrag(); this.mouseListeners.abort();
      this.camera.dispose();
    }
  }
  view3d.CameraController = CameraController;
})(window);
