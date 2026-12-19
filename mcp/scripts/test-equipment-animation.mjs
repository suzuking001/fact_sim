import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FactSimRuntime } from '../dist/fact-sim-runtime.js';

const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const runtime=new FactSimRuntime({repoRoot,preferredPort:0});
const report={date:new Date().toISOString(),checks:[],pageErrors:[],consoleErrors:[]};
await fs.mkdir(path.join(repoRoot,'artifacts/factory3d'),{recursive:true});
const check=async(name,fn)=>{console.log('Checking: '+name);try{const detail=await fn();report.checks.push({name,ok:true,detail});}catch(error){report.checks.push({name,ok:false,error:error.stack});throw error;}};
try{
  const page=await runtime.ensureReady();page.on('pageerror',error=>report.pageErrors.push(error.message));
  page.on('console',message=>{if(['warning','error'].includes(message.type()))report.consoleErrors.push(message.text());});
  await runtime.reloadPage();await runtime.loadExample('simple');await runtime.stopSimulation();await page.setViewportSize({width:1440,height:1000});
  await page.evaluate(()=>{ App.setSidebarHidden(false, { persist:false }); document.body.classList.add('landing-hidden','timeline-hidden'); });
  await page.locator('#visualizationTab3D').click();await page.waitForFunction(()=>App.view3d.viewer?.active);
  await check('default robot / AGV migration, explicit overrides and six articulated joints',async()=>{
    const result=await page.evaluate(()=>{
      const store=App.factoryLayout3D, data=store.getData(),viewer=App.view3d.viewer;
      const machine=store.objectForNode(App.graph._nodes[1].id), source=store.objectForNode(App.graph._nodes[0].id);
      const imported=App.serializeGraphDataForSave();
      imported.extra.factory3d.objects.forEach(object=>object.animation={});imported.extra.factory3d.routes.forEach(route=>delete route.transport);
      App.applyGraphData(imported,{source:'file'});const migrated=store.ensure();viewer.update(App.getVisualizationState());
      return {machine:machine.animation.type,source:source.animation.type,robots:viewer.animations.robots.size,
        joints:viewer.animations.robots.get(machine.id).joints.length,allRoutesAGV:migrated.routes.every(route=>route.transport==='agv'),
        allMachinesRobot:migrated.objects.filter(object=>object.equipmentType==='machine').every(object=>object.animation.type==='robot'),
        vehicles:viewer.animations.vehicles.size,overrides:store.normalize({...machine,animation:{type:'none'}}).animation.type};
    });
    assert.equal(result.machine,'robot');assert.equal(result.source,'none');assert.equal(result.robots,2);assert.equal(result.joints,6);
    assert.equal(result.allRoutesAGV,true);assert.equal(result.allMachinesRobot,true);assert.equal(result.vehicles,0);assert.equal(result.overrides,'none');return result;
  });
  await check('robot castings share geometry and use lighter meshes in the overview', async () => {
    const result = await page.evaluate(() => {
      const viewer = App.view3d.viewer, B = BABYLON;
      const [first, second] = viewer.animations.robots.values();
      const arm = first.shoulder.getChildMeshes().find(mesh => mesh.name === 'robot-upper-arm');
      const base = first.root.getChildMeshes().find(mesh => mesh.name === 'robot-base');
      const otherBase = second.root.getChildMeshes().find(mesh => mesh.name === 'robot-base');
      const source = arm.sourceMesh;
      const [detail] = source.getLODLevels();
      const sphere = arm.getBoundingInfo().boundingSphere;
      const near = { globalPosition:sphere.centerWorld.add(B.Axis.Z), mode:B.Camera.PERSPECTIVE_CAMERA };
      const far = { globalPosition:sphere.centerWorld.add(B.Axis.Z.scale(detail.distanceOrScreenCoverage * 2)), mode:B.Camera.PERSPECTIVE_CAMERA };
      const original = viewer.state;
      viewer.update({ ...original, selectedNodeIds:[first.object.nodeId] });
      const selectedAtBase = !!first.selectionRing && viewer.nodes.entries.get(first.object.id).mesh.visibility === 0;
      viewer.update(original);
      return { shared:base.sourceMesh === otherBase.sourceMesh, pickable:arm.isPickable && arm.metadata.objectId === first.object.id,
        selectedAtBase,colored:source.isVerticesDataPresent(B.VertexBuffer.ColorKind), close:source.getLOD(near,sphere) === source,
        distant:source.getLOD(far,sphere) === detail.mesh, detailVertices:source.getTotalVertices(), distantVertices:detail.mesh.getTotalVertices() };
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
  await check('robot LOAD / PROCESS / UNLOAD follows real progress and keeps the Work ID',async()=>{
    const result=await page.evaluate(()=>{
      const object=animationObject,viewer=App.view3d.viewer,robot=viewer.animations.robots.get(object.id),B=BABYLON,rows=[];
      const gripper=robot.flange.getChildMeshes().find(mesh=>mesh.name==='robot-gripper');
      const forearm=robot.elbow.getChildMeshes().find(mesh=>mesh.name==='robot-forearm');
      const flangeGap=robot.flange.position.y/robot.size-robot.wrist.getChildMeshes().find(mesh=>mesh.name==='robot-wrist-housing').getBoundingInfo().boundingBox.maximum.y;
      const handClearance=()=>{
        const inverse=B.Matrix.Invert(forearm.computeWorldMatrix(true));
        const handToArm=gripper.computeWorldMatrix(true).multiply(inverse);
        const {minimum,maximum}=forearm.getBoundingInfo().boundingBox;
        const positions=gripper.getVerticesData(B.VertexBuffer.PositionKind);
        let nearest=Infinity;
        for(let i=0;i<positions.length;i+=3){
          const {x,y,z}=B.Vector3.TransformCoordinates(B.Vector3.FromArray(positions,i),handToArm);
          nearest=Math.min(nearest,Math.max(minimum.x-x,x-maximum.x,minimum.y-y,y-maximum.y,minimum.z-z,z-maximum.z));
        }
        return nearest;
      };
      const idleClearance=handClearance();
      for(const progress of [0.05,0.42,0.92]){
        showAnimationState([{id:'robot-probe',nodeId:object.nodeId,from:object.nodeId,to:object.nodeId,connectionId:null,stationary:true,
          processing:true,signal:false,operation:'process',operationId:'probe-operation',operationProgress:progress,progress:1,slot:0}]);
        const entry=viewer.works.entries.get('robot-probe');
        rows.push({state:robot.state,id:robot.workId,parent:entry.mesh.parent===robot.tool,distance:BABYLON.Vector3.Distance(entry.mesh.getAbsolutePosition(),robot.tool.getAbsolutePosition()),
          clearance:handClearance(),pose:robot.joints.map(joint=>joint.rotation.asArray())});
      }
      return {rows,flangeGap,idleClearance,coreUnchanged:JSON.stringify(App.serializeGraphDataForSave())===animationBaseline};
    });
    assert.ok(Math.abs(result.flangeGap)<1e-6);
    assert.ok(result.idleClearance>0,JSON.stringify(result));
    assert.deepEqual(result.rows.map(row=>row.state),['LOAD','PROCESS','UNLOAD']);
    for(const row of result.rows){assert.equal(row.id,'robot-probe');assert.equal(row.parent,true,JSON.stringify(row));assert.ok(row.distance<0.025 && row.clearance>0,JSON.stringify(row));}
    assert.notDeepEqual(result.rows[0].pose,result.rows[1].pose);assert.equal(result.coreUnchanged,true);return result;
  });
  await check('AGV follows a dogleg, carries Work on its loadAnchor and updates heading',async()=>{
    const result=await page.evaluate(()=>{
      const viewer=App.view3d.viewer,connection=animationState.connections[0];
      window.agvConnection=connection.id;window.agvWork={id:'agv-probe',nodeId:connection.to,from:connection.from,to:connection.to,
        connectionId:connection.id,stationary:false,processing:false,signal:false,operation:'transport',operationId:'trip',operationProgress:0.25,progress:0.25};
      showAnimationState([agvWork]);
      const route=animationState.connections.find(row=>row.id===agvConnection);route.points=[{x:0,y:1.22,z:0},{x:4,y:1.22,z:0},{x:4,y:1.22,z:4}];
      const rows=[];
      for(const progress of [0.25,0.75]){
        const work=animationState.works[0];work.progress=progress;work.position=FactSim3D.pointOnRoute(route.points,progress);work.routeSignature=JSON.stringify(route.points);
        viewer.update(animationState);viewer.works.render(performance.now()+100);viewer.animations.render();
        const vehicle=viewer.animations.vehicles.get('work:agv-probe'),entry=viewer.works.entries.get('agv-probe');
        rows.push({id:vehicle.workId,state:vehicle.state,parent:entry.mesh.parent===vehicle.loadAnchor,position:entry.mesh.getAbsolutePosition().asArray(),
          heading:vehicle.root.rotation.y,floor:vehicle.root.position.y,distance:BABYLON.Vector3.Distance(entry.mesh.getAbsolutePosition(),vehicle.loadAnchor.getAbsolutePosition())});
      }
      return rows;
    });
    for(const row of result){assert.equal(row.id,'agv-probe');assert.equal(row.parent,true);assert.equal(row.state,'TRANSPORT');assert.equal(row.floor,0);assert.ok(row.distance<1e-5);}
    assert.ok(Math.abs(result[0].position[0]-2)<1e-6);assert.ok(Math.abs(result[1].position[2]-2)<1e-6);
    assert.ok(Math.abs(result[0].heading-result[1].heading)>1);return result;
  });
  await check('a Work keeps one mesh from AGV delivery through robot processing and departure',async()=>{
    const result=await page.evaluate(()=>{
      const viewer=App.view3d.viewer,object=animationObject,robot=viewer.animations.robots.get(object.id);
      const incoming=animationState.connections.find(row=>row.to===object.nodeId),outgoing=animationState.connections.find(row=>row.from===object.nodeId);
      const onRoute=(connection,progress)=>({...agvWork,connectionId:connection.id,from:connection.from,to:connection.to,nodeId:connection.to,progress});
      showAnimationState([onRoute(incoming,0.98)]);
      const vehicle=viewer.animations.vehicles.get('work:agv-probe'),mesh=viewer.works.entries.get('agv-probe').mesh;
      const beforeHandoff={robot:robot.state,workId:robot.workId,vehicle:vehicle.state,attached:mesh.parent===vehicle.loadAnchor,vehicles:viewer.animations.vehicles.size};
      showAnimationState([{...agvWork,connectionId:null,nodeId:object.nodeId,from:object.nodeId,to:object.nodeId,
        stationary:true,processing:true,operation:'process',operationId:'handoff-process',operationProgress:0.42,progress:1},
        {...onRoute(outgoing,0.4),id:'recovery-probe',operation:'recovery',signal:true}]);
      const afterHandoff={robot:robot.state,workId:robot.workId,attached:mesh.parent===robot.tool,
        sameMesh:viewer.works.entries.get('agv-probe').mesh===mesh,vehicles:viewer.animations.vehicles.size,works:viewer.works.entries.size};
      animationState.running=false;viewer.update(animationState);viewer.works.render(performance.now()+100);viewer.animations.render();
      const before=robot.joints.map(joint=>joint.rotation.asArray());
      for(let i=0;i<4;i++){viewer.works.render(performance.now()+1000+i*100);viewer.animations.render();}
      const frozen=JSON.stringify(before)===JSON.stringify(robot.joints.map(joint=>joint.rotation.asArray()));
      showAnimationState([onRoute(outgoing,0.05)]);
      const leaving=viewer.animations.vehicles.get('work:agv-probe');
      const afterDeparture={robot:robot.state,workId:robot.workId,attached:mesh.parent===leaving.loadAnchor,
        sameMesh:viewer.works.entries.get('agv-probe').mesh===mesh,vehicles:viewer.animations.vehicles.size};
      showAnimationState([]);const idle=robot.state,rest=robot.joints.map(joint=>joint.rotation.asArray());animationState.time+=50;viewer.update(animationState);viewer.animations.render();
      return {beforeHandoff,afterHandoff,afterDeparture,frozen,idle,idleFrozen:JSON.stringify(rest)===JSON.stringify(robot.joints.map(joint=>joint.rotation.asArray())),
        workRemoved:!viewer.works.entries.has('agv-probe'),vehicles:viewer.animations.vehicles.size,coreUnchanged:JSON.stringify(App.serializeGraphDataForSave())===animationBaseline};
    });
    assert.deepEqual(result.beforeHandoff,{robot:'IDLE',workId:null,vehicle:'DROP',attached:true,vehicles:1});
    assert.deepEqual(result.afterHandoff,{robot:'PROCESS',workId:'agv-probe',attached:true,sameMesh:true,vehicles:0,works:1});
    assert.deepEqual(result.afterDeparture,{robot:'IDLE',workId:null,attached:true,sameMesh:true,vehicles:1});
    assert.equal(result.frozen,true);assert.equal(result.idle,'IDLE');assert.equal(result.idleFrozen,true);
    assert.equal(result.workRemoved,true);assert.equal(result.vehicles,0);assert.equal(result.coreUnchanged,true);return result;
  });
  await check('removing equipment detaches its live Work before disposing the robot',async()=>{
    const result=await page.evaluate(()=>{
      showAnimationState([{id:'detach-probe',nodeId:animationObject.nodeId,from:animationObject.nodeId,to:animationObject.nodeId,
        connectionId:null,stationary:true,processing:true,signal:false,operation:'process',operationId:'detach-operation',operationProgress:0.42,progress:1,slot:0}]);
      const viewer=App.view3d.viewer,entry=viewer.works.entries.get('detach-probe'),attached=!!entry.mesh.parent;
      animationState={...animationState,nodes:animationState.nodes.filter(object=>object.id!==animationObject.id)};
      viewer.update(animationState);viewer.works.render(performance.now()+100);viewer.animations.render();
      const retained=!entry.mesh.isDisposed()&&!entry.mesh.parent;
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
        object.equipmentType='agv'; object.animation.type='none';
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
        const vehicle=viewer.animations.vehicles.get('work:cycle');
        return vehicle.root.position.asArray();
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
    const before=await page.evaluate(()=>{const viewer=App.view3d.viewer,robot=[...viewer.animations.robots.values()].find(robot=>robot.state==='PROCESS');return {id:robot.workId,progress:viewer.works.entries.get(robot.workId).work.operationProgress,pose:robot.joints.map(joint=>joint.rotation.asArray())};});
    await page.waitForTimeout(140);
    const after=await page.evaluate(id=>{const viewer=App.view3d.viewer;return {progress:viewer.works.entries.get(id)?.work.operationProgress,vehicles:viewer.animations.vehicles.size};},before.id);
    assert.ok(after.progress>before.progress);assert.equal(after.vehicles,0);
    await page.waitForFunction(id=>{
      const viewer=App.view3d.viewer, robot=[...viewer.animations.robots.values()][0];
      const entry=viewer.works.entries.get(id);
      return robot.state==='RECOVERY' && !robot.workId && robot.returnMotion.current>0.04 &&
        entry && entry.work.nodeId!==robot.object.nodeId && entry.mesh.parent!==robot.tool;
    },before.id,{timeout:6000});
    await runtime.stopSimulation();await page.waitForFunction(()=>!App.view3d.viewer.state.running);
    await page.evaluate(() => App.view3d.fit());
    await page.waitForTimeout(220);await page.screenshot({path:path.join(repoRoot,'tmp/default-robot-agv.png')});return {before:before.progress,after:after.progress,vehicles:after.vehicles};
  });
  await check('real timed carrier mission moves AGV on the independent route',async()=>{
    await page.evaluate(()=>{
      App.restoreInitialGraphState();const store=App.factoryLayout3D;store.update(store.objectForNode(App.graph._nodes[1].id).id,{equipmentType:'agv'});
      const connection=App.getVisualizationState().connections[0],a=connection.points[0],b=connection.points.at(-1);
      store.setRoute(connection.id,[{x:a.x,y:a.y,z:a.z+2},{x:b.x,y:b.y,z:a.z+2}]);
    });
    await runtime.startSimulation();await page.waitForFunction(()=>[...App.view3d.viewer.animations.vehicles.values()].some(vehicle=>vehicle.state==='TRANSPORT'&&vehicle.workId&&!App.view3d.viewer.works.entries.get(vehicle.workId).work.signal));
    const before=await page.evaluate(()=>{const vehicle=[...App.view3d.viewer.animations.vehicles.values()].find(vehicle=>vehicle.state==='TRANSPORT');return {id:vehicle.workId,position:vehicle.root.position.asArray()};});
    await page.waitForTimeout(150);const after=await page.evaluate(id=>App.view3d.viewer.animations.vehicles.get('work:'+id)?.root.position.asArray(),before.id);
    assert.ok(after);assert.ok(Math.hypot(...after.map((value,index)=>value-before.position[index]))>0.1);
    await page.waitForFunction(()=>[...App.view3d.viewer.animations.vehicles.values()].some(vehicle=>
      vehicle.state==='RECOVERY' && vehicle.assignment.motion.current>0.2),null,{timeout:6000});
    await runtime.stopSimulation();
    const recovery=await page.evaluate(id=>{
      const viewer=App.view3d.viewer;
      const vehicle=[...viewer.animations.vehicles.values()].find(vehicle=>vehicle.state==='RECOVERY');
      const {motion,connection}=vehicle.assignment;
      const expected=FactSim3D.pointOnRoute(connection.points,1-FactSim3D.easeMotion(motion.progress));
      return {route:connection.id,progress:motion.progress,workId:vehicle.workId,duplicate:viewer.state.works.filter(work=>work.id===id).length,
        offset:Math.hypot(expected.x-vehicle.root.position.x,expected.z-vehicle.root.position.z)};
    },before.id);
    assert.equal(recovery.workId,null);assert.equal(recovery.duplicate,1);assert.ok(recovery.offset<1e-5);
    return {before:before.position,after,recovery};
  });
  await check('animation / transport controls persist and support undo / redo',async()=>{
    await page.waitForFunction(()=>App.view3d.viewer.scene.isReady());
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
    for(const type of ['agv','direct']){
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
    assert.equal(await page.evaluate(()=>App.view3d.viewer.animations.vehicles.size),0);
  });
  await check('browser console cleanliness',async()=>{assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.consoleErrors,[]);});
  report.status='PASS';
}catch(error){report.status='FAIL';report.error=error.stack;process.exitCode=1;}
finally{await fs.writeFile(path.join(repoRoot,'artifacts/factory3d/animation-verification.json'),JSON.stringify(report,null,2));await runtime.close();}
console.log(JSON.stringify({status:report.status,checks:report.checks.map(({name,ok,error})=>({name,ok,error})),error:report.error,report:'artifacts/factory3d/animation-verification.json'},null,2));
