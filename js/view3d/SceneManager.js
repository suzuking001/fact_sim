(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class SceneManager {
    constructor(){
      const T = view3d.THREE;
      this.scene = new T.Scene();
      this.scene.background = new T.Color('#f7f7f8');
      // Saved layouts keep their +Z convention. Three.js renders that world with Z reflected.
      this.world = new T.Group();
      this.world.scale.z = -1;
      this.light = new T.HemisphereLight('#ffffff', '#d2d5dc', 2);
      this.light.position.set(0.3,1,-0.4);
      this.material = new T.MeshBasicMaterial({ color:'#e9eaee' });
      this.ground = new T.Mesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI / 2), this.material);
      this.ground.name = 'factory-ground';
      this.grid = new T.Mesh(this.ground.geometry,new T.ShaderMaterial({
        uniforms:{ spacing:{value:1}, lineColor:{value:new T.Color('#a2aab4')} },
        transparent:true,
        depthWrite:false,
        vertexShader:`
          varying vec2 floorPosition;
          void main(){
            floorPosition = (modelMatrix * vec4(position,1.0)).xz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
          }
        `,
        fragmentShader:`
          uniform float spacing;
          uniform vec3 lineColor;
          varying vec2 floorPosition;
          void main(){
            vec2 coordinates = floorPosition / spacing;
            vec2 width = max(fwidth(coordinates),vec2(0.0001));
            vec2 distanceToLine = abs(fract(coordinates + 0.5) - 0.5);
            vec2 line = 1.0 - smoothstep(width * 0.2,width * 0.9,distanceToLine);
            vec2 fade = 1.0 - smoothstep(vec2(0.2),vec2(0.65),width);
            gl_FragColor = vec4(lineColor,max(line.x * fade.x,line.y * fade.y) * 0.78);
            #include <colorspace_fragment>
          }
        `
      }));
      this.grid.name = 'factory-floor-grid';
      this.grid.position.y = 0.001;
      this.ground.add(this.grid);
      this.world.add(this.ground);
      this.scene.add(this.light,this.world);
    }
    updateBounds(bounds){
      this.ground.position.set((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);
      this.ground.scale.set(Math.max(10,bounds.maxX - bounds.minX + 8), 1, Math.max(10,bounds.maxZ - bounds.minZ + 8));
    }
    setGridSpacing(meters){ this.grid.material.uniforms.spacing.value = meters; }
    setGroundTexture(texture){ this.material.map = texture; this.material.needsUpdate = true; }
    dispose(){ this.ground.geometry.dispose(); this.material.dispose(); this.grid.material.dispose(); this.scene.clear(); }
  }
  view3d.SceneManager = SceneManager;
})(window);
