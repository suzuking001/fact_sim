(function(root){
  'use strict';
  const world = root.FactSim3D;
  const visibleLimit = 4;
  const duration = 480;

  class WorkerCargo3D {
    constructor(scene,entries,colors){
      const T = world.THREE;
      this.scene = scene; this.colors = colors; this.parcels = new Map();
      this.workers = new Set([...entries.values()].filter(entry => entry.appearance === 'worker'));
      this.geometry = new T.BoxGeometry(1,1,1);
      this.cardboard = new T.MeshLambertMaterial({color:'#bc8952',emissive:'#20150b'});
      this.tape = new T.MeshLambertMaterial({color:'#d7ae75'});
      this.fromPoint = new T.Vector3(); this.toPoint = new T.Vector3();
      this.facingPoint = new T.Vector3(); this.partnerPoint = new T.Vector3();
    }
    beforeUpdate(works,entries){
      const pickups = new Map();
      for(const work of works){
        for(const id of (work.contents || []).slice(0,visibleLimit)){
          const entry = entries.get(id);
          if(entry && !this.parcels.has(id)) pickups.set(id,entry.mesh.getWorldPosition(new world.THREE.Vector3()));
        }
      }
      return pickups;
    }
    create(id){
      const T = world.THREE;
      const mesh = new T.Group(); mesh.name = 'worker-cargo:' + id;
      const box = new T.Mesh(this.geometry,this.cardboard);
      mesh.add(box);
      const tape = new T.Mesh(this.geometry,this.tape);
      tape.scale.set(0.21,0.008,1.005); tape.position.y = 0.5;
      mesh.add(tape); this.scene.add(mesh);
      return {mesh,box,position:new T.Vector3(),grip:new T.Vector3(),placed:false,owner:null,transfer:null};
    }
    update(entries,now,animate,pickups){
      const owners = new Map(), workers = new Set();
      for(const entry of entries.values()){
        if(entry.appearance !== 'worker') continue;
        workers.add(entry);
        const contents = (entry.work.contents || []).slice(0,visibleLimit);
        contents.forEach((id,index) => owners.set(id,{entry,index,count:contents.length}));
      }
      for(const [id,owner] of owners){
        let parcel = this.parcels.get(id);
        if(!parcel){
          parcel = this.create(id);
          this.parcels.set(id,parcel);
        }
        const previous = parcel.owner;
        if(previous?.entry !== owner.entry){
          const origin = parcel.placed ? parcel.position.clone() : pickups.get(id);
          const start = now + owner.index * 30;
          const from = previous && workers.has(previous.entry) ? previous : null;
          parcel.transfer = animate && (previous || pickups.has(id) || this.workers.has(owner.entry))
            ? {from,origin,start,yaw:parcel.mesh.rotation.y} : null;
        }
        else if(parcel.transfer?.from && !workers.has(parcel.transfer.from.entry)){
          parcel.transfer = {from:null,origin:parcel.position.clone(),start:now,yaw:parcel.mesh.rotation.y};
        }
        parcel.owner = owner;
        parcel.box.material = this.colors.material(this.cardboard,owner.entry.work.contentColors?.[id]);
      }
      for(const [id,parcel] of this.parcels){
        if(owners.has(id)) continue;
        if(parcel.owner && animate && workers.has(parcel.owner.entry)){
          const origin = parcel.placed ? parcel.position.clone() : null;
          parcel.transfer = {from:parcel.owner,origin,start:now + parcel.owner.index * 30,yaw:parcel.mesh.rotation.y};
        }else if(parcel.owner || !parcel.transfer){
          this.remove(id,parcel,entries);
          continue;
        }
        parcel.owner = null;
      }
      this.workers = workers;
    }
    positionAt({entry,index,count},extended,target,reach = 0.49){
      const size = count === 1 ? 0.22 : 0.182;
      const column = count === 1 || index === 2 && count === 3 ? 0 : index % 2 === 0 ? -0.098 : 0.098;
      const row = Math.floor(index / 2);
      target.set(column,extended ? 1.078 + row * 0.05 : 0.99 + size / 2 + row * 0.189,extended ? reach : 0.31);
      return entry.animator.body.localToWorld(target);
    }
    advance(parcel,free,now){
      const {from,origin,start,reach} = parcel.transfer, to = parcel.owner;
      const p = Math.max(0,Math.min(1,(now - start) / duration));
      const {fromPoint,toPoint} = this;
      if(from && p < 0.34){
        if(origin) fromPoint.copy(origin);
        else this.positionAt(from,false,fromPoint);
        this.positionAt(from,true,toPoint,reach);
        parcel.position.lerpVectors(fromPoint,toPoint,world.easeMotion(p / 0.34));
      }else if(to && p > 0.64){
        this.positionAt(to,true,fromPoint,reach);
        this.positionAt(to,false,toPoint);
        parcel.position.lerpVectors(fromPoint,toPoint,world.easeMotion((p - 0.64) / 0.36));
      }else{
        if(from) this.positionAt(from,true,fromPoint,reach);
        else {
          this.positionAt(to,true,fromPoint,reach);
          if(origin && origin.distanceToSquared(fromPoint) < 0.8 ** 2) fromPoint.copy(origin);
        }
        if(to) this.positionAt(to,true,toPoint,reach);
        else if(free) free.mesh.getWorldPosition(toPoint);
        else this.positionAt(from,true,toPoint,reach);
        const lower = from ? 0.34 : 0, upper = to ? 0.64 : 1;
        parcel.position.lerpVectors(fromPoint,toPoint,world.easeMotion((p - lower) / (upper - lower)));
      }
      return p;
    }
    setGrip(grips,owner,parcel,weight,followParcel){
      if(!owner || weight <= (grips.get(owner.entry)?.weight || 0)) return;
      const position = followParcel ? parcel.position : this.positionAt(owner,true,parcel.grip,parcel.transfer.reach);
      grips.set(owner.entry,{position,weight});
    }
    faceTransfer(worker,target){
      if(!worker || !target || worker.movedThisFrame || !worker.work.stationary || worker.displayConnectionId != null) return;
      worker.mesh.getWorldPosition(this.facingPoint);
      const dx = target.x - this.facingPoint.x, dz = this.facingPoint.z - target.z;
      const distance = Math.hypot(dx,dz);
      if(distance > 0.12 && distance < 1.4) worker.animator.root.rotation.y = Math.atan2(dx,dz);
      return distance;
    }
    facePartners(entries){
      for(const [id,{owner,transfer}] of this.parcels){
        if(!transfer) continue;
        const sender = transfer.from?.entry, receiver = owner?.entry;
        const destination = receiver || entries.get(id);
        const separation = this.faceTransfer(sender,destination?.mesh.getWorldPosition(this.partnerPoint));
        this.faceTransfer(receiver,sender ? sender.mesh.getWorldPosition(this.partnerPoint) : transfer.origin);
        if(sender && receiver && separation > 0.38) transfer.reach = Math.min(0.49,separation / 2);
      }
    }
    render(now,entries){
      this.facePartners(entries);
      const grips = new Map();
      for(const [id,parcel] of this.parcels){
        const free = entries.get(id), owner = parcel.owner, {mesh} = parcel;
        let blend = 1;
        if(parcel.transfer){
          if(!owner && !this.workers.has(parcel.transfer.from?.entry)){
            this.remove(id,parcel,entries);
            continue;
          }
          const p = this.advance(parcel,free,now);
          blend = world.easeMotion(p);
          if(p < 0.48){
            const weight = world.easeMotion(p / 0.13) * (1 - world.easeMotion((p - 0.34) / 0.14));
            this.setGrip(grips,parcel.transfer.from,parcel,weight,p <= 0.34);
          }
          if(p > 0.48 && p < 1) this.setGrip(grips,owner,parcel,world.easeMotion((p - 0.48) / 0.16),p > 0.64);
          if(p >= 1){
            parcel.transfer = null;
            if(!owner){ this.remove(id,parcel,entries); continue; }
          }
        }else this.positionAt(owner,false,parcel.position);
        if(free) free.mesh.visible = false;
        const anchor = owner || parcel.transfer?.from;
        mesh.scale.setScalar(anchor?.count === 1 ? 0.22 : 0.182);
        const yaw = anchor?.entry.animator.root.rotation.y ?? 0;
        const startYaw = parcel.transfer?.yaw ?? yaw;
        mesh.rotation.y = startYaw + Math.atan2(Math.sin(yaw - startYaw),Math.cos(yaw - startYaw)) * blend;
        mesh.position.copy(parcel.position); this.scene.worldToLocal(mesh.position);
        parcel.placed = true;
      }
      for(const worker of this.workers){
        const held = (worker.work.contents || []).filter(id => !this.parcels.get(id)?.transfer).length;
        worker.animator.holdCargo(held,grips.get(worker));
      }
    }
    remove(id,parcel,entries){
      const free = entries.get(id);
      if(free) free.mesh.visible = true;
      parcel.mesh.removeFromParent(); this.parcels.delete(id);
    }
    dispose(entries){
      for(const [id,parcel] of this.parcels) this.remove(id,parcel,entries);
      this.geometry.dispose(); this.cardboard.dispose(); this.tape.dispose();
    }
  }
  world.WorkerCargo3D = WorkerCargo3D;
})(window);
