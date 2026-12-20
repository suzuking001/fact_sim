(function(root){
  'use strict';
  const view3d = root.FactSim3D = root.FactSim3D || {};
  // Used only when bootstrapping a missing spatial layout / legacy project.
  const SCALE = 0.01;
  view3d.graphToWorldPosition = (position, height = 0) => ({
    x:(Number(position?.[0]) || 0) * SCALE,
    y:Number(height) || 0,
    z:(Number(position?.[1]) || 0) * SCALE
  });
  view3d.nodeDimensions = node => {
    return { width:node.dimensions.x * node.scale.x, depth:node.dimensions.z * node.scale.z,
      height:node.dimensions.y * node.scale.y };
  };
  view3d.nodePosition = node => {
    return { ...node.position, y:node.position.y + view3d.nodeDimensions(node).height / 2 };
  };
  view3d.vector = point => new view3d.THREE.Vector3(point.x, point.y, point.z);
})(window);
