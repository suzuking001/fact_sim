(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class CameraController {
    constructor(scene, canvas){
      const B = root.BABYLON;
      this.camera = new B.ArcRotateCamera('factory-camera', -Math.PI / 2, Math.PI / 3, 20, B.Vector3.Zero(), scene);
      this.camera.attachControl(canvas, true, false, 0);
      this.scene = scene; this.canvas = canvas; this.orbitCamera = this.camera;
      this.camera.inputs.attached.pointers.buttons = [2];
      // Babylon 9 uses an explicit movement input map; legacy panning flags
      // alone do not remap right-button rotation.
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
        this.camera.position.addInPlace(this.camera.getForwardRay().direction.scale(-event.deltaY * 0.02)); event.preventDefault();
      };
      canvas.addEventListener('wheel', this.wheel, { passive:false });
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
    dispose(){ this.canvas.removeEventListener('wheel', this.wheel); this.freeCamera?.dispose(); this.orbitCamera.dispose(); }
  }
  view3d.CameraController = CameraController;
})(window);
