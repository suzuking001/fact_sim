(function(root){
  'use strict';
  const world = root.FactSim3D;
  class ViewCube3D {
    constructor(panel, controller, options){
      this.cube = panel.querySelector('.viewCube');
      this.axes = [...panel.querySelectorAll('[data-axis]')];
      this.origin = panel.querySelector('.viewAxes circle');
      panel.addEventListener('click', event => {
        const button = event.target.closest('[data-view]');
        if(!button || (event.detail && this.dragged)) return;
        controller.viewer?.setView(button.dataset.view);
        controller.canvas.focus({ preventScroll:true });
      }, options);
      panel.addEventListener('pointerdown', event => {
        if(!event.isPrimary || event.button !== 0) return;
        this.dragged = false;
        if(!this.cube.contains(event.target)) return;
        this.drag = { id:event.pointerId, x:event.clientX, y:event.clientY };
        event.target.setPointerCapture(event.pointerId);
      }, options);
      this.cube.addEventListener('pointermove', event => {
        if(event.pointerId !== this.drag?.id || !controller.viewer) return;
        const dx = event.clientX - this.drag.x, dy = event.clientY - this.drag.y;
        if(!this.dragged && Math.hypot(dx,dy) < 4) return;
        this.dragged = true;
        this.drag.x = event.clientX; this.drag.y = event.clientY;
        controller.viewer.camera.rotateOrbit(dx * 3,dy * 3);
        controller.viewer.requestRender();
      }, options);
      this.cube.addEventListener('lostpointercapture', () => { this.drag = null; }, options);
    }
    sync(camera){
      if(this.alpha === camera.alpha && this.beta === camera.beta) return;
      const side = this.cube.offsetWidth;
      if(!side) return;
      this.alpha = camera.alpha; this.beta = camera.beta;
      const m = camera.camera.matrixWorldInverse.elements;
      // CSS uses downward Y. The factory layout also reverses Three.js Z.
      const x = [m[0],-m[1],m[2]], y = [m[4],-m[5],m[6]], z = [-m[8],m[9],-m[10]];
      const axes = [x,y,z];
      this.cube.style.transform = `matrix3d(${x},0,${y.map(n => -n)},0,${z.map(n => -n)},0,0,0,0,1)`;
      const ox = -side / 2 * (x[0] + y[0] + z[0]);
      const oy = -side / 2 * (x[1] + y[1] + z[1]);
      this.origin.setAttribute('cx',ox);
      this.origin.setAttribute('cy',oy);
      for(const [index,axis] of this.axes.entries()){
        const [dx,dy] = axes[index];
        const [line,label] = axis.children;
        line.setAttribute('d',`M${ox} ${oy}l${side * dx} ${side * dy}`);
        const length = Math.hypot(dx,dy);
        if(length < 0.35){
          label.setAttribute('x',ox + Math.sign(ox) * 10);
          label.setAttribute('y',oy + Math.sign(oy) * 10);
          continue;
        }
        const gap = side + 11 / length;
        const aligned = axes.findIndex(([u,v],i) => i !== index && (dx * u + dy * v) > 0 &&
          Math.abs(dx * v - dy * u) < 0.18 && Math.hypot(u,v) > 0.35);
        const shift = aligned < 0 ? 0 : Math.sign(index - aligned) * 9 / length;
        label.setAttribute('x',ox + dx * gap - dy * shift);
        label.setAttribute('y',oy + dy * gap + dx * shift);
      }
    }
  }
  world.ViewCube3D = ViewCube3D;
})(window);
