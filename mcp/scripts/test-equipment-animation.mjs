import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FactSimRuntime } from '../dist/fact-sim-runtime.js';

const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const reportPath = 'artifacts/view3d/equipment-animation.json';
const runtime=new FactSimRuntime({repoRoot,preferredPort:0});
const report={date:new Date().toISOString(),checks:[],pageErrors:[],consoleErrors:[]};
await fs.mkdir(path.dirname(path.join(repoRoot,reportPath)),{recursive:true});
const check=async(name,fn)=>{console.log('Checking: '+name);try{const detail=await fn();report.checks.push({name,ok:true,detail});}catch(error){report.checks.push({name,ok:false,error:error.stack});throw error;}};
try{
  const page=await runtime.ensureReady();page.on('pageerror',error=>report.pageErrors.push(error.message));
  page.on('console',message=>{
    const text=message.text();
    // Chromium emits this driver message when Playwright reads back a WebGL screenshot.
    if(/\]GL Driver Message .*GPU stall due to ReadPixels/.test(text))return;
    if(['warning','error'].includes(message.type()))report.consoleErrors.push(text);
  });
  await runtime.reloadPage();await runtime.loadExample('simple');await runtime.stopSimulation();await page.setViewportSize({width:1440,height:1000});
  await page.evaluate(()=>{ App.setSidebarHidden(false, { persist:false }); document.body.classList.add('landing-hidden','timeline-hidden'); });
  await page.locator('#visualizationTab3D').click();await page.waitForFunction(()=>App.view3d.viewer?.active);
  await check('legacy equipment AGVs migrate to work-only transport and entity AGVs stay available',async()=>{
    assert.equal(await page.locator('#view3dAnimation option[value="agv"]').count(),0);
    assert.equal(await page.locator('#view3dEntityAnimation option[value="agv"]').count(),1);
    const result=await page.evaluate(()=>{
      const store=App.factoryLayout3D, data=store.getData(),viewer=App.view3d.viewer;
      const machine=store.objectForNode(App.graph._nodes[1].id), source=store.objectForNode(App.graph._nodes[0].id);
      const imported=App.serializeGraphDataForSave();
      imported.extra.factory3d.objects.forEach(object=>object.animation={});
      imported.extra.factory3d.routes[0].transport='agv';
      App.applyGraphData(imported,{source:'file'});const migrated=store.ensure();viewer.update(App.getVisualizationState());
      return {machine:machine.animation.type,source:source.animation.type,robots:viewer.animations.robots.size,
        joints:viewer.animations.robots.get(machine.id).joints.length,allRoutesDirect:migrated.routes.every(route=>route.transport==='direct'),
        allMachinesRobot:migrated.objects.filter(object=>object.equipmentType==='machine').every(object=>object.animation.type==='robot'),
        explicit:store.normalize({...machine,animation:{type:'agv'}}).animation.type,
        legacy:store.normalize({...machine,equipmentType:'agv',animation:{type:'none'}}).animation.type,
        overrides:store.normalize({...machine,animation:{type:'none'}}).animation.type};
    });
    assert.equal(result.machine,'robot');assert.equal(result.source,'none');assert.equal(result.robots,2);assert.equal(result.joints,6);
    assert.equal(result.allRoutesDirect,true);assert.equal(result.allMachinesRobot,true);
    assert.equal(result.explicit,'direct');assert.equal(result.legacy,'direct');assert.equal(result.overrides,'none');return result;
  });
  await check('robot castings share geometry and use lighter meshes in the overview', async () => {
    const result = await page.evaluate(() => {
      const viewer = App.view3d.viewer, T = FactSim3D.THREE;
      const [first,second] = viewer.animations.robots.values();
      const arm = first.assemblies.find(part => part.mesh.name === 'robot-upper-arm');
      const base = first.assemblies.find(part => part.mesh.name === 'robot-base');
      const otherBase = second.assemblies.find(part => part.mesh.name === 'robot-base');
      const center = first.root.getWorldPosition(new T.Vector3());
      viewer.animations.prepare({ fov:45,position:center.clone().add(new T.Vector3(0,0,1)) },700);
      const close = arm.mesh.geometry === arm.shared.detail;
      viewer.animations.prepare({ fov:45,position:center.clone().add(new T.Vector3(0,0,20)) },700);
      const distant = arm.mesh.geometry === arm.shared.distant;
      const original = viewer.state;
      viewer.update({ ...original,selectedNodeIds:[first.object.nodeId] });
      const entry = viewer.nodes.entries.get(first.object.id);
      const selectedAtBase = !!first.selectionRing && !entry.mesh.visible;
      viewer.update(original);
      return { shared:base.shared.detail === otherBase.shared.detail,pickable:arm.mesh.isMesh && entry.parent.userData.objectId === first.object.id,
        selectedAtBase,colored:arm.shared.detail.hasAttribute('color'),close,distant,
        detailVertices:arm.shared.detail.attributes.position.count,distantVertices:arm.shared.distant.attributes.position.count };
    });
    assert.ok(result.shared && result.pickable && result.selectedAtBase && result.colored && result.close && result.distant);
    assert.ok(result.distantVertices < result.detailVertices);
    return result;
  });
  // Controlled replay snapshots verify the boundaries without changing Core or Entities.
  await page.evaluate(()=>{
    window.animationBaseline=JSON.stringify(App.serializeGraphDataForSave());
    window.animationLogical=App.visualization.getLogicalState();window.animationObject=App.factoryLayout3D.objectForNode(App.graph._nodes[1].id);
    window.animationState=App.spatialBinding.bind(animationLogical);App.view3d.viewer.options.getState=()=>animationState;
    window.showAnimationState=works=>{
      animationState=App.spatialBinding.bind({...animationLogical,time:10,running:true,works});
      const viewer=App.view3d.viewer;viewer.update(animationState);viewer.works.render(performance.now()+100);viewer.animations.render();
    };
  });
  await check('work follows both connections and crosses the space between their ports',async()=>{
    const result=await page.evaluate(()=>{
      const viewer=App.view3d.viewer,base=animationState;
      const before={id:'before',points:[{x:0,y:0,z:0},{x:2,y:0,z:0}]};
      const after={id:'after',points:[{x:3,y:0,z:1},{x:5,y:0,z:1},{x:5,y:0,z:3}]};
      const work={id:'handoff',nodeId:2,progress:.7,operationProgress:.7,connectionId:before.id,
        routeSignature:before.id,position:{x:1.4,y:0,z:0}};
      const next={...work,nodeId:3,from:2,progress:.6,operationProgress:.6,connectionId:after.id,
        routeSignature:after.id,position:{x:5,y:0,z:1.4}};
      const start=performance.now();
      const update=(row,ms)=>viewer.update({...base,time:base.time+ms,connections:[before,after],works:[row],running:true},start+ms);
      const frame=ms=>{
        viewer.works.render(start+ms);
        return viewer.works.entries.get(work.id).mesh.position.toArray();
      };
      update(work,0);
      const initial=frame(80);
      update(next,100);
      const first=frame(100),oldPort=frame(130),middle=frame(145);
      // Another logical sample can arrive before the intermediate pose reaches the new port.
      update(next,150);
      const newPort=frame(165),bend=frame(100+100*(.65+.35*5/6)),final=frame(200);
      viewer.update(base);
      return {initial,first,oldPort,middle,newPort,bend,final};
    });
    assert.deepEqual(result.first,result.initial);
    const close=(point,expected)=>assert.ok(Math.hypot(...point.map((v,i)=>v-expected[i]))<1e-7,JSON.stringify(result));
    close(result.oldPort,[2,0,0]);
    close(result.middle,[2+3/7,0,3/7]);
    close(result.newPort,[3,0,1]);
    close(result.bend,[5,0,1]);
    close(result.final,[5,0,1.4]);
    return result;
  });
  await check('robot LOAD / PROCESS / UNLOAD follows real progress and keeps the Work ID',async()=>{
    const result=await page.evaluate(()=>{
      const object=animationObject,viewer=App.view3d.viewer,robot=viewer.animations.robots.get(object.id),T=FactSim3D.THREE,rows=[];
      const gripper=robot.assemblies.find(part=>part.mesh.name==='robot-gripper');
      const forearm=robot.assemblies.find(part=>part.mesh.name==='robot-forearm');
      const wrist=robot.assemblies.find(part=>part.mesh.name==='robot-wrist-housing');
      const flangeGap=robot.flange.position.y/robot.size-wrist.shared.detail.boundingBox.max.y;
      const handClearance=()=>{
        forearm.mesh.updateWorldMatrix(true,false);
        gripper.mesh.updateWorldMatrix(true,false);
        const handToArm=forearm.mesh.matrixWorld.clone().invert().multiply(gripper.mesh.matrixWorld);
        const {min,max}=forearm.shared.detail.boundingBox;
        const positions=gripper.shared.detail.attributes.position;
        const point=new T.Vector3();
        let nearest=Infinity;
        for(let i=0;i<positions.count;i++){
          const {x,y,z}=point.fromBufferAttribute(positions,i).applyMatrix4(handToArm);
          nearest=Math.min(nearest,Math.max(min.x-x,x-max.x,min.y-y,y-max.y,min.z-z,z-max.z));
        }
        return nearest;
      };
      const idleClearance=handClearance();
      for(const progress of [0.05,0.42,0.92]){
        showAnimationState([{id:'robot-probe',nodeId:object.nodeId,from:object.nodeId,to:object.nodeId,connectionId:null,stationary:true,
          processing:true,signal:false,operation:'process',operationId:'probe-operation',operationProgress:progress,progress:1,slot:0}]);
        const entry=viewer.works.entries.get('robot-probe');
        rows.push({state:robot.state,id:robot.workId,parent:entry.mesh.parent===robot.tool,distance:entry.mesh.getWorldPosition(new T.Vector3()).distanceTo(robot.tool.getWorldPosition(new T.Vector3())),
          clearance:handClearance(),pose:robot.joints.map(joint=>joint.rotation.toArray().slice(0,3))});
      }
      return {rows,flangeGap,idleClearance,coreUnchanged:JSON.stringify(App.serializeGraphDataForSave())===animationBaseline};
    });
    assert.ok(Math.abs(result.flangeGap)<1e-6);
    assert.ok(result.idleClearance>0,JSON.stringify(result));
    assert.deepEqual(result.rows.map(row=>row.state),['LOAD','PROCESS','UNLOAD']);
    for(const [index,row] of result.rows.entries()){
      assert.equal(row.id,'robot-probe');
      assert.equal(row.parent,index > 0,JSON.stringify(row));
      assert.ok(row.clearance > 0,JSON.stringify(row));
      if(index > 0) assert.ok(row.distance < 0.025,JSON.stringify(row));
    }
    assert.notDeepEqual(result.rows[0].pose,result.rows[1].pose);assert.equal(result.coreUnchanged,true);return result;
  });
  await check('welding schedule keeps clamp, approach, weld and retract ordered inside the processing window',async()=>{
    const phases=await page.evaluate(()=>({
      phases:FactSim3D.WeldingCellAnimator.phases,intakeEnd:FactSim3D.weldingIntakeEnd
    }));
    const {clampEnd,approachEnd,weldEnd,retractEnd}=phases.phases;
    // Phase boundaries are fractions of the processing window (which starts at intakeEnd);
    // weldingIntakeEnd is absolute operation progress. They must stay strictly ordered.
    assert.ok(clampEnd > 0 && clampEnd < approachEnd && approachEnd < weldEnd && weldEnd < retractEnd && retractEnd < 1,JSON.stringify(phases));
    assert.ok(phases.intakeEnd > 0 && phases.intakeEnd < 1,JSON.stringify(phases));
    return phases;
  });
  await check('welding cell receives one mesh, clamps, welds, releases, and lets the next robot pick it up',async()=>{
    const result = await page.evaluate(()=>{
      const world = FactSim3D, T = world.THREE, viewer = App.view3d.viewer;
      const [source,jig,receiver] = animationLogical.nodes;
      const [incoming,outgoing] = [
        animationLogical.connections.find(route => route.from === source.id && route.to === jig.id),
        animationLogical.connections.find(route => route.from === jig.id && route.to === receiver.id)
      ];
      const layout = App.factoryLayout3D.getData();
      const objects = [source,jig,receiver].map((node,index) => ({
        ...layout.objects.find(object => object.nodeId === node.id),position:{x:(index - 1) * 2.3,y:0,z:0},
        animation:{type:index === 1 ? 'welding' : 'robot'},transferHeight:1.17
      }));
      const binding = new world.SpatialBinding({ensure:()=>({objects,routes:[incoming,outgoing].map(route => ({
        connectionId:route.id,transport:'direct',points:[]
      }))})});
      let time = 10;
      const show = (works,recoveries = []) => {
        const state = binding.bind({...animationLogical,time:++time,running:true,nodes:[source,jig,receiver],
          works,recoveries,connections:[incoming,outgoing]});
        const frame = performance.now();
        viewer.update(state,frame);
        viewer.works.render(frame + 100); viewer.animations.render();
      };
      const work = (node,route,p,waiting = false) => ({
        id:'welding-work',nodeId:node.id,from:route.from,to:route.to,connectionId:waiting ? null : route.id,
        incomingLink:route.id,stationary:waiting,waitingOutput:waiting,processing:!waiting,signal:false,
        progress:p,operationProgress:p,operation:'process',operationId:'weld:' + node.id,slot:0
      });
      const recovery = {
        nodeId:source.id,id:'place-on-jig',workId:'welding-work',ready:false,progress:0.045,
        outgoingConnectionId:incoming.id
      };
      show([]);
      const cell = viewer.animations.weldingCells.get(objects[1].id);
      const open = () => cell.clamps.every(({pivot}) => Math.abs(pivot.rotation.z) > 1.3);
      const closed = () => cell.clamps.every(({pivot}) => Math.abs(pivot.rotation.z) < 0.001);
      const arcsOff = () => cell.robots.every(({spark}) => !spark.visible);
      const home = cell.robots.map(({robot}) => robot.tool.getWorldPosition(new T.Vector3()));
      const transferAxis = () => new T.Vector3(objects[2].position.x - objects[0].position.x,0,
        objects[0].position.z - objects[2].position.z).normalize();
      const centeredAt = cell.root.getWorldPosition(new T.Vector3());
      const baseAxis = () => {
        const [left,right] = cell.robots.map(({robot}) => robot.root.getWorldPosition(new T.Vector3()));
        return right.sub(left).setY(0).normalize();
      };
      const acrossTransfer = Math.abs(baseAxis().dot(transferAxis())) < 1e-6;
      const sideAxis = baseAxis();
      cell.root.updateWorldMatrix(true,true);
      const vertex = new T.Vector3();
      const clearWhenParked = cell.robots.every(({robot,side}) => robot.assemblies.every(({mesh}) => {
        const positions = mesh.geometry.getAttribute('position');
        for(let index=0;index<positions.count;index++){
          vertex.fromBufferAttribute(positions,index).applyMatrix4(mesh.matrixWorld).sub(centeredAt);
          if(side * vertex.dot(sideAxis) < 0.5) return false;
        }
        return true;
      }));
      const longTorches = cell.robots.every(({robot}) => robot.tool.position.length() > 0.4 && Math.abs(robot.tool.position.z) > 0.1);
      const ready = cell.state === 'WAIT_INPUT' && open() && arcsOff() && cell.robots.length === 2 &&
        cell.robots.every(({robot}) => !!robot.root.getObjectByName('robot-torch'));
      show([work(source,incoming,1,true)]);
      const previousPiece = viewer.works.entries.get('welding-work').mesh;
      const atOutput = previousPiece.getWorldPosition(new T.Vector3());
      show([work(jig,incoming,0.02)],[recovery]);
      const piece = viewer.works.entries.get('welding-work').mesh;
      const upstream = viewer.animations.robots.get(objects[0].id);
      const loading = cell.state === 'LOAD' && open() && arcsOff() && piece === previousPiece &&
        piece.parent === viewer.world && upstream.workId === null && piece.getWorldPosition(new T.Vector3()).distanceTo(atOutput) < 1e-6;
      show([work(jig,incoming,0.29)],[recovery]);
      const closing = cell.state === 'CLAMP' && !closed() && arcsOff();
      show([work(jig,incoming,0.34)],[recovery]);
      const seat = piece.getWorldPosition(new T.Vector3());
      const diagnostics = {seat:seat.toArray(),seated:cell.state,returnProgress:upstream.returnMotion?.progress,
        clamps:cell.clamps.map(({pivot}) => pivot.rotation.z)};
      const centered = closed() && piece.parent === viewer.world && seat.distanceTo(new T.Vector3(0,1.17,0)) < 1e-6;
      show([work(jig,incoming,0.56)],[recovery]);
      const torchPositions = cell.robots.map(({robot}) => robot.tool.getWorldPosition(new T.Vector3()));
      const welding = cell.state === 'PROCESS' && closed() && cell.robots.every(({spark}) => spark.visible);
      diagnostics.stage = cell.state; diagnostics.sparks = cell.robots.map(({spark}) => spark.visible);
      show([work(jig,incoming,0.68)],[recovery]);
      const sweeping = cell.robots.every(({robot},index) => robot.tool.getWorldPosition(new T.Vector3()).distanceTo(torchPositions[index]) > 0.025);
      const fixed = piece.getWorldPosition(new T.Vector3()).distanceTo(seat) < 1e-6;
      show([work(jig,incoming,0.76)],[recovery]);
      const retracting = cell.state === 'PROCESS' && closed() && arcsOff();
      show([work(jig,incoming,0.94)],[recovery]);
      const unclamping = cell.state === 'UNCLAMP' && !closed() && arcsOff();
      show([work(jig,incoming,1,true)],[recovery]);
      const waiting = cell.state === 'WAIT_OUTPUT' && open() && cell.robots.every(({robot,spark},index) =>
        !spark.visible && robot.tool.getWorldPosition(new T.Vector3()).distanceTo(home[index]) < 1e-6);
      show([work(receiver,outgoing,0.12)]);
      const picking = cell.state === 'UNLOAD' && open() && piece.getWorldPosition(new T.Vector3()).distanceTo(seat) < 0.025;
      diagnostics.picking = [cell.state,piece.getWorldPosition(new T.Vector3()).toArray()];
      show([work(receiver,outgoing,0.28)]);
      const downstream = viewer.animations.robots.get(objects[2].id);
      const picked = cell.state === 'WAIT_INPUT' && piece.parent === downstream.tool && viewer.works.entries.get('welding-work').mesh === piece;
      show([]);
      const clears = cell.state === 'WAIT_INPUT' && open() && !viewer.works.entries.has('welding-work');
      show([work(jig,incoming,0.02)]);
      const fallbackMesh = viewer.works.entries.get('welding-work').mesh;
      const loadsWithoutRecovery = cell.state === 'LOAD' && fallbackMesh.parent === viewer.world &&
        fallbackMesh.getWorldPosition(new T.Vector3()).distanceTo(seat) < 1e-6;
      show([work(jig,incoming,0.34)]);
      const releasesWithoutRecovery = closed() && fallbackMesh.parent === viewer.world &&
        fallbackMesh.getWorldPosition(new T.Vector3()).distanceTo(seat) < 1e-6;
      objects[0].position.z = -1;
      objects[2].position.z = 2;
      objects[1].rotation = {x:0,y:31,z:0};
      objects[1].scale = {x:1.3,y:1,z:0.85};
      show([]);
      const tracksLayout = Math.abs(baseAxis().dot(transferAxis())) < 1e-6;
      viewer.update(animationState);
      return {ready,acrossTransfer,clearWhenParked,longTorches,tracksLayout,loading,closing,centered,welding,sweeping,fixed,retracting,unclamping,waiting,
        picking,picked,clears,loadsWithoutRecovery,releasesWithoutRecovery,diagnostics};
    });
    const {diagnostics,...checks} = result;
    assert.ok(Object.values(checks).every(Boolean),JSON.stringify(result));
    return result;
  });
  await check('adjacent robots share the same work position even without a recovery timer',async()=>{
    const result=await page.evaluate(()=>{
      const viewer=App.view3d.viewer, world=FactSim3D, T=world.THREE;
      const [,source,receiver]=animationLogical.nodes;
      const incoming=animationLogical.connections.find(link=>link.to===source.id);
      const outgoing=animationLogical.connections.find(link=>link.from===source.id && link.to===receiver.id);
      const id='immediate-handoff', now=performance.now();
      const work={id,nodeId:source.id,stationary:true,waitingOutput:true,incomingLink:incoming.id,progress:1,operationProgress:1};
      const send=(data,time,frame)=>{
        viewer.update(App.spatialBinding.bind({...animationLogical,works:[data],running:true,time:time/1000}),time);
        viewer.works.render(time+frame); viewer.animations.render();
        return viewer.works.entries.get(id);
      };
      const initial=send(work,now,100);
      const mesh=initial.mesh, before=mesh.getWorldPosition(new T.Vector3());
      const next={...work,nodeId:receiver.id,stationary:false,waitingOutput:false,connectionId:outgoing.id,
        from:source.id,to:receiver.id,processing:true,operation:'process',operationId:'new-process',operationProgress:0.1};
      const transition=send(next,now+50,0).mesh.getWorldPosition(new T.Vector3());
      viewer.works.render(now+150); viewer.animations.render();
      const midpoint=mesh.getWorldPosition(new T.Vector3());
      const end=send({...next,operationProgress:world.robotPickupEnd},now+100,100);
      const final=mesh.getWorldPosition(new T.Vector3());
      viewer.update(animationState);
      return {firstStep:before.distanceTo(transition),distance:before.distanceTo(final),
        midpoint:midpoint.distanceTo(before.clone().lerp(final,0.5)),sameWork:mesh===end.mesh};
    });
    assert.ok(result.sameWork && result.distance<1e-6 && result.firstStep<1e-6 && result.midpoint<1e-6,JSON.stringify(result));
    return result;
  });
  await check('a work first seen waiting after a zero-time process still reaches the gripper continuously',async()=>{
    const result=await page.evaluate(()=>{
      const viewer=App.view3d.viewer, world=FactSim3D, T=world.THREE;
      const [source,destination]=animationLogical.nodes;
      const link=animationLogical.connections.find(connection=>connection.from===source.id && connection.to===destination.id);
      const id='zero-time-arrival', start=performance.now();
      const work={id,nodeId:source.id,stationary:true,waitingOutput:true,progress:1,operationProgress:1};
      const snapshot=(row,offset)=>viewer.update(App.spatialBinding.bind({...animationLogical,running:true,time:20+offset/1000,works:[row]}),start+offset);
      const frame=offset=>{viewer.works.render(start+offset); viewer.animations.render();};
      snapshot(work,0); frame(40);
      const mesh=viewer.works.entries.get(id).mesh, first=mesh.getWorldPosition(new T.Vector3());
      const held={...work,nodeId:destination.id,incomingLink:link.id};
      snapshot(held,50); frame(50);
      const continuity=mesh.getWorldPosition(new T.Vector3()).distanceTo(first);
      const onApproach=mesh.parent===viewer.world;
      for(const offset of [100,150,200,250,300,350,400,450]){ snapshot(held,offset); frame(offset); }
      const robot=viewer.animations.robots.get(animationObject.id);
      const end=mesh.getWorldPosition(new T.Vector3());
      const onGripper=mesh.parent===robot.tool && end.distanceTo(robot.tool.getWorldPosition(new T.Vector3()))<0.004;
      viewer.update(animationState);
      return {continuity,onApproach,onGripper,travel:first.distanceTo(end)};
    });
    assert.ok(result.continuity<1e-6 && result.onApproach && result.onGripper && result.travel>1,JSON.stringify(result));
    return result;
  });
  await check('process ends at the blocked output and recovery returns empty to the input pose',async()=>{
    const result = await page.evaluate(()=>{
      const viewer = App.view3d.viewer, world = FactSim3D, T = world.THREE;
      const object = animationObject, id = object.nodeId;
      const dimensions = {x:2,y:1.6,z:1.6}, scale = {x:1,y:1,z:1}, rotation = {x:0,y:0,z:0};
      const previous = {...object,id:'reach:previous',nodeId:10001,position:{x:-50,y:0,z:0},animation:{type:'none'},scale,rotation,transferHeight:0.9};
      const robotObject = {...object,position:{x:0,y:0,z:0},dimensions,scale,rotation,transferHeight:0.9};
      const next = {...previous,id:'reach:next',nodeId:10002,position:{x:50,y:0,z:0}};
      const binding = new world.SpatialBinding({ensure:()=>({objects:[previous,robotObject,next],routes:[]})});
      const input = {id:10001,from:previous.nodeId,to:id,fromSlot:0};
      const output = {id:10002,from:id,to:next.nodeId,fromSlot:0};
      const logical = {...animationLogical,nodes:[previous,robotObject,next].map(node=>({id:node.nodeId,name:node.name})),connections:[input,output]};
      const work = {id:'reachable-work',nodeId:id,from:previous.nodeId,to:id,connectionId:input.id,slot:0,
        signal:false,operation:'process',operationId:'reachable-cycle',progress:0,stationary:false,processing:true};
      const recovery = {nodeId:id,id:'reachable-return',workId:work.id,connectionId:input.id,outgoingConnectionId:output.id,ready:false};
      const rows = {};
      let sequence = 0;
      let originalMesh;
      const sample = (name,works = [],recoveries = [])=>{
        const state = binding.bind({...logical,time:++sequence,running:true,works,recoveries});
        viewer.update(state,performance.now());viewer.works.render(performance.now()+100);viewer.animations.render();
        const robot = viewer.animations.robots.get(object.id);
        const entry = viewer.works.entries.get(work.id);
        if(entry && !originalMesh) originalMesh = entry.mesh;
        rows[name] = {tool:robot.tool.getWorldPosition(new T.Vector3()).toArray(),yaw:robot.base.rotation.y,
          work:entry?.mesh.getWorldPosition(new T.Vector3()).toArray() ?? null,
          holding:!!entry && entry.mesh.parent === robot.tool,sameMesh:!entry || entry.mesh === originalMesh};
        return state.nodes.find(node=>node.id === object.id).robotRange;
      };
      const range = sample('waitingInput');
      sample('accepted',[{...work,operationProgress:0}]);
      sample('approach',[{...work,operationProgress:0.1}]);
      sample('pickup',[{...work,operationProgress:0.2}]);
      sample('processingCenter',[{...work,operationProgress:0.5}]);
      sample('waitingOutput',[{...work,processing:false,stationary:true,waitingOutput:true,operationProgress:1}]);
      const received = {...work,nodeId:next.nodeId,from:id,to:next.nodeId,connectionId:output.id,operationId:'fixed-process',operationProgress:0};
      sample('placement',[received],[{...recovery,progress:0}]);
      sample('released',[{...received,operationProgress:0.1}],[{...recovery,progress:0.1}]);
      sample('recoveryCenter',[],[{...recovery,progress:0.5}]);
      sample('returned',[],[{...recovery,progress:1,ready:true}]);
      viewer.update(animationState);
      const nearby = world.robotToolRange(robotObject,{x:-0.7,y:0.9,z:0},{x:0.95,y:0.9,z:0});
      const {reach} = world.robotArmDimensions();
      const standard = viewer.animations.robots.get(object.id);
      const linkLengths = [standard.elbow,standard.roll,standard.flange,standard.tool].map(joint=>joint.position.y);
      const inclined = world.robotToolRange(robotObject,null,{x:40,y:20.9,z:0}).placement;
      const usableReach = Math.hypot(inclined.x,inclined.y - standard.dimensions.shoulderY,inclined.z);
      return {rows,range,nearby,reach,linkLengths,usableReach};
    });
    const {rows,range,nearby} = result;
    assert.equal(result.reach,2.655);
    assert.ok(Math.abs(result.linkLengths.reduce((total,length)=>total+length,0)-2.655)<1e-9);
    assert.ok(Math.abs(result.usableReach-2.655)<0.002);
    const close = (vector,point) => Math.hypot(vector[0]-point.x,vector[1]-point.y,vector[2]+point.z) < 0.004;
    const targets = {waitingInput:'waitInput',pickup:'pickup',processingCenter:'center',waitingOutput:'waitOutput',
      placement:'placement',recoveryCenter:'center',returned:'waitInput'};
    for(const [phase,target] of Object.entries(targets)) assert.ok(close(rows[phase].tool,range[target]),JSON.stringify({phase,rows,range}));
    assert.ok(range.pickup.x > -50 && range.placement.x < 50);
    assert.ok(Math.abs(range.pickup.x + range.placement.x) < 0.004);
    assert.ok(Math.abs(range.waitInput.x - range.pickup.x / 2) < 0.004);
    assert.deepEqual(range.waitOutput,range.placement);
    assert.deepEqual(range.outputPose.work,range.placement);
    assert.deepEqual(range.inputPose.work,{x:-50,y:0.9,z:0});
    assert.ok(close(rows.accepted.work,range.inputPose.work));
    assert.equal(rows.accepted.holding,false);
    for(const pose of [range.inputPose,range.outputPose]){
      assert.ok(Object.values(pose.joints).every(Number.isFinite));
    }
    assert.equal(nearby.pickup.x,-0.7);assert.equal(nearby.placement.x,0.95);
    assert.ok(nearby.pickupLift && nearby.pickupLift.y > nearby.pickup.y);
    const halfway = Object.fromEntries(['x','y','z'].map(axis=>[axis,(range.inputPose.work[axis]+range.pickup[axis])/2]));
    assert.equal(rows.approach.holding,false);
    assert.ok(close(rows.approach.work,halfway));
    for(const phase of ['pickup','processingCenter','waitingOutput']){
      assert.equal(rows[phase].holding,true);assert.equal(rows[phase].sameMesh,true);
    }
    for(const phase of ['placement','released']){
      assert.equal(rows[phase].holding,false);
      assert.equal(rows[phase].sameMesh,true);
      assert.ok(close(rows[phase].work,range.placement));
    }
    assert.equal(rows.recoveryCenter.work,null);
    const yawDistance = (a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
    assert.ok(yawDistance(rows.waitingInput.yaw,rows.waitingOutput.yaw)>3.13);
    assert.ok(yawDistance(rows.waitingInput.yaw,rows.processingCenter.yaw)>0.2);
    assert.ok(yawDistance(rows.processingCenter.yaw,rows.waitingOutput.yaw)>0.2);
    assert.ok(yawDistance(rows.returned.yaw,rows.waitingInput.yaw)<1e-6);
    return result;
  });
  await check('the first axis turns while the shoulder stays within its working posture',async()=>{
    const result=await page.evaluate(()=>{
      const world=FactSim3D,viewer=App.view3d.viewer,robot=viewer.animations.robots.get(animationObject.id);
      const object=robot.object,center=world.portPosition(object);
      const upstream={...center,x:center.x-20};
      const routes=[
        [upstream,{...center,x:center.x+20}],
        [upstream,{...center,z:center.z+20}],
        [{...upstream,y:center.y-20},{...center,x:center.x+20,y:center.y-20}]
      ];
      return routes.map(([previous,next])=>{
        const range=world.robotToolRange(object,previous,next);
        return [
          progress=>world.robotProcessPose(range,progress),
          progress=>world.robotRecoveryPose(range,progress)
        ].map(targetAt=>{
          let before,maxJointStep=0,maxToolError=0,maxStepAt=null,baseTurn=0,minShoulder=Infinity,maxShoulder=-Infinity,maxTurnTipError=0;
          for(let i=0;i<=200;i++){
            const progress=i/200,{position:target,yaw}=targetAt(progress);
            robot.aim(target,'TEST',null,yaw);
            const angles=robot.joints.flatMap(joint=>joint.rotation.toArray().slice(0,3));
            const shoulder=robot.shoulder.rotation.x * 180 / Math.PI;
            minShoulder=Math.min(minShoulder,shoulder);
            maxShoulder=Math.max(maxShoulder,shoulder);
            if(before){
              const yawStep=angles[1]-before[1];
              baseTurn+=Math.abs(Math.atan2(Math.sin(yawStep),Math.cos(yawStep)));
            }
            if(before) for(const [index,angle] of angles.entries()){
              const delta=angle-before[index];
              const step=Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)));
              if(step > maxJointStep){
                maxJointStep=step;
                maxStepAt={progress:i/200,joint:Math.floor(index/3),axis:index%3};
              }
            }
            const tip=robot.toolPosition;
            maxToolError=Math.max(maxToolError,Math.hypot(tip.x-target.x,tip.y-target.y,tip.z+target.z));
            if(progress>=0.4 && progress<=0.67){
              maxTurnTipError=Math.max(maxTurnTipError,Math.hypot(tip.x-range.center.x,tip.y-range.center.y,tip.z+range.center.z));
            }
            before=angles;
          }
          return {maxJointStep,maxToolError,maxStepAt,baseTurn,minShoulder,maxShoulder,maxTurnTipError};
        });
      });
    });
    for(const sweep of result.flat()){
      assert.ok(sweep.maxJointStep < 0.25,JSON.stringify(result));
      assert.ok(sweep.maxToolError < 0.004,JSON.stringify(result));
      assert.ok(sweep.maxTurnTipError < 0.004,JSON.stringify(result));
      assert.ok(sweep.minShoulder >= -60.01 && sweep.maxShoulder <= 80.01,JSON.stringify(result));
    }
    for(const [index,sweeps] of result.entries()){
      const expected=index===1?Math.PI/2:Math.PI;
      for(const sweep of sweeps) assert.ok(Math.abs(sweep.baseTurn-expected)<1e-5,JSON.stringify(result));
    }
    return result;
  });
  await check('an AGV entity follows a dogleg and faces its actual displacement',async()=>{
    const result=await page.evaluate(()=>{
      const viewer=App.view3d.viewer,connection=animationState.connections[0];
      window.probeConnection=connection.id;window.routeWork={id:'route-probe',nodeId:connection.to,from:connection.from,to:connection.to,
        connectionId:connection.id,stationary:false,processing:false,signal:false,operation:'transport',operationId:'trip',operationProgress:0.25,progress:0.25};
      showAnimationState([{...routeWork,animation3d:'agv'}]);
      const route=animationState.connections.find(row=>row.id===probeConnection);route.points=[{x:0,y:1.22,z:0},{x:4,y:1.22,z:0},{x:4,y:1.22,z:4}];
      const rows=[];
      for(const progress of [0.25,0.49,0.51,0.75]){
        const work=animationState.works[0];work.progress=progress;work.position=FactSim3D.pointOnRoute(route.points,progress);work.routeSignature=JSON.stringify(route.points);
        viewer.update(animationState);viewer.works.render(performance.now()+100);viewer.animations.render();
        const entry=viewer.works.entries.get('route-probe');
        const displayed=entry.mesh.getWorldPosition(new FactSim3D.THREE.Vector3());
        rows.push({parent:entry.mesh.parent===viewer.world,position:[displayed.x,displayed.y,-displayed.z],
          heading:entry.animator.root.rotation.y});
      }
      return rows;
    });
    for(const row of result){assert.equal(row.parent,true);assert.equal(row.position[1],0);}
    assert.ok(Math.abs(result[0].position[0]-2)<1e-6);assert.ok(Math.abs(result.at(-1).position[2]-2)<1e-6);
    for(let i=1;i<result.length;i++){
      const {position,heading}=result[i], previous=result[i-1].position;
      const dx=position[0]-previous[0], dz=position[2]-previous[2];
      assert.ok((dx*Math.sin(heading)+dz*Math.cos(heading))/Math.hypot(dx,dz)>0.999);
    }
    return result;
  });
  await check('a Work keeps one mesh and label through direct transfer, robot processing and departure',async()=>{
    const result=await page.evaluate(()=>{
      const viewer=App.view3d.viewer,object=animationObject,robot=viewer.animations.robots.get(object.id);
      const incoming=animationState.connections.find(row=>row.to===object.nodeId),outgoing=animationState.connections.find(row=>row.from===object.nodeId);
      const onRoute=(connection,progress)=>({...routeWork,connectionId:connection.id,from:connection.from,to:connection.to,nodeId:connection.to,progress});
      showAnimationState([onRoute(incoming,0.98)]);
      const mesh=viewer.works.entries.get('route-probe').mesh;
      const label=viewer.labels.workLabels.get('route-probe');
      const T=FactSim3D.THREE;
      const labelFollowsWork=()=>{
        viewer.labels.prepare(viewer.camera.camera,viewer.camera.radius,viewer.canvas.clientHeight);
        const current=viewer.labels.workLabels.get('route-probe');
        const position=mesh.getWorldPosition(new T.Vector3());
        return current===label && current.mesh.position.distanceTo(position.add(new T.Vector3(0,0.21,0)))<1e-6;
      };
      const followsTransfer=labelFollowsWork();
      const beforeHandoff={robot:robot.state,workId:robot.workId,free:mesh.parent===viewer.world};
      showAnimationState([{...routeWork,connectionId:null,nodeId:object.nodeId,from:object.nodeId,to:object.nodeId,
        stationary:true,processing:true,operation:'process',operationId:'handoff-process',operationProgress:0.42,progress:1},
        {...onRoute(outgoing,0.4),id:'recovery-probe',operation:'recovery',signal:true}]);
      const afterHandoff={robot:robot.state,workId:robot.workId,attached:mesh.parent===robot.tool,
        sameMesh:viewer.works.entries.get('route-probe').mesh===mesh,works:viewer.works.entries.size};
      const followsRobot=labelFollowsWork();
      animationState.running=false;viewer.update(animationState);viewer.works.render(performance.now()+100);viewer.animations.render();
      const before=robot.joints.map(joint=>joint.rotation.toArray().slice(0,3));
      for(let i=0;i<4;i++){viewer.works.render(performance.now()+1000+i*100);viewer.animations.render();}
      const frozen=JSON.stringify(before)===JSON.stringify(robot.joints.map(joint=>joint.rotation.toArray().slice(0,3)));
      showAnimationState([onRoute(outgoing,0.05)]);
      const afterDeparture={robot:robot.state,workId:robot.workId,free:mesh.parent===viewer.world,
        sameMesh:viewer.works.entries.get('route-probe').mesh===mesh};
      const followsDeparture=labelFollowsWork();
      let textureDisposed=false,materialDisposed=false;
      label.texture.addEventListener('dispose',()=>{textureDisposed=true;});
      label.mesh.material.addEventListener('dispose',()=>{materialDisposed=true;});
      showAnimationState([]);const idle=robot.state,rest=robot.joints.map(joint=>joint.rotation.toArray().slice(0,3));animationState.time+=50;viewer.update(animationState);viewer.animations.render();
      return {beforeHandoff,afterHandoff,afterDeparture,frozen,idle,idleFrozen:JSON.stringify(rest)===JSON.stringify(robot.joints.map(joint=>joint.rotation.toArray().slice(0,3))),
        followsTransfer,followsRobot,followsDeparture,labelRemoved:!viewer.labels.workLabels.has('route-probe') && !label.mesh.parent && textureDisposed && materialDisposed,
        workRemoved:!viewer.works.entries.has('route-probe'),coreUnchanged:JSON.stringify(App.serializeGraphDataForSave())===animationBaseline};
    });
    assert.deepEqual(result.beforeHandoff,{robot:'IDLE',workId:null,free:true});
    assert.deepEqual(result.afterHandoff,{robot:'PROCESS',workId:'route-probe',attached:true,sameMesh:true,works:1});
    assert.deepEqual(result.afterDeparture,{robot:'IDLE',workId:null,free:true,sameMesh:true});
    assert.ok(result.followsTransfer && result.followsRobot && result.followsDeparture && result.labelRemoved);
    assert.equal(result.frozen,true);assert.equal(result.idle,'IDLE');assert.equal(result.idleFrozen,true);
    assert.equal(result.workRemoved,true);assert.equal(result.coreUnchanged,true);return result;
  });
  await check('AGV and walking entity types drive their own floor motion and labels', async()=>{
    const result = await page.evaluate(()=>{
      const viewer = App.view3d.viewer, T = FactSim3D.THREE;
      const connection = animationState.connections.find(link => link.to === animationObject.nodeId);
      const mobile = (id,animation3d,progress) => ({
        ...routeWork,id,animation3d,from:connection.from,to:connection.to,nodeId:connection.to,
        connectionId:connection.id,progress
      });
      showAnimationState([mobile('vehicle','agv',0.12),mobile('worker','worker',0.23)]);
      const agv = viewer.works.entries.get('vehicle'), worker = viewer.works.entries.get('worker');
      const wheel = agv.animator.wheels[0].rotation.x;
      showAnimationState([mobile('vehicle','agv',0.17),mobile('worker','worker',0.33)]);
      const unassisted = agv.mesh.parent === viewer.world && worker.mesh.parent === viewer.world;
      const agvDrove = agv.animator.wheels[0].rotation.x > wheel;
      const walked = worker.animator.legs.some(({hip}) => Math.abs(hip.rotation.x) > 0.01);
      const onFloor = Math.abs(worker.mesh.position.y - FactSim3D.routeFloorHeight(connection,0.33)) < 1e-6;
      viewer.labels.prepare(viewer.camera.camera,viewer.camera.radius,viewer.canvas.clientHeight);
      const workerLabel = viewer.labels.workLabels.get('worker');
      const labelAboveHead = workerLabel.mesh.position.y - worker.mesh.getWorldPosition(new T.Vector3()).y > 1.7;
      showAnimationState([{...mobile('worker','worker',1),processing:true,stationary:true,operationProgress:0.5}]);
      const robot = viewer.animations.robots.get(animationObject.id);
      const standing = worker.animator.legs.every(({hip,knee}) => hip.rotation.x === 0 && knee.rotation.x === 0);
      const height = new T.Box3().setFromObject(worker.animator.root).getSize(new T.Vector3()).y;
      const notHeld = robot.workId === null && worker.mesh.parent === viewer.world;
      showAnimationState([]);
      return {unassisted,agvDrove,walked,onFloor,labelAboveHead,standing,notHeld,height};
    });
    const {height,...checks} = result;
    assert.ok(Object.values(checks).every(Boolean),JSON.stringify(result));
    assert.ok(Math.abs(height - 1.70) < 0.01,JSON.stringify(result));
    return result;
  });
  await check('AGVs and workers turn over successive simulation frames while staying on their route',async()=>{
    const result=await page.evaluate(()=>{
      const viewer=App.view3d.viewer, base=animationState;
      const route={id:'elbow',floorFrom:0,floorTo:0,points:[
        {x:0,y:0,z:0},{x:0,y:0,z:-1},{x:-1,y:0,z:-1}
      ]};
      const start=performance.now(), rows=[];
      for(let ms=0;ms<=400;ms+=20){
        const progress=0.45+ms/1000;
        const position=FactSim3D.pointOnRoute(route.points,progress);
        const works=['worker','agv'].map(animation3d=>({
          id:'bend-'+animation3d,animation3d,progress,operationProgress:progress,
          stationary:false,connectionId:route.id,routeSignature:route.id,position
        }));
        viewer.update({...base,time:base.time+ms/1000,connections:[route],works,running:true},start+ms);
        viewer.works.render(start+ms+20);
        const headings=works.map(({id})=>viewer.works.entries.get(id).animator.root.rotation.y);
        viewer.works.render(start+ms+20);
        rows.push(works.map(({id},i)=>{
          const entry=viewer.works.entries.get(id);
          const yaw=entry.animator.root.rotation.y;
          if(headings[i]!==yaw) throw new Error('turned twice at the same time');
          return {yaw,error:entry.mesh.position.distanceTo(FactSim3D.vector(position))};
        }));
      }
      viewer.update(base);
      return rows;
    });
    const summary=result[0].map((_,i)=>{
      const yaw=result.map(row=>row[i].yaw);
      const steps=yaw.slice(1).map((angle,k)=>Math.acos(Math.cos(angle-yaw[k])));
      return {largestTurn:Math.max(...steps),end:yaw.at(-1),error:Math.max(...result.map(row=>row[i].error))};
    });
    for(const item of summary){
      assert.ok(item.largestTurn<0.2 && Math.sin(item.end)<-0.99999 && item.error<1e-6,JSON.stringify(item));
    }
    return summary;
  });
  await check('worker faces its displacement through a turn and settles its feet before stopping', async()=>{
    const result = await page.evaluate(()=>{
      const viewer = App.view3d.viewer, T = FactSim3D.THREE;
      const route = {id:'worker-turn',floorFrom:0,floorTo:0,points:[
        {x:0,y:0,z:0},{x:4,y:0,z:0},{x:4,y:0,z:4}
      ]};
      const base = animationState;
      const start = performance.now();
      const rows = [];
      let previous;
      for(const [index,progress] of [0.37,0.48,0.505,0.56,0.7,0.9,0.997,1].entries()){
        const now = start + 50 * index;
        const position = FactSim3D.pointOnRoute(route.points,progress);
        const work = {id:'worker-turn',animation3d:'worker',stationary:false,progress,operationProgress:progress,
          position,connectionId:route.id,routeSignature:route.id};
        viewer.update({...base,time:base.time + index + 1,connections:[route],works:[work],running:true},now);
        viewer.works.render(now + 100);
        const entry = viewer.works.entries.get(work.id);
        const current = entry.mesh.getWorldPosition(new T.Vector3());
        if(previous){
          const head = entry.animator.root.getObjectByName('worker-head').getWorldPosition(new T.Vector3());
          const nose = entry.animator.root.getObjectByName('worker-nose').getWorldPosition(new T.Vector3());
          const forward = nose.sub(head).setY(0).normalize();
          const displacement = current.clone().sub(previous).setY(0).normalize();
          const soles = [];
          entry.animator.root.updateWorldMatrix(true,true);
          entry.animator.root.traverse(part => {
            if(part.name === 'worker-sole') soles.push(new T.Box3().setFromObject(part).min.y);
          });
          const lift=Math.max(...entry.animator.legs.map(leg=>leg.lift));
          rows.push({alignment:forward.dot(displacement),footHeight:Math.min(...soles),lift});
        }
        previous = current;
      }
      viewer.update(base);
      return rows;
    });
    assert.ok(result.every(row => row.alignment > 0.999 && Math.abs(row.footHeight) < 0.015),JSON.stringify(result));
    assert.ok(result.some(row=>row.lift>0.02) && result.at(-2).lift<0.004 && result.at(-1).lift===0,JSON.stringify(result));
    return result;
  });
  await check('worker faces the last approach step before turning to receive a parcel', async()=>{
    const result = await page.evaluate(()=>{
      const viewer = App.view3d.viewer, T = FactSim3D.THREE, base = animationState;
      const route = {id:'worker-approach',floorFrom:0,floorTo:0,points:[{x:0,y:0,z:0},{x:2,y:0,z:0}]};
      const next = {id:'worker-next',floorFrom:0,floorTo:0,points:[{x:2,y:0,z:0},{x:2,y:0,z:2}]};
      const worker = {id:'approaching-worker',nodeId:animationObject.nodeId,animation3d:'worker',
        progress:0.7,operationProgress:0.7,connectionId:route.id,routeSignature:route.id,position:{x:1.4,y:0,z:0}};
      const parcel = {id:'approach-parcel',stationary:true,progress:1,operationProgress:1,position:{x:2,y:1.07,z:0.7}};
      const start = performance.now();
      const update = (offset,works) => viewer.update({
        ...base,time:base.time + offset / 1000,connections:[route,next],works,running:true
      },start + offset);
      const render = offset => {
        viewer.works.render(start + offset);
        viewer.animations.render();
        viewer.works.renderCargo(start + offset);
      };
      update(0,[worker,parcel]);
      render(100);
      const entry = viewer.works.entries.get(worker.id);
      const position = () => entry.mesh.getWorldPosition(new T.Vector3());
      const forward = () => entry.animator.root.localToWorld(new T.Vector3(0,0,1)).sub(position()).setY(0).normalize();
      const alignment = before => forward().dot(position().sub(before).setY(0).normalize());
      const approachStart = position();
      update(120,[{...worker,stationary:true,connectionId:null,routeSignature:'held',contents:[parcel.id],
        progress:1,operationProgress:1,position:{x:2,y:0,z:0}}]);
      render(240);
      const approach = alignment(approachStart);
      render(360);
      const turnedAtRest = forward().dot(new T.Vector3(0,0,-1));

      const departureStart = position();
      // The first sample of a new route can already be past its first bend.
      const detour = {...next,points:[{x:2,y:0,z:0},{x:2.5,y:0,z:0},{x:2.5,y:0,z:2}]};
      viewer.update({...base,time:base.time + 0.5,running:true,connections:[detour],works:[
        {...worker,connectionId:next.id,routeSignature:next.id,contents:[parcel.id],
          progress:0.4,operationProgress:0.4,position:{x:2.5,y:0,z:0.5}}
      ]},start + 500);
      render(620);
      const departure = alignment(departureStart);
      viewer.update(base);
      return {approach,turnedAtRest,departure};
    });
    assert.ok(Object.values(result).every(value => value > 0.999),JSON.stringify(result));
    return result;
  });
  await check('entity colors reach the painted surfaces', async()=>{
    const result = await page.evaluate(()=>{
      const viewer = App.view3d.viewer, base = animationState;
      const worker = {id:'color-worker',animation3d:'worker',modelColor:'#558c5c',contents:['cargo'],
        contentColors:{cargo:'#c95852'},position:{x:0,y:0,z:0},stationary:true,progress:1,operationProgress:1};
      const entityAGV = {...worker,id:'color-agv',animation3d:'agv',contents:[],modelColor:'#8c6aad'};
      const box = {...worker,id:'color-box',animation3d:'box',contents:[],modelColor:'#dc844c'};
      const state = {...base,running:false,works:[worker,entityAGV,box]};
      viewer.update(state);
      viewer.works.renderCargo(performance.now());
      const entry = viewer.works.entries.get(worker.id);
      const colors = {
        vest:entry.animator.vest.material.color.getHexString(),
        cargo:viewer.works.cargo.parcels.get('cargo').box.material.color.getHexString(),
        entityAGV:viewer.works.entries.get(entityAGV.id).animator.chassis.material.color.getHexString(),
        box:viewer.works.entries.get(box.id).mesh.children[0].material.color.getHexString()
      };
      viewer.update({...state,works:[{...worker,modelColor:undefined},entityAGV,box]});
      colors.reset = entry.animator.vest.material === viewer.works.workerAssets.materials.vest && entry === viewer.works.entries.get(worker.id);
      viewer.update(base);
      return colors;
    });
    assert.deepEqual(result,{vest:'558c5c',cargo:'c95852',entityAGV:'8c6aad',box:'dc844c',reset:true});
    return result;
  });
  await check('worker receives, carries, passes and releases the same parcel with an exact count', async()=>{
    const result = await page.evaluate(()=>{
      const viewer = App.view3d.viewer, T = FactSim3D.THREE, base = animationState;
      const route = {id:'cargo-route',floorFrom:0,floorTo:0,points:[{x:0,y:0,z:0},{x:0,y:0,z:2}]};
      const worker = (id,contents,position = {x:0,y:0,z:0}) => ({
        id,name:id,type:'Worker',animation3d:'worker',contents,position,stationary:true,progress:1,operationProgress:1
      });
      const free = {id:'parcel',stationary:true,position:{x:0,y:1.08,z:0.55},progress:1,operationProgress:1};
      const start = performance.now();
      let now = start, sample = 0, latest;
      const update = works => {
        now = start + ++sample * 700;
        latest = {...base,time:base.time + sample,connections:[route],works,running:true};
        viewer.update(latest,now);
      };
      const render = ms => {
        // Transfer progress follows the sampled simulation clock, including speed changes.
        viewer.update({...latest,time:latest.time + ms / 1000},now + ms);
        viewer.works.render(now + ms + 100); viewer.animations.render(); viewer.works.renderCargo();
      };
      const distant = {...free,id:'distant-parcel',position:{x:0,y:1.078,z:1.3}};
      update([worker('receiver',[]),distant]); render(100);
      const origin = viewer.works.entries.get(distant.id).mesh.getWorldPosition(new T.Vector3());
      update([worker('receiver',[distant.id])]); render(0);
      const parcel = viewer.works.cargo.parcels.get(distant.id);
      const atTakeover = parcel.mesh.getWorldPosition(new T.Vector3());
      render(180);
      const between = parcel.mesh.getWorldPosition(new T.Vector3());
      render(650);
      const held = parcel.mesh.getWorldPosition(new T.Vector3());
      const continuousPickup = origin.distanceTo(atTakeover) < 1e-6 &&
        between.z > origin.z && between.z < held.z && held.distanceTo(origin) > 0.8;

      update([worker('worker-a',[]),free]); render(100);
      update([worker('worker-a',['parcel'])]); render(320);
      const cargo = viewer.works.cargo, original = cargo.parcels.get('parcel');
      const first = viewer.works.entries.get('worker-a');
      const hand = first.animator.arms[1].wrist.getWorldPosition(new T.Vector3());
      const receives = !!original.transfer && hand.distanceTo(original.position) < 0.3;
      render(580);
      const before = original.position.clone();
      const walking = {...worker('worker-a',['parcel']),stationary:false,progress:0.6,connectionId:route.id,routeSignature:route.id};
      update([walking]); render(100);
      const carries = !original.transfer && before.distanceTo(original.position) > 0.8 &&
        original.owner.entry === first && first.animator.arms[0].elbow.rotation.x < -0.2;

      update([worker('worker-a',['parcel','b','c','d','e']),worker('worker-b',[],{x:0,y:0,z:0.9})]); render(650);
      const count = viewer.labels.workLabels.get('worker-a').count;
      const visibleSlots = [...cargo.parcels.values()].map(item => item.position.toArray().map(value => value.toFixed(3)).join(','));
      const distinct = visibleSlots.length === 4 && new Set(visibleSlots).size === 4;
      update([worker('worker-a',['b','c','d','e']),worker('worker-b',['parcel'],{x:0,y:0,z:0.9})]); render(160);
      const passes = cargo.parcels.get('parcel') === original && original.transfer?.from.entry === first;
      render(620);
      const second = viewer.works.entries.get('worker-b');
      const received = original.owner.entry === second && !original.transfer;
      update([worker('worker-a',['b','c','d','e']),worker('worker-b',[],{x:0,y:0,z:0.9}),free]); render(140);
      const released = !!original.transfer && !viewer.works.entries.get('parcel').mesh.visible;
      render(590);
      const finishes = !cargo.parcels.has('parcel') && viewer.works.entries.get('parcel').mesh.visible;
      viewer.update(base); viewer.works.renderCargo(now + 700);
      return {continuousPickup,receives,carries,distinct,count,passes,received,released,finishes,cleaned:cargo.parcels.size === 0};
    });
    assert.equal(result.count,5,JSON.stringify(result));
    const {count,...checks} = result;
    assert.ok(Object.values(checks).every(Boolean),JSON.stringify(result));
    return result;
  });
  await check('removing equipment detaches its live Work before disposing the robot',async()=>{
    const result=await page.evaluate(()=>{
      showAnimationState([{id:'detach-probe',nodeId:animationObject.nodeId,from:animationObject.nodeId,to:animationObject.nodeId,
        connectionId:null,stationary:true,processing:true,signal:false,operation:'process',operationId:'detach-operation',operationProgress:0.42,progress:1,slot:0}]);
      const viewer=App.view3d.viewer,entry=viewer.works.entries.get('detach-probe'),attached=entry.mesh.parent!==viewer.world;
      animationState={...animationState,nodes:animationState.nodes.filter(object=>object.id!==animationObject.id)};
      viewer.update(animationState);viewer.works.render(performance.now()+100);viewer.animations.render();
      const retained=viewer.works.entries.get('detach-probe').mesh===entry.mesh&&entry.mesh.parent===viewer.world;
      showAnimationState([]);
      return {attached,retained,coreUnchanged:JSON.stringify(App.serializeGraphDataForSave())===animationBaseline};
    });
    assert.equal(result.attached,true);assert.equal(result.retained,true);assert.equal(result.coreUnchanged,true);return result;
  });
  await check('successive carrier legs meet exactly at the same center, including blocked transfers',async()=>{
    const sample=await page.evaluate(()=>{
      const viewer=App.view3d.viewer, store=App.factoryLayout3D;
      const [first,second]=animationLogical.connections;
      const station=store.objectForNode(first.to);
      const before=JSON.stringify(store.getData());
      const layout=structuredClone(store.getData());
      for(const object of layout.objects){
        object.animation.type='direct';
        object.ports.input={x:-6,y:2,z:1}; object.ports.output={x:4,y:1,z:-2};
      }
      const binding=new FactSim3D.SpatialBinding({ensure:()=>layout});
      const leg=(link,p)=>({id:'cycle',nodeId:link.to,from:link.from,to:link.to,connectionId:link.id,
        operation:'process',processing:true,operationProgress:p,progress:p,stationary:false});
      const frame=(work,time)=>{
        const state=binding.bind({...animationLogical,works:[work],time,running:true});
        viewer.update(state,time*1000);
        return state;
      };
      const render=ms=>{
        viewer.works.render(ms);viewer.animations.render();
        return viewer.works.entries.get('cycle').mesh.position.toArray();
      };
      const start=frame(leg(first,0.98),1);
      render(1000);
      const finish=frame(leg(second,0.02),1.05);
      const midpoint=render(1075);
      const waiting=frame({...leg(second,1),stationary:true,processing:false,connectionId:null,incomingLink:second.id},1.1);
      const stopped=render(1150);
      const center=station.position;
      const held=waiting.works[0].position;
      const delta=(p,c)=>Math.hypot(p[0]-c.x,p[2]-c.z);
      const last=start.connections[0].points.at(-1), next=finish.connections[1].points[0];
      showAnimationState([]);
      return {last,next,crossing:delta(midpoint,center),waiting:delta(stopped,held),unchanged:JSON.stringify(store.getData())===before};
    });
    assert.deepEqual(sample.last,sample.next);
    assert.ok(sample.crossing<1e-5 && sample.waiting<1e-5 && sample.unchanged);
    return sample;
  });
  await page.evaluate(()=>{App.view3d.viewer.options.getState=()=>App.getVisualizationState();App.view3d.syncActivity(true);});
  await check('live robot transfers Work and returns empty during the actual recovery timer',async()=>{
    await runtime.setPlaybackSpeed(1,false);await runtime.startSimulation();
    await page.waitForFunction(()=>[...App.view3d.viewer.animations.robots.values()].some(robot=>robot.state==='PROCESS'&&robot.workId&&App.view3d.viewer.works.entries.get(robot.workId)?.mesh.parent===robot.tool));
    const before=await page.evaluate(()=>{const viewer=App.view3d.viewer,robot=[...viewer.animations.robots.values()].find(robot=>robot.state==='PROCESS');return {id:robot.workId,progress:viewer.works.entries.get(robot.workId).work.operationProgress,pose:robot.joints.map(joint=>joint.rotation.toArray().slice(0,3))};});
    await page.waitForTimeout(140);
    const after=await page.evaluate(id=>App.view3d.viewer.works.entries.get(id)?.work.operationProgress,before.id);
    assert.ok(after>before.progress);
    await page.waitForFunction(id=>{
      const viewer=App.view3d.viewer, robot=[...viewer.animations.robots.values()][0];
      const entry=viewer.works.entries.get(id);
      return robot.state==='RECOVERY' && !robot.workId && robot.returnMotion.progress>0 &&
        entry && entry.work.nodeId!==robot.object.nodeId && entry.mesh.parent!==robot.tool;
    },before.id,{timeout:6000});
    await runtime.stopSimulation();await page.waitForFunction(()=>!App.view3d.viewer.state.running);
    await page.evaluate(() => App.view3d.fit());
    await page.waitForTimeout(220);await page.screenshot({path:path.join(repoRoot,'tmp/default-robot.png')});return {before:before.progress,after};
  });
  await check('only the AGV entity moves through a live route loaded from an older project',async()=>{
    const setup=await page.evaluate(()=>{
      App.restoreInitialGraphState();
      const store=App.factoryLayout3D, machine=store.objectForNode(App.graph._nodes[1].id);
      const connection=App.getVisualizationState().connections[0],a=connection.points[0],b=connection.points.at(-1);
      const points=[{x:a.x,y:a.y,z:a.z+2},{x:b.x,y:b.y,z:a.z+2}];
      const oldProject=App.serializeGraphDataForSave();
      oldProject.extra.factory3d.objects.find(object=>object.id===machine.id).animation={type:'agv'};
      Object.assign(oldProject.extra.factory3d.routes.find(route=>route.connectionId===connection.id),{points,transport:'agv'});
      App.applyGraphData(oldProject,{source:'file'});
      const migrated=App.getVisualizationState().connections.find(route=>route.id===connection.id);
      return {id:machine.id,transport:migrated.transport,points:migrated.points.slice(1,-1),typeId:App.entityModelForGraph(App.graph).list()[0].typeId};
    });
    assert.equal(setup.transport,'direct');assert.equal(setup.points.length,2);
    await page.locator('#view3dEquipment').selectOption(setup.id);
    assert.equal(await page.locator('#view3dAnimation').inputValue(),'direct');
    await page.locator('#view3dEntityType').selectOption(setup.typeId);
    await page.locator('#view3dEntityAnimation').selectOption('agv');
    await runtime.startSimulation();
    const frame=await page.waitForFunction(()=>{
      const viewer=App.view3d.viewer;
      const entry=[...viewer.works.entries.values()].find(item=>item.appearance==='agv' && item.displayProgress>0.35 && item.displayProgress<0.85);
      if(!entry || Math.abs(entry.animator.wheels[0].rotation.x)<0.1) return false;
      let allAGVsAreEntities=true;
      viewer.world.traverse(object=>{
        if(object.name.startsWith('agv:') && !object.parent.name.startsWith('work:')) allAGVsAreEntities=false;
      });
      return {allAGVsAreEntities,position:entry.mesh.position.toArray(),route:entry.displayConnectionId};
    },null,{timeout:8000});
    const result=await frame.jsonValue();
    await runtime.stopSimulation();
    assert.ok(result.allAGVsAreEntities && result.route != null && result.position[1]===0,JSON.stringify(result));
    return result;
  });
  await check('animation / transport controls persist and support undo / redo',async()=>{
    await page.waitForFunction(()=>App.view3d.viewer.frameId === null || App.view3d.viewer.frames > 0);
    const objectId=await page.evaluate(()=>App.factoryLayout3D.objectForNode(App.graph._nodes[2].id).id);
    await page.locator('#view3dEquipment').selectOption(objectId);
    const animation = page.locator('#view3dAnimation');
    assert.equal(await animation.inputValue(),'robot');
    await animation.selectOption('none');
    assert.equal(await page.evaluate(id=>App.view3d.viewer.animations.robots.has(id),objectId),false);
    await page.locator('[data-action="undo"]').click();
    assert.equal(await animation.inputValue(),'robot');
    await page.locator('[data-action="redo"]').click();
    assert.equal(await animation.inputValue(),'none');
    for(const type of ['conveyor','direct']){
      await animation.selectOption(type);
      const transport=await page.evaluate(id=>{
        const object=App.factoryLayout3D.object(id);
        return App.getVisualizationState().connections.find(link=>link.to===object.nodeId).transport;
      },objectId);
      assert.equal(transport,type);
    }
    const saved=await page.evaluate(()=>App.serializeGraphDataForSave());
    assert.equal(saved.extra.factory3d.objects.find(object=>object.id===objectId).animation.type,'direct');
    await page.evaluate(saved=>App.applyGraphData(saved,{source:'file'}),saved);
    await page.locator('#view3dEquipment').selectOption(objectId);
    assert.equal(await animation.inputValue(),'direct');
  });
  await check('FASTEST suspends all animation and Reset detaches stale Work',async()=>{
    await runtime.setPlaybackSpeed(undefined,true);await runtime.startSimulation();await page.waitForFunction(()=>!App.view3d.viewer.active);
    const before=await page.evaluate(()=>App.view3d.viewer.frames);await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>App.view3d.viewer.frames),before);
    await runtime.stopSimulation();await page.waitForFunction(()=>App.view3d.viewer.active&&App.view3d.viewer.state.time===simNow()/1000);
    await page.evaluate(()=>App.restoreInitialGraphState());await page.waitForFunction(()=>App.view3d.viewer.works.entries.size===0);
  });
  await check('live welding robots move and strike an arc after an upstream robot hands over the work',async()=>{
    await runtime.loadExample('simple');
    await runtime.setPlaybackSpeed(0.65,false);
    const id=await page.evaluate(()=>App.factoryLayout3D.ensure().objects.find(object=>object.nodeId===App.graph._nodes[2].id).id);
    await page.locator('#view3dEquipment').selectOption(id);
    await page.locator('#view3dAnimation').selectOption('welding');
    await page.waitForFunction(id=>App.view3d.viewer.animations.weldingCells.has(id),id);
    const home=await page.evaluate(id=>App.view3d.viewer.animations.weldingCells.get(id).robots.map(({robot})=>
      robot.tool.getWorldPosition(new FactSim3D.THREE.Vector3()).toArray()),id);
    await runtime.startSimulation();
    const frame=await page.waitForFunction(({id,home})=>{
      const viewer=App.view3d.viewer, cell=viewer.animations.weldingCells.get(id);
      if(!cell?.robots.every(({spark})=>spark.visible)) return false;
      const work=viewer.animations.stationaryWorks.get(String(cell.object.nodeId));
      const entry=viewer.works.entries.get(work.id);
      return {onFixture:entry.mesh.parent===viewer.world && entry.mesh.position.distanceTo(FactSim3D.vector(work.jig.position))<1e-6,
        moved:cell.robots.every(({robot},index)=>robot.tool.getWorldPosition(new FactSim3D.THREE.Vector3())
          .distanceTo(new FactSim3D.THREE.Vector3(...home[index]))>0.1),progress:entry.currentOperationProgress};
    },{id,home},{timeout:8000});
    const result=await frame.jsonValue();
    assert.ok(result.onFixture && result.moved && result.progress<0.8,JSON.stringify(result));
    await runtime.stopSimulation();
    return result;
  });
  await check('conveyor and buffer show live transport and inventory through the existing controls',async()=>{
    await runtime.loadExample('simple');
    const setup=await page.evaluate(()=>{
      const graph=App.graph, store=App.factoryLayout3D, [source,conveyor,buffer]=store.ensure().objects;
      buffer.dimensions={x:1.2,y:0.6,z:0.8};
      const node=graph.getNodeById(buffer.nodeId), typeId=App.entityModelForGraph(graph).list()[0].typeId;
      node.properties.initialContents=[{typeId,quantity:10,load:'empty',children:[]}];
      graph.getNodeById(conveyor.nodeId).properties.flow.nodes.find(step=>step.kind==='process').config.seconds=2.5;
      const route=App.getVisualizationState().connections.find(connection=>connection.from===source.nodeId && connection.to===conveyor.nodeId);
      store.setRoute(route.id,[{...route.points[0],z:route.points[0].z+1.5}]);
      return {belt:conveyor.id,buffer:buffer.id,route:String(route.id)};
    });
    for(const [id,type] of [[setup.belt,'conveyor'],[setup.buffer,'buffer']]){
      await page.locator('#view3dEquipment').selectOption(id);
      await page.locator('#view3dAnimation').selectOption(type);
    }
    const saved=await page.evaluate(()=>App.serializeGraphDataForSave());
    await page.evaluate(saved=>App.applyGraphData(saved,{source:'file'}),saved);
    await page.waitForFunction(({belt,buffer,route})=>{
      const viewer=App.view3d.viewer;
      return viewer.animations.conveyors.get(route)?.root.userData.objectId===belt &&
        viewer.state.nodes.find(node=>node.id===buffer)?.queueCount===10;
    },setup);
    const initial=await page.evaluate(({buffer,route})=>{
      const viewer=App.view3d.viewer;
      const node=viewer.state.nodes.find(node=>node.id===buffer);
      const entries=[...viewer.works.entries.values()].filter(entry=>entry.work.nodeId===node.nodeId && entry.mesh.visible);
      const logical=App.visualization.getLogicalState();
      const inbound=logical.connections.find(connection=>String(connection.id)===route);
      const signal={...inbound,id:'control-signal',kind:'string'};
      const signalTransport=App.spatialBinding.bind({...logical,connections:[...logical.connections,signal]})
        .connections.find(connection=>connection.id===signal.id).transport;
      return {visible:entries.length,slots:new Set(entries.map(entry=>JSON.stringify(entry.work.position))).size,
        count:node.queueCount,label:viewer.labels.labels.get(node.id).text,segments:viewer.animations.conveyors.get(route).segments.length,signalTransport};
    },setup);
    assert.equal(initial.count,10); assert.equal(initial.visible,6); assert.equal(initial.slots,6);
    assert.match(initial.label,/×10/); assert.equal(initial.segments,2);
    assert.equal(initial.signalTransport,'direct');
    await runtime.setPlaybackSpeed(0.8,false); await runtime.startSimulation();
    const frame=await page.waitForFunction(({route})=>{
      const viewer=App.view3d.viewer, belt=viewer.animations.conveyors.get(route);
      const entry=viewer.works.entries.get(belt?.workId);
      if(!entry || belt.distance<0.35 || entry.displayProgress<0.45 || entry.displayProgress>0.85) return false;
      const expected=FactSim3D.pointOnRoute(viewer.animations.connections.get(route).points,entry.displayProgress);
      return {distance:belt.distance,free:entry.mesh.parent===viewer.world,
        offset:entry.mesh.position.distanceTo(FactSim3D.vector(expected))};
    },setup,{timeout:8000});
    const moving=await frame.jsonValue();
    assert.ok(moving.free && moving.offset<1e-6,JSON.stringify(moving));
    await runtime.stopSimulation();
    return {initial,moving};
  });
  await check('live cycle starts each robot approach at the input pose even when acceptance falls between samples',async()=>{
    await runtime.setSimulationMode('dt');
    await runtime.loadExample('simple');
    await runtime.setRandomSeed(1);
    const result = await page.evaluate(()=>{
      const viewer = App.view3d.viewer, T = FactSim3D.THREE;
      const worldPosition = mesh => mesh.getWorldPosition(new T.Vector3());
      const sample = (time,offset) => {
        viewer.works.render(time + offset);
        viewer.animations.render();
      };
      const arrivals = [];
      startSimulation();
      try{
        for(let ms = 0; ms <= 4100; ms += 100){
          if(ms) App.engine.update(100);
          const state = App.visualization.getVisualizationState();
          const before = new Map();
          for(const robot of viewer.animations.robots.values()){
            before.set(robot.object.nodeId,{id:robot.workId,tip:worldPosition(robot.tool)});
          }
          const positions = new Map([...viewer.works.entries].map(([id,entry]) => [id,worldPosition(entry.mesh)]));
          viewer.update(state,ms,true);
          sample(ms,0);
          for(const robot of viewer.animations.robots.values()){
            const last = before.get(robot.object.nodeId);
            if(robot.state !== 'LOAD' || !last || robot.workId === last.id) continue;
            const work = viewer.works.entries.get(robot.workId);
            const prior = positions.get(robot.workId);
            arrivals.push({time:state.time,tip:last.tip.distanceTo(worldPosition(robot.tool)),
              part:prior?.distanceTo(worldPosition(work.mesh)) ?? null});
          }
          sample(ms,100);
        }
        return arrivals;
      }finally{ stopSimulation(); }
    });
    assert.ok(result.length >= 3 && result.some(row=>row.part != null),JSON.stringify(result));
    for(const sample of result){
      assert.ok(sample.tip < 1e-5 && (sample.part == null || sample.part < 1e-5),JSON.stringify(sample));
    }
    return result;
  });
  await check('a repeated running snapshot keeps the gripper moving through the observed interval; pause shows the exact pose',async()=>{
    await runtime.loadExample('simple');
    const result = await page.evaluate(()=>{
      const viewer=App.view3d.viewer, T=FactSim3D.THREE;
      const tip=()=>viewer.animations.robots.values().next().value.tool.getWorldPosition(new T.Vector3());
      const shouldRender = viewer.options.shouldRenderFrame;
      startSimulation();
      try{
        viewer.stop();
        viewer.options.shouldRenderFrame = () => true;
        const now=performance.now();
        viewer.update(App.getVisualizationState(),now);
        for(let tick=1;tick<=3;tick++){
          App.engine.update(100);
          viewer.loop(now+tick*200);
          if(tick<3) viewer.loop(now+tick*200+50);
        }
        const positions=[tip()];
        for(const t of [650,700,750,800]){
          viewer.loop(now+t);
          positions.push(tip());
        }
        const stopped=App.getVisualizationState();
        viewer.update({...stopped,running:false},now+800);
        const endpoint=tip();
        const steps=positions.slice(1).map((p,i)=>p.distanceTo(positions[i]));
        return {steps,error:endpoint.distanceTo(positions.at(-1))};
      }finally{
        viewer.options.shouldRenderFrame = shouldRender;
        stopSimulation();
      }
    });
    assert.ok(result.steps.every(d=>d>0.01),JSON.stringify(result));
    assert.ok(result.error<1e-6,JSON.stringify(result));
    return result;
  });
  await check('back-to-back processes return empty before grasp without adding a recovery timer',async()=>{
    await runtime.loadExample('simple');
    const result = await page.evaluate(()=>{
      const data = App.serializeGraphDataForSave();
      for(const node of data.nodes) for(const item of node.properties.flow?.nodes || []){
        if(item.kind === 'recovery') item.config.seconds = 0;
      }
      App.applyGraphData(data,{source:'file'});
      const viewer = App.view3d.viewer, T = FactSim3D.THREE;
      const pos = mesh => mesh.getWorldPosition(new T.Vector3());
      let last, arrivals=0, maxJump=0, picked=false, input;
      startSimulation();
      try{
        for(let ms=0;ms<=2000;ms+=100){
          if(ms) App.engine.update(100);
          const state=App.getVisualizationState();
          if(state.recoveries.length) throw new Error('a return timer appeared without a recovery duration');
          viewer.update(state,ms,true);
          const arm=viewer.animations.robots.values().next().value;
          for(let t=0;t<=100;t+=10){
            viewer.works.render(ms+t);
            viewer.animations.render();
            const tip=pos(arm.tool);
            if(last && arm.workId && last.id && arm.workId!==last.id){
              arrivals++;
              maxJump=Math.max(maxJump,last.tip.distanceTo(tip));
              const departed=viewer.works.entries.get(last.id);
              const next=viewer.works.entries.get(arm.workId);
              if(!departed || departed.work.nodeId===arm.object.nodeId || departed.mesh.parent===arm.tool ||
                !next || next.mesh.parent===arm.tool) throw new Error('incorrect owner on immediate acceptance');
              input={mesh:next.mesh,port:pos(next.mesh)};
            }
            if(input && !picked){
              if(input.mesh.parent===arm.tool) picked=tip.distanceTo(pos(input.mesh))<0.004;
              else if(tip.distanceTo(input.port)>2 && pos(input.mesh).distanceTo(input.port)>1e-6){
                throw new Error('the next work moved while the empty arm was leaving the output');
              }
            }
            last={id:arm.workId,tip};
          }
        }
        return {arrivals,maxJump,picked};
      }finally{ stopSimulation(); }
    });
    assert.ok(result.arrivals && result.picked && result.maxJump < 0.001,JSON.stringify(result));
    return result;
  });
  await check('a released arm settles into its idle pose across the last sample when the next part is delayed',async()=>{
    await runtime.loadExample('simple');
    const result = await page.evaluate(()=>{
      const data = App.serializeGraphDataForSave();
      for(const node of data.nodes) for(const item of node.properties.flow?.nodes || []){
        if(item.kind === 'recovery') item.config.seconds = 0;
      }
      data.nodes[0].properties.source.intervalSec = 3;
      App.applyGraphData(data,{source:'file'});
      const viewer = App.view3d.viewer, T = FactSim3D.THREE;
      const pos = mesh => mesh.getWorldPosition(new T.Vector3());
      const pose=ms=>{
        viewer.works.render(ms);
        viewer.animations.render();
        const arm=viewer.animations.robots.values().next().value;
        return {tip:pos(arm.tool),id:arm.workId,node:arm.object.nodeId,state:arm.state};
      };
      let home,last;
      startSimulation();
      try{
        for(let ms=0;ms<=2000;ms+=100){
          if(ms) App.engine.update(100);
          const state=App.getVisualizationState();
          viewer.update(state,ms,true);
          const start=pose(ms);
          home ||= start;
          if(last?.id && start.state==='IDLE' && start.id==null){
            const middle=pose(ms+50), end=pose(ms+100);
            const work=viewer.works.entries.get(last.id);
            if(state.recoveries.length || !work || work.work.nodeId===last.node || middle.id || end.id){
              throw new Error('early or duplicate ownership after release');
            }
            return {jump:last.tip.distanceTo(start.tip),lift:middle.tip.y-start.tip.y,
              home:end.tip.distanceTo(home.tip),travel:start.tip.distanceTo(end.tip)};
          }
          last=pose(ms+100);
        }
      }finally{stopSimulation();}
    });
    assert.ok(result && result.travel>1 && result.jump<1e-5 && result.lift>0.1 && result.home<1e-5,JSON.stringify(result));
    return result;
  });
  async function checkSortingArm(example,nodeId,until,slots){
    await runtime.loadExample(example);
    await runtime.setRandomSeed(1);
    const transfers = await page.evaluate(({nodeId,until})=>{
      const viewer=App.view3d.viewer, T=FactSim3D.THREE;
      const position=mesh=>mesh.getWorldPosition(new T.Vector3());
      const seen=new Map(), transfers=[];
      const pose=at=>{
        viewer.works.render(at);
        viewer.animations.render();
      };
      startSimulation();
      try{
        for(let ms=0;ms<=until;ms+=100){
          if(ms) App.engine.update(100);
          const state=App.getVisualizationState();
          const work=state.works.find(w=>w.nodeId===nodeId && w.processing);
          if(!work && !seen.size) continue;
          viewer.update(state,ms,true);
          pose(ms);
          const robot=[...viewer.animations.robots.values()].find(arm=>arm.object.nodeId===nodeId);
          for(const [id,last] of seen){
            const next=state.works.find(w=>w.id===id && w.nodeId!==nodeId);
            if(!next) continue;
            const link=state.connections.find(c=>c.id===next.incomingLink);
            transfers.push({planned:last.slot,actual:link.fromSlot,
              workGap:last.position.distanceTo(position(viewer.works.entries.get(id).mesh)),
              toolGap:last.tip.distanceTo(position(robot.tool))});
            seen.delete(id);
          }
          if(work){
            if(!seen.has(work.id)) seen.set(work.id,{slot:work.slot});
            if(work.operationProgress===1){
              pose(ms+100);
              Object.assign(seen.get(work.id),{position:position(viewer.works.entries.get(work.id).mesh),tip:position(robot.tool)});
            }
          }
        }
        return transfers;
      }finally{stopSimulation();}
    },{nodeId,until});
    assert.deepEqual(transfers.map(t=>t.actual),slots);
    for(const t of transfers){
      assert.equal(t.planned,t.actual);
      assert.ok(t.workGap<0.005 && t.toolGap<0.005,JSON.stringify(t));
    }
    return transfers;
  }
  await check('sorting arms reach the selected handoff port on both sample lines',async()=>({
    // Line 1 includes a blocked transfer on a legacy link between entity ports.
    line1:await checkSortingArm('sample_line1',2,9200,[0,2]),
    line2:await checkSortingArm('sample_line2',181,13200,[0,1])
  }));
  await check('fixed station, arm and blocked receiver keep the same transfer pose on the simulation clock',async()=>{
    await runtime.setSimulationMode('dt');
    await runtime.loadExample('simple');
    await runtime.setRandomSeed(1);
    return page.evaluate(()=>{
      const data = App.serializeGraphDataForSave();
      const receiver = data.nodes[2];
      for(const item of receiver.properties.flow.nodes){
        if(item.kind === 'process') item.config.seconds = 5;
      }
      App.applyGraphData(data,{source:'file'});
      const objects = App.factoryLayout3D.ensure().objects.map((object,index)=>({
        ...object,position:{x:[-1.7,0,1.6,3][index],y:0,z:0},transferHeight:0.95,
        animation:{type:index === 1 ? 'robot' : 'none'}
      }));
      const binding = new FactSim3D.SpatialBinding({ensure:()=>({objects,routes:[]})});
      const viewer = App.view3d.viewer, T = FactSim3D.THREE;
      const assert = (condition,reason)=>{ if(!condition) throw new Error(reason + ' at ' + simNow()); };
      const point = mesh=>mesh.getWorldPosition(new T.Vector3());
      const core = ()=>JSON.stringify(App.graph._nodes.map(node=>{
        const flow = node._flowRuntime;
        return [node._state,flow?.cells,flow?.signals,flow?.offers,node._recv];
      }));
      const phases = new Set(), blocked = [], observed = new Map();
      let maxToolError = 0, maxRotationError = 0, maxStep = 0, transfers = 0;
      let lastPosition, original, firstId, reference, handoffStep;
      let now = 0;
      const render = clock=>{
        viewer.works.render(clock); viewer.animations.render(); viewer.works.renderCargo();
      };
      const sample = ()=>{
        const before = core();
        const logical = App.visualization.getLogicalState();
        const state = binding.bind(logical);
        viewer.update(state,now);
        render(now + 110);
        const robot = viewer.animations.robots.get(objects[1].id);
        const pose = robot.object.robotRange;
        const tip = point(robot.tool);
        const work = state.works.find(row=>row.nodeId === objects[1].nodeId);
        const node = App.graph._nodes[1];
        phases.add(node._state);
        if(work?.waitingOutput){
          assert(tip.distanceTo(FactSim3D.vector(pose.placement)) < 1e-5,'blocked hand left its output');
          blocked.push(state.time);
        }
        if(work?.processing && !firstId) firstId = work.id;
        const piece = viewer.works.entries.get(firstId)?.mesh;
        if(piece){
          const owner = state.works.find(row=>row.id === firstId);
          original ||= piece;
          assert(piece === original,'mesh replaced at transfer');
          const position = point(piece);
          const step = lastPosition?.distanceTo(position) ?? 0;
          maxStep = Math.max(maxStep,step);
          lastPosition = position;
          const rotation = piece.getWorldQuaternion(new T.Quaternion());
          reference ||= rotation;
          maxRotationError = Math.max(maxRotationError,reference.angleTo(rotation));
          if(owner.nodeId === objects[1].nodeId && owner.operationProgress >= FactSim3D.robotPickupEnd){
            assert(piece.parent === robot.tool,'missing grip');
            maxToolError = Math.max(maxToolError,position.distanceTo(tip));
          }else{
            const port = owner.nodeId === objects[2].nodeId ? pose.placement : pose.pickup;
            assert(piece.parent === viewer.world && position.distanceTo(FactSim3D.vector(port)) < 1e-5,'wrong fixed port');
          }
          if(owner.nodeId === objects[2].nodeId && !transfers){
            transfers++;
            handoffStep = step;
          }
        }
        const signature = JSON.stringify([robot.joints.map(j=>j.rotation.toArray()),tip.toArray(),piece && point(piece).toArray()]);
        if(observed.has(simNow())) assert(signature === observed.get(simNow()),'rendering advanced while paused');
        observed.set(simNow(),signature);
        assert(before===core(),'render changed model ownership or timing');
      };
      startSimulation();
      const advance = delta=>App.engine.update(delta);
      try{
        for(let step=0;step<=200;step++){
          if(step) advance(50);
          now += 50;
          sample();
          if(step===10 || step===42 || step===125){
            const timestamp = simNow();
            stopSimLoop(); now += 5000; sample();
            setSpeed(step===10 ? 0.5 : 4);
            now += 5000; sample();
            assert(simNow()===timestamp,'pause changed the clock');
            startSimLoop(advance); sample();
          }
        }
      }finally{stopSimulation();setSpeed(1);}
      assert(['IDLE','PROCESS','WAIT','RECOVERY'].every(name=>phases.has(name)),'incomplete cycle');
      assert(transfers && blocked.at(-1) - blocked[0] > 3.8,'missing blocking or transfer');
      assert(maxToolError<1e-5 && maxRotationError<1e-5 && handoffStep<1e-5,'transfer discontinuity');
      return {phases:[...phases],blockedSeconds:blocked.at(-1)-blocked[0],maxToolError,maxRotationError,handoffStep,maxStep};
    });
  });
  await check('Sample Line 2 uses the same placement and pickup coordinates across equipment ownership changes',async()=>{
    await runtime.loadExample('sample_line2');
    const result = await page.evaluate(()=>{
      const logical = App.visualization.getLogicalState();
      const links = App.spatialBinding.bind(logical).connections.filter(link=>link.transfer);
      const sample=(sender,progress)=>{
        const works=links.map(link=>({id:'transfer-'+link.id,nodeId:sender?link.from:link.to,
          from:link.from,to:link.to,incomingLink:sender?null:link.id,slot:link.fromSlot,
          connectionId:sender?null:link.id,stationary:sender,waitingOutput:sender,signal:false,
          processing:!sender,operation:'process',operationProgress:progress,progress}));
        return new Map(App.spatialBinding.bind({...logical,works}).works.map(work=>[work.id,work]));
      };
      const waiting=sample(true,1), received=sample(false,0), gripped=sample(false,FactSim3D.robotPickupEnd);
      let largestGap=0, largestGripError=0, longTransfers=0;
      const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
      for(const link of links){
        const key='transfer-'+link.id, previous=waiting.get(key), next=received.get(key), loaded=gripped.get(key);
        largestGap=Math.max(largestGap,distance(previous.position,next.position));
        if(loaded.robotRange){
          largestGripError=Math.max(largestGripError,distance(loaded.position,loaded.robotRange.pickup));
          if(distance(previous.position,loaded.robotRange.pickup)>0.001) longTransfers++;
        }
      }
      return {links:links.length,largestGap,largestGripError,longTransfers};
    });
    assert.ok(result.links>=95 && result.longTransfers>0 && result.largestGap<1e-6 && result.largestGripError<1e-6,JSON.stringify(result));
    return result;
  });
  await check('Sample Line 2 alternates handling robots and processing cells across every equipment link',async()=>{
    await page.waitForFunction(()=>App.view3d.viewer?.state.nodes.length === App.graph._nodes.length);
    const result = await page.evaluate(()=>{
      const {nodes,connections} = App.view3d.viewer.state;
      const types = new Map(nodes.map(node=>[String(node.nodeId),node.animation.type]));
      const equipment = new Set(['robot','welding']);
      const links = connections.filter(link=>equipment.has(types.get(String(link.from))) && equipment.has(types.get(String(link.to))));
      const repeated = links.filter(link=>types.get(String(link.from)) === types.get(String(link.to)));
      return {links:links.length,repeated:repeated.map(link=>link.id),entry:types.get('181')};
    });
    assert.equal(result.links,95);
    assert.deepEqual(result.repeated,[]);
    assert.equal(result.entry,'robot');
    return result;
  });
  await check('factory overview draws moving instances and restores the full robot on approach',async()=>{
    const result=await page.evaluate(()=>{
      const viewer=App.view3d.viewer, T=FactSim3D.THREE;
      const {renderer,scene,animations,camera}=viewer, view=camera.camera;
      const lastTarget = camera.target.clone(), lastRadius = camera.radius;
      const paint=()=>{
        animations.prepare(view,viewer.canvas.clientHeight);
        renderer.render(scene,view);
        return {calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
      };
      camera.fit(viewer.bounds);
      const overview=paint();
      const first=animations.robots.values().next().value;
      const part=first.assemblies.find(row=>row.mesh.name==='robot-forearm');
      const group=animations.instances.batches.get(part.shared.overview);
      const packed=group.sources.length;
      const index=group.sources.indexOf(part.mesh);
      const transform = new T.Matrix4(), expected = new T.Matrix4();
      const compare=()=>{
        group.instances.getMatrixAt(index,transform);
        expected.copy(viewer.world.matrixWorld).invert().multiply(part.mesh.matrixWorld);
        return Math.max(...transform.elements.map((n,i)=>Math.abs(n-expected.elements[i])));
      };
      const before=compare(), angle=first.elbow.rotation.x;
      first.elbow.rotation.x+=0.09;
      paint();
      const moved=compare();
      first.elbow.rotation.x=angle;
      camera.target.copy(first.root.getWorldPosition(new T.Vector3()));
      camera.radius=2.6;camera.updateTransform();
      const near=paint();
      const detailed=part.mesh.visible && part.mesh.geometry===part.shared.detail;
      const ratio=renderer.getPixelRatio();
      for(let i=0;i<24;i++){
        viewer.lastFrame=i*250+1;
        viewer.adjustResolution(viewer.lastFrame + 250,true);
      }
      const reduced=renderer.getPixelRatio();
      viewer.adjustResolution(0,false);
      const restored=renderer.getPixelRatio();
      viewer.lastFrame=0;
      camera.target.copy(lastTarget);camera.radius=lastRadius;camera.updateTransform();
      paint();
      return {overview,near,packed,before,moved,detailed,ratio,reduced,restored};
    });
    assert.ok(result.overview.calls<1000 && result.overview.triangles<130000,JSON.stringify(result));
    assert.ok(result.packed>20 && result.before<1e-4 && result.moved<1e-4,JSON.stringify(result));
    assert.ok(result.detailed && result.reduced<result.ratio && result.restored===result.ratio,JSON.stringify(result));
    return result;
  });
  await check('browser console cleanliness',async()=>{assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.consoleErrors,[]);});
  report.status='PASS';
}catch(error){report.status='FAIL';report.error=error.stack;process.exitCode=1;}
finally{await fs.writeFile(path.join(repoRoot,reportPath),JSON.stringify(report,null,2));await runtime.close();}
console.log(JSON.stringify({status:report.status,checks:report.checks.map(({name,ok,error})=>({name,ok,error})),error:report.error,report:reportPath},null,2));
