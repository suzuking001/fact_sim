(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class ConnectionRenderer3D {
    constructor(scene){
      const T = view3d.THREE;
      this.mesh = new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({ color:'#888e99' }));
      this.mesh.name = 'factory-connections';
      this.signature = '';
      scene.add(this.mesh);
    }
    update(connections){
      const signature = JSON.stringify(connections.map(connection => connection.points));
      if(signature === this.signature) return;
      this.signature = signature;
      const positions = [];
      for(const {points} of connections){
        for(let i = 1; i < points.length; i++){
          const from = points[i - 1], to = points[i];
          positions.push(from.x,from.y,from.z,to.x,to.y,to.z);
        }
      }
      const T = view3d.THREE, geometry = new T.BufferGeometry();
      geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      this.mesh.geometry.dispose();
      this.mesh.geometry = geometry;
    }
    setEnabled(enabled){ this.mesh.visible = !!enabled; }
    dispose(){ this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
  }
  view3d.ConnectionRenderer3D = ConnectionRenderer3D;
})(window);
