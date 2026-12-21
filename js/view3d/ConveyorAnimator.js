(function(root){
  'use strict';
  const world = root.FactSim3D;
  const beltWidth = 0.60;
  const workHalfHeight = 0.12;

  class ConveyorAnimator {
    static makeAssets(){
      const T = world.THREE;
      return {geometry:new T.BoxGeometry(1,1,1),
        frame:new T.MeshLambertMaterial({color:'#66808e'}),
        belt:new T.MeshLambertMaterial({color:'#303942'}),
        tread:new T.MeshLambertMaterial({color:'#4f5d67'})};
    }
    constructor(scene,connection,receiver,assets,colors){
      const T = world.THREE;
      this.root = new T.Group();
      this.root.name = 'conveyor:' + connection.id;
      this.root.userData = {nodeId:receiver.nodeId,objectId:receiver.id};
      this.pose = new T.Object3D();
      this.segments = [];
      this.distance = this.length = 0;
      const {points} = connection;
      for(let index = 1; index < points.length; index++){
        const from = world.vector(points[index - 1]);
        const delta = world.vector(points[index]).sub(from);
        const length = delta.length();
        if(length < 1e-5) continue;
        const yaw = Math.atan2(delta.x,delta.z), pitch = -Math.atan2(delta.y,Math.hypot(delta.x,delta.z));
        const spacing = Math.max(0.23,length / 96);
        const treadCount = Math.ceil(length / spacing);
        this.length += length;
        this.segments.push({from,delta,length,yaw,pitch,spacing,treadCount});
      }
      const frame = colors.material(assets.frame,receiver.animation.color);
      const support = [];
      let at = 0;
      for(const segment of this.segments){
        const middle = segment.from.y + segment.delta.y / 2;
        const deck = middle - workHalfHeight - 0.065;
        const floor = world.routeFloorHeight(connection,(at + segment.length / 2) / this.length);
        if(deck > floor + 0.08) support.push({segment,height:deck - floor,offset:(floor + deck) / 2 - middle});
        at += segment.length;
      }
      const frames = this.instances(assets.geometry,frame,this.segments.length * 2 + support.length * 2);
      const belts = this.instances(assets.geometry,assets.belt,this.segments.length);
      const corners = [];
      for(let index = 1; index < this.segments.length; index++){
        const before = this.segments[index - 1], after = this.segments[index];
        if(Math.abs(before.pitch) > 0.05 || Math.abs(after.pitch) > 0.05 || Math.cos(before.yaw - after.yaw) > 0.98) continue;
        before.trimEnd = Math.min(beltWidth / 2,before.length / 3);
        after.trimStart = Math.min(beltWidth / 2,after.length / 3);
        corners.push(after);
      }
      const plates = this.instances(assets.geometry,assets.tread,corners.length);
      this.treads = this.instances(assets.geometry,assets.tread,this.segments.reduce((sum,segment) => sum + segment.treadCount,0));
      this.segments.forEach((segment,index) => {
        const start = segment.trimStart ?? 0, end = segment.trimEnd ?? 0;
        const railLength = segment.length - start - end;
        const railMid = (start + railLength / 2) / segment.length;
        this.place(belts,index,segment,0.5,0,-workHalfHeight - 0.035,beltWidth,0.07,segment.length);
        this.place(frames,2 * index,segment,railMid,-beltWidth / 2,-workHalfHeight - 0.026,0.046,0.095,railLength);
        this.place(frames,2 * index + 1,segment,railMid,beltWidth / 2,-workHalfHeight - 0.026,0.046,0.095,railLength);
      });
      for(const [index,segment] of corners.entries()) this.place(plates,index,segment,0,0,-workHalfHeight - 0.009,beltWidth,0.033,beltWidth);
      support.forEach(({segment,height,offset},index) => {
        for(const [side,leg] of [[-1,0],[1,1]]){
          this.place(frames,this.segments.length * 2 + index * 2 + leg,segment,0.5,side * 0.225,offset,0.065,height,0.065,0);
        }
      });
      this.treads.frustumCulled = false;
      this.drawTreads();
      scene.add(this.root);
    }
    instances(geometry,material,count){
      const mesh = new world.THREE.InstancedMesh(geometry,material,count);
      this.root.add(mesh);
      return mesh;
    }
    place(mesh,index,{from,delta,yaw,pitch},progress,x,y,width,height,length,tilt = pitch){
      const pose = this.pose;
      pose.position.copy(from).addScaledVector(delta,progress);
      pose.position.x += Math.cos(yaw) * x;
      pose.position.z -= Math.sin(yaw) * x;
      pose.position.y += y;
      pose.rotation.set(tilt,yaw,0,'YXZ');
      pose.scale.set(width,height,length);
      pose.updateMatrix();
      mesh.setMatrixAt(index,pose.matrix);
    }
    drawTreads(){
      let index = 0;
      for(const segment of this.segments){
        const offset = this.distance % segment.spacing;
        for(let step = 0; step < segment.treadCount; step++){
          const traveled = step * segment.spacing + offset;
          if(traveled <= (segment.trimStart ?? 0) + 0.008 || traveled >= segment.length - (segment.trimEnd ?? 0) - 0.008) continue;
          this.place(this.treads,index++,segment,traveled / segment.length,0,-workHalfHeight + 0.003,beltWidth - 0.05,0.008,0.016);
        }
      }
      this.treads.count = index;
      this.treads.instanceMatrix.needsUpdate = true;
    }
    render(work){
      const progress = work?.displayProgress;
      if(work && work.work.id === this.workId && progress > this.progress){
        this.distance += (progress - this.progress) * this.length;
        this.drawTreads();
      }
      this.workId = work?.work.id;
      this.progress = progress;
    }
    dispose(){
      this.root.removeFromParent();
      for(const mesh of this.root.children) mesh.dispose();
    }
  }
  world.ConveyorAnimator = ConveyorAnimator;
})(window);
