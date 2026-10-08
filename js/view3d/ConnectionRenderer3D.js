(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  class ConnectionRenderer3D {
    constructor(scene){ this.scene = scene; this.mesh = null; this.entries = new Map(); this.signature = ''; this.enabled = true; }
    update(connections){
      const signature = JSON.stringify(connections);
      if(signature === this.signature) return;
      this.signature = signature; this.disposeMeshes();
      if(!connections.length) return;
      const B = root.BABYLON;
      for(const link of connections){
        const mesh = B.MeshBuilder.CreateLines('connection:' + link.id, { points:link.points.map(view3d.vector) }, this.scene);
        mesh.color = B.Color3.FromHexString('#888e99'); mesh.intersectionThreshold = 0.15;
        mesh.metadata = { connectionId:link.id }; mesh.setEnabled(this.enabled);
        this.entries.set(link.id, mesh); this.mesh ||= mesh;
      }
    }
    setEnabled(enabled){ this.enabled = !!enabled; for(const mesh of this.entries.values()) mesh.setEnabled(this.enabled); }
    disposeMeshes(){ for(const mesh of this.entries.values()) mesh.dispose(); this.entries.clear(); this.mesh = null; }
    dispose(){ this.disposeMeshes(); }
  }
  view3d.ConnectionRenderer3D = ConnectionRenderer3D;
})(window);
