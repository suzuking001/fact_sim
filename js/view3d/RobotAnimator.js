// Procedural six-joint robot. Its targets come from logical Work, never a loop clock.
(function(root){
  'use strict';
  const world = root.FactSim3D;
  const lerp = (a,b,t) => ({ x:a.x + (b.x - a.x) * t, y:a.y + (b.y - a.y) * t, z:a.z + (b.z - a.z) * t });
  world.robotArmDimensions = object => ({ shoulderY:Math.max(0.22, object.dimensions.y * 0.22),
    upper:Math.max(0.4, object.dimensions.y * 0.55, object.dimensions.x * 0.38),
    lower:Math.max(0.4, object.dimensions.y * 0.55, object.dimensions.x * 0.38) });
  world.robotWorkTarget = (object, work, points) => {
    const progress = Math.max(0, Math.min(1, work.operationProgress || 0));
    const transfer = world.portPosition(object);
    const arrival = points ? 0.32 : 0;
    if(progress < arrival) return { state:'LOAD', position:world.pointOnRoute(points, world.easeMotion(progress / arrival)) };
    const center = object.animation.processingPosition ? world.transformLocalPoint(object.animation.processingPosition,object) :
      { ...transfer, y:transfer.y + 0.1 * object.scale.y };
    if(progress < 0.42) return { state:'LOAD', position:lerp(transfer,center,world.easeMotion((progress - arrival) / (0.42 - arrival))) };
    if(progress > 0.82) return { state:'UNLOAD', position:lerp(center,transfer,world.easeMotion((progress - 0.82) / 0.18)) };
    const stroke = Math.sin((progress - 0.42) / 0.4 * Math.PI * 2);
    return { state:'PROCESS', position:{ ...center, y:center.y - stroke * stroke * 0.06 * object.scale.y } };
  };
  const robotColors = { paint:'#f5bb19', casting:'#d59116', graphite:'#303232', rubber:'#25272a', steel:'#a7adb1', cable:'#70767c' };
  const bevel = [[-0.5,-0.32],[-0.32,-0.5],[0.32,-0.5],[0.5,-0.32],[0.5,0.32],[0.32,0.5],[-0.32,0.5],[-0.5,0.32]];
  const flangeOffset = 0.13, gripOffset = 0.18;

  function solveArm(radius, height, upper, lower){
    const distance = Math.min(upper + lower - 0.0001, Math.max(Math.abs(upper - lower) + 0.0001, Math.hypot(radius,height)));
    const elbow = Math.acos(Math.max(-1,Math.min(1,(distance * distance - upper * upper - lower * lower) / (2 * upper * lower))));
    const shoulder = Math.atan2(radius,height) - Math.atan2(lower * Math.sin(elbow), upper + lower * Math.cos(elbow));
    return { shoulder, elbow };
  }

  // Beveled cross-sections describe the taper and offset of a cast housing along its axis.
  function castHousing(B, scene, sections){
    const positions = [], indices = [], count = bevel.length;
    for(const [y, width, depth, x = 0, z = 0] of sections){
      for(const [u, v] of bevel) positions.push(x + u * width, y, z + v * depth);
    }
    for(let ring = 0; ring < sections.length - 1; ring++){
      for(let i = 0; i < count; i++){
        const a = ring * count + i, b = ring * count + (i + 1) % count;
        indices.push(a, b + count, a + count, a, b, b + count);
      }
    }
    for(const end of [0, sections.length - 1]){
      const cap = positions.length / 3;
      positions.push(...positions.slice(end * count * 3, (end + 1) * count * 3));
      for(let i = 1; i < count - 1; i++){
        if(end === 0) indices.push(cap, cap + i + 1, cap + i);
        else indices.push(cap, cap + i, cap + i + 1);
      }
    }
    const mesh = new B.Mesh('casting', scene), geometry = new B.VertexData();
    geometry.positions = positions; geometry.indices = indices; geometry.normals = [];
    geometry.uvs = new Float32Array(positions.length / 3 * 2);
    B.VertexData.ComputeNormals(positions, indices, geometry.normals);
    geometry.applyToMesh(mesh);
    return mesh;
  }

  // Merge each rigid assembly into one vertex-colored mesh before instancing it.
  function buildAssembly(B, scene, name, build, detailed){
    const meshes = [];
    const paint = (mesh, color, position = [0,0,0], across = false) => {
      mesh.position.copyFromFloats(...position);
      if(across) mesh.rotation.z = Math.PI / 2;
      const tint = B.Color3.FromHexString(robotColors[color]);
      const colors = new Float32Array(mesh.getTotalVertices() * 4);
      const rgba = [tint.r,tint.g,tint.b,1];
      for(let i = 0; i < colors.length; i += 4) colors.set(rgba, i);
      mesh.setVerticesData(B.VertexBuffer.ColorKind, colors);
      meshes.push(mesh);
    };
    const box = (size, position, color) => {
      const [width,height,depth] = size;
      paint(B.MeshBuilder.CreateBox('hardware', { width,height,depth }, scene), color, position);
    };
    const cylinder = (diameter, height, position, color, across = false, tessellation = 12) => {
      paint(B.MeshBuilder.CreateCylinder('joint', { diameter,height,tessellation:detailed ? tessellation : Math.min(tessellation,8) }, scene), color, position, across);
    };
    const casting = (sections, color) => paint(castHousing(B, scene, sections), color);
    const cable = points => {
      const path = B.Curve3.CreateCatmullRomSpline(points.map(point => B.Vector3.FromArray(point)), 3).getPoints();
      paint(B.MeshBuilder.CreateTube('dress-pack', { path, radius:0.017, tessellation:6 }, scene), 'cable');
    };
    const bolts = (x, y, radius) => {
      for(let i = 0; i < 6; i++){
        const angle = i * Math.PI / 3;
        cylinder(0.026,0.012,[x,y + radius * Math.cos(angle),radius * Math.sin(angle)],'steel',true,6);
      }
    };
    build({ box,cylinder,casting,cable,bolts,detailed });
    const mesh = B.Mesh.MergeMeshes(meshes);
    mesh.name = name + '-prototype';
    return mesh;
  }

  class RobotAnimator {
    constructor(scene, parent, object, materials, parts){
      const B = root.BABYLON, dimensions = world.robotArmDimensions(object);
      this.dimensions = dimensions; this.state = 'IDLE'; this.workId = null; this.nodeId = object.nodeId;
      this.root = new B.TransformNode('robot:' + object.id, scene); this.root.parent = parent;
      const pivot = (name, parent, y = 0) => {
        const node = new B.TransformNode('robot-' + name + ':' + object.id, scene); node.parent = parent; node.position.y = y; return node;
      };
      const size = Math.max(0.55, Math.min(1.5, Math.min(dimensions.upper, dimensions.lower) / 0.72));
      this.size = size;
      const height = dimensions.shoulderY / size, upper = dimensions.upper / size, lower = dimensions.lower / size;
      const assembly = (name, parent, span, build) => {
        const key = JSON.stringify([name, span]);
        let shared = parts.get(key);
        if(!shared){
          const source = buildAssembly(B, scene, name, build, true);
          const distant = buildAssembly(B, scene, name + '-distant', build, false);
          source.material = materials.robot; source.isVisible = false; source.isPickable = false;
          distant.material = materials.robot; distant.isVisible = false; distant.isPickable = false;
          source.addLODLevel(5.5, distant);
          shared = { source, distant, count:0 };
          parts.set(key, shared);
        }
        const mesh = shared.source.createInstance(name);
        mesh.parent = parent; mesh.scaling.setAll(size); mesh.isPickable = true;
        mesh.metadata = { objectId:object.id, nodeId:object.nodeId };
        shared.count++;
        mesh.onDisposeObservable.addOnce(() => {
          if(--shared.count > 0) return;
          parts.delete(key);
          shared.source.removeLODLevel(shared.distant);
          shared.distant.dispose();
          shared.source.dispose();
        });
      };
      assembly('robot-base', this.root, 0, ({ casting,cylinder,detailed }) => {
        casting([[0,0.69,0.64],[0.031,0.69,0.64],[0.065,0.53,0.49],[0.105,0.49,0.47]],'graphite');
        cylinder(0.48,0.038,[0,0.118,0],'rubber',false,16);
        if(detailed){
          for(const x of [-0.258,0.258]) for(const z of [-0.235,0.235]) cylinder(0.043,0.019,[x,0.04,z],'steel',false,6);
        }
      });
      this.statusLamp = B.MeshBuilder.CreateBox('robot-status', { width:0.095 * size,height:0.048 * size,depth:0.025 * size }, scene);
      this.statusLamp.parent = this.root; this.statusLamp.position.set(0,0.055 * size,-0.306 * size);
      this.statusLamp.metadata = { objectId:object.id, nodeId:object.nodeId };

      this.base = pivot('base-yaw', this.root);
      assembly('robot-turret', this.base, height, ({ casting,box,cylinder,detailed }) => {
        casting([[0.126,0.48,0.49],[0.159,0.52,0.5],[Math.max(0.174,height - 0.037),0.39,0.44,0.02,-0.03],
          [height + 0.105,0.26,0.28,0.06,-0.045],[height + 0.135,0.22,0.22,0.06,-0.045]],'paint');
        cylinder(0.205,0.127,[0.184,height,-0.005],'graphite',true);
        if(detailed){
          box([0.16,0.105,0.088],[0.03,0.192,-0.236],'graphite');
          cylinder(0.15,0.027,[0.258,height,-0.005],'steel',true);
        }
      });
      this.shoulder = pivot('shoulder',this.base,dimensions.shoulderY);
      assembly('robot-upper-arm', this.shoulder, upper, ({ box,casting,cylinder,cable,bolts,detailed }) => {
        casting([[-0.115,0.21,0.19,-0.065],[-0.045,0.265,0.27,-0.065],[0.13,0.224,0.24,-0.065],
          [upper * 0.7,0.154,0.172,-0.045,-0.023],[upper + 0.032,0.171,0.194,-0.04],[upper + 0.09,0.14,0.142,-0.04]],'paint');
        cylinder(0.245,0.046,[-0.198,0,0],'casting',true,16);
        cylinder(0.194,0.018,[-0.226,0,0],'graphite',true,16);
        if(detailed){
          cylinder(0.145,0.022,[-0.239,0,0],'paint',true,16);
          bolts(-0.252,0,0.084);
          cable([[-0.157,0.028,0.114],[-0.174,0.18,0.116],[-0.128,upper * 0.62,0.071],[-0.121,upper - 0.035,0.094]]);
          box([0.052,0.04,0.063],[-0.154,0.168,0.105],'casting');
          box([0.048,0.034,0.048],[-0.117,upper * 0.62,0.065],'casting');
        }
      });
      this.elbow = pivot('elbow',this.shoulder,dimensions.upper);
      assembly('robot-forearm', this.elbow, lower, ({ casting,box,cylinder,cable,detailed }) => {
        casting([[-0.091,0.218,0.195,0.009],[-0.045,0.265,0.264,0.015],[0.10,0.24,0.236,0.015],
          [lower * 0.54,0.145,0.153],[lower - 0.118,0.102,0.108],[lower - 0.08,0.109,0.11]],'paint');
        cylinder(0.205,0.049,[0.156,0,0],'casting',true,16);
        cylinder(0.16,0.022,[0.187,0,0],'graphite',true,16);
        if(detailed){
          cylinder(0.116,0.024,[0.207,0,0],'paint',true);
          box([0.101,0.075,0.096],[0.007,0.096,-0.125],'rubber');
          cable([[-0.118,-0.046,0.07],[-0.182,0.03,0.106],[-0.154,0.14,0.091],[-0.079,0.198,0.077]]);
          box([0.051,0.037,0.038],[-0.075,0.198,0.078],'graphite');
        }
      });
      this.roll = pivot('forearm-roll',this.elbow,dimensions.lower);
      assembly('robot-roll-collar', this.roll, 0, ({ cylinder,detailed }) => {
        cylinder(0.128,0.058,[0,-0.057,0],'rubber');
        if(detailed) cylinder(0.139,0.019,[0,-0.031,0],'steel',false,16);
      });
      this.wrist = pivot('wrist-pitch',this.roll);
      assembly('robot-wrist-housing', this.wrist, 0, ({ casting,cylinder }) => {
        casting([[-0.049,0.109,0.106],[-0.017,0.142,0.134],[0.039,0.138,0.128],[0.10,0.105,0.102]],'paint');
        for(const x of [-0.073,0.073]) cylinder(0.09,0.026,[x,0,0],'casting',true);
        cylinder(0.113,0.034,[0,flangeOffset - 0.017,0],'steel');
      });
      this.flange = pivot('tool-yaw',this.wrist,flangeOffset * size);
      this.tool = pivot('grip-center',this.flange,gripOffset * size);
      assembly('robot-gripper', this.flange, 0, ({ box,cylinder,detailed }) => {
        cylinder(0.135,0.024,[0,0.012,0],'graphite',false,16);
        cylinder(0.099,0.028,[0,0.037,0],'steel');
        box([0.285,0.065,0.108],[0,0.077,0],'graphite');
        for(const x of [-0.143,0.143]){
          box([0.034,0.135,0.061],[x,0.165,0],'steel');
          if(detailed) box([0.042,0.046,0.071],[x * 0.92,0.218,0],'rubber');
        }
      });
      this.joints = [this.base,this.shoulder,this.elbow,this.roll,this.wrist,this.flange];
    }
    aim(position, state, workId){
      const B = root.BABYLON;
      const target = B.Vector3.TransformCoordinates(world.vector(position), B.Matrix.Invert(this.root.computeWorldMatrix(true)));
      const { upper:a, lower:b, shoulderY } = this.dimensions;
      const radius = Math.hypot(target.x,target.z), height = target.y - shoulderY;
      const reach = (flangeOffset + gripOffset) * this.size;
      const extended = solveArm(radius,height,a,b + reach);
      const bend = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, Math.PI - extended.shoulder - extended.elbow));
      // Fold the flange-to-grip offset into the IK link. Limit the bend so the hand stays beyond the forearm.
      const along = b + reach * Math.cos(bend), across = reach * Math.sin(bend);
      const pose = solveArm(radius,height,a,Math.hypot(along,across));
      // At the shared transfer axis there is no unique yaw. Keep the approach direction.
      if(radius > 0.0001) this.base.rotation.y = Math.atan2(target.x,target.z);
      this.shoulder.rotation.x = pose.shoulder; this.elbow.rotation.x = pose.elbow - Math.atan2(across,along);
      this.wrist.rotation.x = bend; this.roll.rotation.y = 0; this.flange.rotation.y = -this.base.rotation.y;
      this.state = state; this.workId = workId; this.tool.computeWorldMatrix(true);
      return B.Vector3.Distance(this.tool.getAbsolutePosition(), world.vector(position)) < 0.025;
    }
    updateMetadata(object){
      if(this.nodeId === object.nodeId) return;
      this.nodeId = object.nodeId;
      for(const mesh of this.root.getChildMeshes()) if(mesh.metadata) mesh.metadata.nodeId = object.nodeId;
    }
    setSelected(selected){
      if(!selected){
        this.selectionRing?.dispose(); this.selectionRing = null;
        return;
      }
      if(this.selectionRing) return;
      const B = root.BABYLON, radius = this.size * 0.456;
      const points = Array.from({ length:33 }, (_, i) => {
        const angle = i * Math.PI / 16;
        return new B.Vector3(radius * Math.cos(angle),0.013,radius * Math.sin(angle));
      });
      this.selectionRing = B.MeshBuilder.CreateLines('robot-selection', { points }, this.root.getScene());
      this.selectionRing.parent = this.root; this.selectionRing.isPickable = false;
      this.selectionRing.color = B.Color3.FromHexString('#454d57');
    }
    dispose(){ this.root.dispose(); }
  }
  world.RobotAnimator = RobotAnimator;
})(window);
