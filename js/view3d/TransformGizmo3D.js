(function(root){
  'use strict';
  const world = root.FactSim3D;
  const axes = ['x','y','z'];
  const length = 60;
  class TransformGizmo3D {
    constructor(viewer){
      this.viewer = viewer;
      const svg = this.svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.classList.add('factoryGizmo');
      svg.setAttribute('aria-hidden','true');
      svg.innerHTML = `
        ${axes.map(axis => `
          <g data-handle="${axis}">
            <path d="M 10 0 H 47" stroke-width="4" stroke-linecap="round"/>
            <path d="M 44 -6 L 60 0 L 44 6 Z"/>
            <text x="70" y="5" text-anchor="middle">${axis.toUpperCase()}</text>
          </g>`).join('')}
        <circle r="6" fill="#364152" stroke="white" stroke-width="2"/>`;
      this.handles = new Map(Array.from(svg.querySelectorAll('[data-handle]'),g => [g.dataset.handle,g]));
      viewer.canvas.after(svg);
      this.hide();
    }
    hide(){
      this.svg.style.display = 'none';
      this.viewer.canvas.style.cursor = '';
      this.center = null;
    }
    render(entry,drag){
      if(!entry){
        if(this.center) this.hide();
        return;
      }
      const { canvas,camera } = this.viewer, T = world.THREE;
      const origin = entry.mesh.getWorldPosition(new T.Vector3());
      const projected = origin.clone().project(camera.camera);
      if(projected.z < -1 || projected.z > 1){ this.hide(); return; }
      const width = canvas.clientWidth, height = canvas.clientHeight;
      const center = this.center = new T.Vector2((1 + projected.x) * width / 2,(1 - projected.y) * height / 2);
      this.svg.style.display = 'block';
      this.svg.style.transform = `translate(${center.x}px,${center.y}px)`;
      // Project world axes into CSS pixels. Layout +Z is reflected in the scene.
      const depth = -origin.clone().applyMatrix4(camera.camera.matrixWorldInverse).z;
      const pixelsPerMeter = height * camera.camera.projectionMatrix.elements[5] / (2 * depth);
      this.directions = {};
      for(const axis of axes){
        const unit = new T.Vector3();
        unit[axis] = axis === 'z' ? -1 : 1;
        unit.transformDirection(camera.camera.matrixWorldInverse);
        const direction = new T.Vector2(
          unit.x + unit.z * projected.x / camera.camera.projectionMatrix.elements[0],
          -unit.y - unit.z * projected.y / camera.camera.projectionMatrix.elements[5]
        );
        const group = this.handles.get(axis);
        group.style.display = direction.length() < 0.08 ? 'none' : '';
        if(!group.style.display){
          // Point the depth handle toward the viewer when it would cover Y.
          const arrow = direction.clone().normalize();
          const reverse = axis !== 'y' && arrow.y < -0.9;
          if(reverse) arrow.negate();
          this.directions[axis] = { arrow, pixels:direction.multiplyScalar(pixelsPerMeter) };
          const angle = arrow.angle() * 180 / Math.PI;
          group.setAttribute('transform',`rotate(${angle})`);
          const label = group.querySelector('text');
          label.setAttribute('transform',`rotate(${-angle} 70 0)`);
          label.textContent = (reverse ? '−' : '') + axis.toUpperCase();
        }
      }
      this.highlight(drag?.handle);
    }
    localPoint(event){
      const rect = this.viewer.canvas.getBoundingClientRect();
      return new world.THREE.Vector2(event.clientX - rect.left,event.clientY - rect.top).sub(this.center);
    }
    hit(event){
      if(!this.center) return null;
      const point = this.localPoint(event), distance = point.length();
      if(distance < 10 || distance > length + 16) return null;
      for(const [axis,{arrow}] of Object.entries(this.directions)){
        if(point.dot(arrow) > 0 && Math.abs(point.cross(arrow)) <= 8) return axis;
      }
      return null;
    }
    highlight(handle){
      for(const [name,group] of this.handles) group.classList.toggle('active',name === handle);
      this.viewer.canvas.style.cursor = handle ? 'move' : '';
    }
    dispose(){ this.hide(); this.svg.remove(); }
  }
  world.TransformGizmo3D = TransformGizmo3D;
})(window);
