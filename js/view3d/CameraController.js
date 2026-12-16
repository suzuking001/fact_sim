(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class CameraController {
    constructor(scene, canvas, getOrbitPivot = () => null){
      const B = root.BABYLON;
      this.camera = new B.ArcRotateCamera('factory-camera', -Math.PI / 2, Math.PI / 3, 20, B.Vector3.Zero(), scene);
      this.camera.attachControl(canvas, true, false, 0);
      this.scene = scene; this.canvas = canvas; this.orbitCamera = this.camera;
      this.getOrbitPivot = getOrbitPivot;
      this.camera.inputs.attached.pointers.buttons = [2];
      this.configureOrbitInput();
      this.camera.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
      this.camera.lowerRadiusLimit = 1;
      this.camera.upperRadiusLimit = 100000;
      this.camera.minZ = 0.01;
      this.camera.maxZ = 1000000;
      this.camera.wheelDeltaPercentage = 0.01;
      this.mode = 'perspective';
      this.bounds = { minX:-5, maxX:5, minZ:-5, maxZ:5, maxY:1 };
      this.camera.onViewMatrixChangedObservable.add(() => this.resize());
      this.wheel = event => {
        if(this.mode !== 'free') return;
        const distance = -event.deltaY * 0.02;
        this.camera.position.addInPlace(this.camera.getForwardRay().direction.scale(distance));
        this.freePanDepth = Math.max(1, this.freePanDepth - distance);
        event.preventDefault();
      };
      canvas.addEventListener('wheel', this.wheel, { passive:false });
      this.mouseListeners = new AbortController();
      const pointerOptions = { capture:true, signal:this.mouseListeners.signal };
      canvas.addEventListener('pointerdown', event => this.beginMouseDrag(event), pointerOptions);
      canvas.addEventListener('pointermove', event => this.moveMouseDrag(event), pointerOptions);
      for(const name of ['pointerup','pointercancel','lostpointercapture']){
        canvas.addEventListener(name, event => {
          if(this.mouseDrag?.id !== event.pointerId) return;
          event.stopImmediatePropagation();
          this.endMouseDrag();
        }, pointerOptions);
      }
      canvas.addEventListener('mousedown', event => { if(event.button === 1) event.preventDefault(); }, pointerOptions);
      root.addEventListener('blur', () => this.endMouseDrag(), { signal:this.mouseListeners.signal });
    }
    beginMouseDrag(event){
      if(event.pointerType !== 'mouse' || (event.button !== 1 && event.button !== 2)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.mouseDrag = { id:event.pointerId, x:event.clientX, y:event.clientY };
      this.canvas.setPointerCapture(event.pointerId);
    }
    moveMouseDrag(event){
      const drag = this.mouseDrag;
      if(!drag || event.pointerId !== drag.id) return;
      event.stopImmediatePropagation();
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      drag.x = event.clientX; drag.y = event.clientY;
      // Button chords change the buttons bitmask without another pointerdown.
      const middle = event.buttons & 4, right = event.buttons & 2;
      if(!middle || (event.buttons & 1)) return;
      if(event.shiftKey || right) this.pan(dx,dy);
      else if(this.mode === 'free'){
        this.camera.cameraRotation.y += dx / this.camera.angularSensibility;
        this.camera.cameraRotation.x += dy / this.camera.angularSensibility;
      }else if(dx || dy){
        if(drag.pivot === undefined) drag.pivot = this.getOrbitPivot() ?? null;
        this.rotateOrbit(dx,dy,drag.pivot);
      }
    }
    rotateOrbit(dx,dy,pivot){
      const B = root.BABYLON, camera = this.orbitCamera;
      const alpha = camera.alpha - dx * 0.006;
      const beta = this.mode === 'top' ? camera.beta : Math.max(camera.lowerBetaLimit ?? -Infinity,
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
    pan(dx,dy){
      const B = root.BABYLON, camera = this.camera;
      const depth = this.mode === 'free' ? this.freePanDepth : camera.radius;
      const height = this.mode === 'top' ? camera.orthoTop - camera.orthoBottom : 2 * depth * Math.tan(camera.fov / 2);
      const offset = camera.getDirection(new B.Vector3(-dx,dy,0)).scaleInPlace(height / Math.max(1,this.canvas.clientHeight));
      if(this.mode === 'free') camera.position.addInPlace(offset);
      else camera.target.addInPlace(offset);
    }
    orbit(){
      if(this.camera === this.orbitCamera) return;
      this.camera.detachControl(); this.camera = this.orbitCamera;
      this.scene.activeCamera = this.camera; this.camera.attachControl(this.canvas, true, false, 0);
      this.configureOrbitInput();
    }
    configureOrbitInput(){
      this.orbitCamera.movement.input.inputMap = [
        { source:'pointer', button:2, interaction:'rotate' }, { source:'wheel', interaction:'zoom' }
      ];
    }
    free(){
      if(this.mode === 'free') return;
      const B = root.BABYLON, position = this.camera.position.clone(), target = this.camera.target.clone();
      this.freePanDepth = Math.max(1, B.Vector3.Distance(position,target));
      this.camera.detachControl();
      if(!this.freeCamera){
        this.freeCamera = new B.FreeCamera('factory-free-camera', position, this.scene);
        this.freeCamera.minZ = 0.01; this.freeCamera.maxZ = 1000000;
        this.freeCamera.inputs.removeByType('FreeCameraKeyboardMoveInput');
        this.freeCamera.inputs.attached.mouse.buttons = [2];
        this.freeCamera.angularSensibility = 2000;
      }
      this.camera = this.freeCamera; this.camera.position.copyFrom(position); this.camera.setTarget(target);
      this.camera.attachControl(this.canvas, true); this.scene.activeCamera = this.camera; this.mode = 'free';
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
      if(this.mode === 'free') this.camera.position.addInPlace(offset);
      else this.camera.target.addInPlace(offset);
    }
    perspective(){
      const B = root.BABYLON;
      this.orbit();
      this.mode = 'perspective'; this.camera.mode = B.Camera.PERSPECTIVE_CAMERA;
      this.camera.lowerBetaLimit = 0.05; this.camera.upperBetaLimit = Math.PI / 2 - 0.03;
      this.camera.alpha = -Math.PI / 2; this.camera.beta = Math.PI / 3;
      this.fit();
    }
    top(){
      this.orbit();
      this.mode = 'top'; this.camera.mode = root.BABYLON.Camera.ORTHOGRAPHIC_CAMERA;
      this.camera.alpha = -Math.PI / 2; this.camera.beta = 0.001;
      this.camera.lowerBetaLimit = 0.001; this.camera.upperBetaLimit = 0.001;
      this.fit();
    }
    fit(bounds = this.bounds){
      this.bounds = bounds;
      const camera = this.camera, engine = camera.getScene().getEngine();
      const aspect = Math.max(0.1, engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()));
      const minY = bounds.minY || 0;
      const dx = Math.max(3, bounds.maxX - bounds.minX), dz = Math.max(3, bounds.maxZ - bounds.minZ), dy = Math.max(1, (bounds.maxY || 1) - minY);
      if(this.mode === 'free'){
        const target = new root.BABYLON.Vector3((bounds.minX + bounds.maxX) / 2, minY + dy / 2, (bounds.minZ + bounds.maxZ) / 2);
        this.camera.position.copyFrom(target.add(new root.BABYLON.Vector3(0, Math.max(dx,dz) * 0.5, -Math.max(dx,dz))));
        this.freePanDepth = root.BABYLON.Vector3.Distance(this.camera.position,target);
        this.camera.setTarget(target); return;
      }
      camera.setTarget(new root.BABYLON.Vector3((bounds.minX + bounds.maxX) / 2, minY + dy / 2, (bounds.minZ + bounds.maxZ) / 2), false, false, true);
      camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;
      camera.inertialPanningX = camera.inertialPanningY = 0;
      if(this.mode === 'top') camera.radius = Math.max(dz, dx / aspect) * 0.65;
      else {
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
      this.resize();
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
    resize(){
      if(this.mode !== 'top') return;
      const engine = this.camera.getScene().getEngine();
      const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
      const extent = this.camera.radius;
      this.camera.orthoLeft = -extent * aspect; this.camera.orthoRight = extent * aspect;
      this.camera.orthoTop = extent; this.camera.orthoBottom = -extent;
    }
    dispose(){
      this.endMouseDrag(); this.mouseListeners.abort();
      this.canvas.removeEventListener('wheel', this.wheel); this.freeCamera?.dispose(); this.orbitCamera.dispose();
    }
  }
  view3d.CameraController = CameraController;
})(window);
