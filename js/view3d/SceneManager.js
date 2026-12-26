(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class SceneManager {
    constructor(pixelRatio){
      const T = view3d.THREE;
      this.scene = new T.Scene();
      this.scene.background = new T.Color('#f7f7f8');
      // Saved layouts keep their +Z convention. Three.js renders that world with Z reflected.
      this.world = new T.Group();
      this.world.scale.z = -1;
      this.light = new T.HemisphereLight('#ffffff', '#d2d5dc', 2);
      this.light.position.set(0.3,1,-0.4);
      const { grid } = root.App.__graphThemeCache;
      this.material = new T.MeshBasicMaterial({ color:'#e2e4e7' });
      this.ground = new T.Mesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI / 2), this.material);
      this.ground.name = 'factory-ground';
      this.grid = new T.Mesh(this.ground.geometry,new T.ShaderMaterial({
        uniforms:{
          lineColor:{value:new T.Color(grid.color)},
          opacityRange:{value:new T.Vector2(grid.minor,grid.major)},
          pixelRange:{value:new T.Vector2(grid.minPixels,grid.fullPixels)},
          pixelRatio:{value:pixelRatio}
        },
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
          uniform vec3 lineColor;
          uniform vec2 opacityRange;
          uniform vec2 pixelRange;
          uniform float pixelRatio;
          varying vec2 floorPosition;

          vec2 gridLines(vec2 point, vec2 metersPerPixel, float spacing){
            vec2 distanceToLine = abs(fract(point / spacing + 0.5) - 0.5) * spacing;
            return 1.0 - smoothstep(vec2(0.0),metersPerPixel,distanceToLine);
          }
          void main(){
            // Use the more foreshortened axis to keep square cells readable in perspective.
            vec2 dx = dFdx(floorPosition), dy = dFdy(floorPosition);
            vec2 footprint = max(sqrt(dx * dx + dy * dy) * pixelRatio,vec2(1e-7));
            float metersPerPixel = max(footprint.x,footprint.y);
            float spacing = exp2(2.0 * ceil(log2(metersPerPixel * pixelRange.x) * 0.5));
            float fade = smoothstep(pixelRange.x,pixelRange.y,spacing / metersPerPixel);
            // At a level change the old minor lines become the next level's majors.
            vec2 fine = gridLines(floorPosition,footprint,spacing) * opacityRange.x * fade;
            vec2 medium = gridLines(floorPosition,footprint,spacing * 4.0) * mix(opacityRange.x,opacityRange.y,fade);
            vec2 coarse = gridLines(floorPosition,footprint,spacing * 16.0) * opacityRange.y;
            vec2 lines = max(max(fine,medium),coarse);
            gl_FragColor = vec4(lineColor,max(lines.x,lines.y));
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
    setGroundTexture(texture){ this.material.map = texture; this.material.needsUpdate = true; }
    dispose(){ this.ground.geometry.dispose(); this.material.dispose(); this.grid.material.dispose(); this.scene.clear(); }
  }
  view3d.SceneManager = SceneManager;
  // world.scale.z = -1 above is the only baked-in reflection. Everything else in the app is
  // layout space (+Z, as saved). Cross the boundary with reflectZ instead of hand-negating z:
  // labels parented to the root scene and worldToLocal inputs take render space, while
  // localToWorld / getWorldPosition / raycast hits give render space. The flip is an involution,
  // so the same helper serves both directions.
  view3d.reflectZ = point => { point.z = -point.z; return point; };
})(window);
