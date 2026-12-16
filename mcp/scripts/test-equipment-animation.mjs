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
  await page.evaluate(()=>document.body.classList.add('landing-hidden','sidebar-hidden','timeline-hidden'));
  await page.locator('#visualizationTab3D').click();await page.waitForFunction(()=>App.view3d.viewer?.active);
  await page.locator('#aiPanelClose').click();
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
      const object=animationObject,viewer=App.view3d.viewer,robot=viewer.animations.robots.get(object.id),rows=[];
      for(const progress of [0.05,0.42,0.92]){
        showAnimationState([{id:'robot-probe',nodeId:object.nodeId,from:object.nodeId,to:object.nodeId,connectionId:null,stationary:true,
          processing:true,signal:false,operation:'process',operationId:'probe-operation',operationProgress:progress,progress:1,slot:0}]);
        const entry=viewer.works.entries.get('robot-probe');
        rows.push({state:robot.state,id:robot.workId,parent:entry.mesh.parent===robot.tool,distance:BABYLON.Vector3.Distance(entry.mesh.getAbsolutePosition(),robot.tool.getAbsolutePosition()),
          pose:robot.joints.map(joint=>joint.rotation.asArray())});
      }
      return {rows,coreUnchanged:JSON.stringify(App.serializeGraphDataForSave())===animationBaseline};
    });
    assert.deepEqual(result.rows.map(row=>row.state),['LOAD','PROCESS','UNLOAD']);
    for(const row of result.rows){assert.equal(row.id,'robot-probe');assert.equal(row.parent,true,JSON.stringify(row));assert.ok(row.distance<0.025,JSON.stringify(row));}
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
  await page.evaluate(()=>{App.view3d.viewer.options.getState=()=>App.getVisualizationState();App.view3d.syncActivity(true);});
  await check('live Core processing drives the default robot without spawning AGVs for instant handoffs',async()=>{
    await runtime.setPlaybackSpeed(1,false);await runtime.startSimulation();
    await page.waitForFunction(()=>[...App.view3d.viewer.animations.robots.values()].some(robot=>robot.state==='PROCESS'&&robot.workId&&App.view3d.viewer.works.entries.get(robot.workId)?.mesh.parent===robot.tool));
    const before=await page.evaluate(()=>{const viewer=App.view3d.viewer,robot=[...viewer.animations.robots.values()].find(robot=>robot.state==='PROCESS');return {id:robot.workId,progress:viewer.works.entries.get(robot.workId).work.operationProgress,pose:robot.joints.map(joint=>joint.rotation.asArray())};});
    await page.waitForTimeout(140);
    const after=await page.evaluate(id=>{const viewer=App.view3d.viewer;return {progress:viewer.works.entries.get(id)?.work.operationProgress,vehicles:viewer.animations.vehicles.size};},before.id);
    assert.ok(after.progress>before.progress);assert.equal(after.vehicles,0);
    await runtime.stopSimulation();await page.waitForFunction(()=>!App.view3d.viewer.state.running);
    await page.locator('[data-camera3d="perspective"]').click();await page.locator('[data-camera3d="fit"]').click();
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
    assert.ok(after);assert.ok(Math.hypot(...after.map((value,index)=>value-before.position[index]))>0.1);await runtime.stopSimulation();return {before:before.position,after};
  });
  await check('animation / transport controls persist and support undo / redo',async()=>{
    await page.waitForFunction(()=>App.view3d.viewer.scene.isReady());
    await page.locator('[data-world-mode="edit"]').click();
    const objectId=await page.evaluate(()=>{const store=App.factoryLayout3D,object=store.objectForNode(App.graph._nodes[2].id);App.view3d.editor.select(object.id);return object.id;});
    await page.locator('[data-field="animation"]').selectOption('none');await page.locator('[data-object-form] button[type="submit"]').click();
    assert.equal(await page.evaluate(id=>App.factoryLayout3D.object(id).animation.type,objectId),'none');
    await page.evaluate(()=>App.factoryLayout3D.undo());assert.equal(await page.evaluate(id=>App.factoryLayout3D.object(id).animation.type,objectId),'robot');
    await page.evaluate(()=>App.factoryLayout3D.redo());
    const connectionId=await page.evaluate(()=>App.getVisualizationState().connections[0].id);
    await page.locator('[data-field="connection"]').selectOption(String(connectionId));await page.locator('[data-field="transport"]').selectOption('direct');
    const saved=await page.evaluate(()=>App.serializeGraphDataForSave());
    assert.equal(saved.extra.factory3d.objects.find(object=>object.id===objectId).animation.type,'none');
    assert.equal(saved.extra.factory3d.routes.find(route=>route.connectionId===connectionId).transport,'direct');
    await page.evaluate(saved=>App.applyGraphData(saved,{source:'file'}),saved);
    assert.equal(await page.evaluate(id=>App.factoryLayout3D.object(id).animation.type,objectId),'none');
    assert.equal(await page.evaluate(id=>App.factoryLayout3D.getData().routes.find(route=>route.connectionId===id).transport,connectionId),'direct');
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
