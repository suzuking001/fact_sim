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
      show([work(source,incoming,0.98)]);
      const previousPiece = viewer.works.entries.get('welding-work').mesh;
      show([work(jig,incoming,0.02)],[recovery]);
      const piece = viewer.works.entries.get('welding-work').mesh;
      const upstream = viewer.animations.robots.get(objects[0].id);
      const loading = cell.state === 'LOAD' && open() && arcsOff() && piece === previousPiece && piece.parent === upstream.tool;
      show([work(jig,incoming,0.29)],[recovery]);
      const closing = cell.state === 'CLAMP' && !closed() && arcsOff();
      show([work(jig,incoming,0.34)],[recovery]);
      const seat = piece.getWorldPosition(new T.Vector3());
      const diagnostics = {seat:seat.toArray(),seated:cell.state,visualFloor:upstream.returnMotion?.visualFloor,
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
      const loadsWithoutRecovery = cell.state === 'LOAD' && fallbackMesh.parent === upstream.tool;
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
  await check('the robot uses the reachable quarter positions through pickup, wait, placement and return',async()=>{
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
      sample('approach',[{...work,operationProgress:0.1}]);
      sample('pickup',[{...work,operationProgress:0.2}]);
      sample('processingCenter',[{...work,operationProgress:0.5}]);
      sample('waitingOutput',[{...work,processing:false,stationary:true,waitingOutput:true,operationProgress:1}]);
      sample('placing',[],[{...recovery,progress:0.1}]);
      sample('placement',[],[{...recovery,progress:0.2}]);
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
    assert.ok(Math.abs(range.waitOutput.x - range.placement.x / 2) < 0.004);
    assert.equal(nearby.pickup.x,-0.7);assert.equal(nearby.placement.x,0.95);
    assert.ok(nearby.pickupLift && nearby.pickupLift.y > nearby.pickup.y);
    assert.equal(rows.approach.holding,false);assert.ok(close(rows.approach.work,range.pickup));
    for(const phase of ['pickup','processingCenter','waitingOutput','placing']){
      assert.equal(rows[phase].holding,true);assert.equal(rows[phase].sameMesh,true);
    }
    assert.equal(rows.placement.holding,false);assert.ok(close(rows.placement.work,range.placement));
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
        const displayed=entry.mesh.getWorldPosition(new FactSim3D.THREE.Vector3());
        rows.push({id:vehicle.workId,state:vehicle.state,parent:entry.mesh.parent===vehicle.loadAnchor,position:[displayed.x,displayed.y,-displayed.z],
          heading:vehicle.root.rotation.y,floor:vehicle.root.position.y,distance:entry.mesh.getWorldPosition(new FactSim3D.THREE.Vector3()).distanceTo(vehicle.loadAnchor.getWorldPosition(new FactSim3D.THREE.Vector3()))});
      }
      return rows;
    });
    for(const row of result){assert.equal(row.id,'agv-probe');assert.equal(row.parent,true);assert.equal(row.state,'TRANSPORT');assert.equal(row.floor,0);assert.ok(row.distance<1e-5);}
    assert.ok(Math.abs(result[0].position[0]-2)<1e-6);assert.ok(Math.abs(result[1].position[2]-2)<1e-6);
    assert.ok(Math.abs(result[0].heading-result[1].heading)>1);return result;
  });
  await check('a Work keeps one mesh and label from AGV delivery through robot processing and departure',async()=>{
    const result=await page.evaluate(()=>{
      const viewer=App.view3d.viewer,object=animationObject,robot=viewer.animations.robots.get(object.id);
      const incoming=animationState.connections.find(row=>row.to===object.nodeId),outgoing=animationState.connections.find(row=>row.from===object.nodeId);
      const onRoute=(connection,progress)=>({...agvWork,connectionId:connection.id,from:connection.from,to:connection.to,nodeId:connection.to,progress});
      showAnimationState([onRoute(incoming,0.98)]);
      const vehicle=viewer.animations.vehicles.get('work:agv-probe'),mesh=viewer.works.entries.get('agv-probe').mesh;
      const label=viewer.labels.workLabels.get('agv-probe');
      const T=FactSim3D.THREE;
      const labelFollowsWork=()=>{
        viewer.labels.prepare(viewer.camera.camera,viewer.camera.radius,viewer.canvas.clientHeight);
        const current=viewer.labels.workLabels.get('agv-probe');
        const position=mesh.getWorldPosition(new T.Vector3());
        return current===label && current.mesh.position.distanceTo(position.add(new T.Vector3(0,0.21,0)))<1e-6;
      };
      const followsAGV=labelFollowsWork();
      const beforeHandoff={robot:robot.state,workId:robot.workId,vehicle:vehicle.state,attached:mesh.parent===vehicle.loadAnchor,vehicles:viewer.animations.vehicles.size};
      showAnimationState([{...agvWork,connectionId:null,nodeId:object.nodeId,from:object.nodeId,to:object.nodeId,
        stationary:true,processing:true,operation:'process',operationId:'handoff-process',operationProgress:0.42,progress:1},
        {...onRoute(outgoing,0.4),id:'recovery-probe',operation:'recovery',signal:true}]);
      const afterHandoff={robot:robot.state,workId:robot.workId,attached:mesh.parent===robot.tool,
        sameMesh:viewer.works.entries.get('agv-probe').mesh===mesh,vehicles:viewer.animations.vehicles.size,works:viewer.works.entries.size};
      const followsRobot=labelFollowsWork();
      animationState.running=false;viewer.update(animationState);viewer.works.render(performance.now()+100);viewer.animations.render();
      const before=robot.joints.map(joint=>joint.rotation.toArray().slice(0,3));
      for(let i=0;i<4;i++){viewer.works.render(performance.now()+1000+i*100);viewer.animations.render();}
      const frozen=JSON.stringify(before)===JSON.stringify(robot.joints.map(joint=>joint.rotation.toArray().slice(0,3)));
      showAnimationState([onRoute(outgoing,0.05)]);
      const leaving=viewer.animations.vehicles.get('work:agv-probe');
      const afterDeparture={robot:robot.state,workId:robot.workId,attached:mesh.parent===leaving.loadAnchor,
        sameMesh:viewer.works.entries.get('agv-probe').mesh===mesh,vehicles:viewer.animations.vehicles.size};
      const followsDeparture=labelFollowsWork();
      let textureDisposed=false,materialDisposed=false;
      label.texture.addEventListener('dispose',()=>{textureDisposed=true;});
      label.mesh.material.addEventListener('dispose',()=>{materialDisposed=true;});
      showAnimationState([]);const idle=robot.state,rest=robot.joints.map(joint=>joint.rotation.toArray().slice(0,3));animationState.time+=50;viewer.update(animationState);viewer.animations.render();
      return {beforeHandoff,afterHandoff,afterDeparture,frozen,idle,idleFrozen:JSON.stringify(rest)===JSON.stringify(robot.joints.map(joint=>joint.rotation.toArray().slice(0,3))),
        followsAGV,followsRobot,followsDeparture,labelRemoved:!viewer.labels.workLabels.has('agv-probe') && !label.mesh.parent && textureDisposed && materialDisposed,
        workRemoved:!viewer.works.entries.has('agv-probe'),vehicles:viewer.animations.vehicles.size,coreUnchanged:JSON.stringify(App.serializeGraphDataForSave())===animationBaseline};
    });
    assert.deepEqual(result.beforeHandoff,{robot:'IDLE',workId:null,vehicle:'DROP',attached:true,vehicles:1});
    assert.deepEqual(result.afterHandoff,{robot:'PROCESS',workId:'agv-probe',attached:true,sameMesh:true,vehicles:0,works:1});
    assert.deepEqual(result.afterDeparture,{robot:'IDLE',workId:null,attached:true,sameMesh:true,vehicles:1});
    assert.ok(result.followsAGV && result.followsRobot && result.followsDeparture && result.labelRemoved);
    assert.equal(result.frozen,true);assert.equal(result.idle,'IDLE');assert.equal(result.idleFrozen,true);
    assert.equal(result.workRemoved,true);assert.equal(result.vehicles,0);assert.equal(result.coreUnchanged,true);return result;
  });
  await check('AGV and walking entity types drive their own floor motion and labels', async()=>{
    const result = await page.evaluate(()=>{
      const viewer = App.view3d.viewer, T = FactSim3D.THREE;
      const connection = animationState.connections.find(link => link.to === animationObject.nodeId);
      const mobile = (id,animation3d,progress) => ({
        ...agvWork,id,animation3d,from:connection.from,to:connection.to,nodeId:connection.to,
        connectionId:connection.id,progress
      });
      showAnimationState([mobile('vehicle','agv',0.12),mobile('worker','worker',0.23)]);
      const agv = viewer.works.entries.get('vehicle'), worker = viewer.works.entries.get('worker');
      const wheel = agv.animator.wheels[0].rotation.x;
      showAnimationState([mobile('vehicle','agv',0.17),mobile('worker','worker',0.33)]);
      const unassisted = viewer.animations.vehicles.size === 0 && agv.mesh.parent === viewer.world && worker.mesh.parent === viewer.world;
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
  await check('worker faces its actual displacement through a right-angle turn', async()=>{
    const result = await page.evaluate(()=>{
      const viewer = App.view3d.viewer, T = FactSim3D.THREE;
      const route = {id:'worker-turn',floorFrom:0,floorTo:0,points:[
        {x:0,y:0,z:0},{x:4,y:0,z:0},{x:4,y:0,z:4}
      ]};
      const base = animationState;
      const start = performance.now();
      const rows = [];
      let previous;
      for(const [index,progress] of [0.37,0.48,0.505,0.56,0.7].entries()){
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
          rows.push({alignment:forward.dot(displacement),footHeight:Math.min(...soles)});
        }
        previous = current;
      }
      viewer.update(base);
      return rows;
    });
    assert.ok(result.every(row => row.alignment > 0.999 && Math.abs(row.footHeight) < 0.015),JSON.stringify(result));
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
  await check('entity and equipment colors reach the painted surfaces', async()=>{
    const result = await page.evaluate(()=>{
      const viewer = App.view3d.viewer, base = animationState;
      const connection = {...base.connections[0],transport:'agv'};
      const worker = {id:'color-worker',animation3d:'worker',modelColor:'#558c5c',contents:['cargo'],
        contentColors:{cargo:'#c95852'},position:{x:0,y:0,z:0},stationary:true,progress:1,operationProgress:1};
      const entityAGV = {...worker,id:'color-agv',animation3d:'agv',contents:[],modelColor:'#8c6aad'};
      const box = {...worker,id:'color-box',animation3d:'box',contents:[],modelColor:'#dc844c'};
      const carried = {id:'color-transport',nodeId:connection.to,connectionId:connection.id,
        progress:0.55,operationProgress:0.55,position:FactSim3D.pointOnRoute(connection.points,0.55)};
      const state = {...base,running:false,works:[worker,entityAGV,box,carried],connections:[connection],
        nodes:base.nodes.map(node => node.nodeId === connection.to ? {...node,animation:{type:'agv',color:'#29958e'}} : node)};
      viewer.update(state);
      viewer.works.renderCargo(performance.now());
      const entry = viewer.works.entries.get(worker.id);
      const colors = {
        vest:entry.animator.vest.material.color.getHexString(),
        cargo:viewer.works.cargo.parcels.get('cargo').box.material.color.getHexString(),
        entityAGV:viewer.works.entries.get(entityAGV.id).animator.chassis.material.color.getHexString(),
        equipmentAGV:viewer.animations.vehicles.get('work:' + carried.id).chassis.material.color.getHexString(),
        box:viewer.works.entries.get(box.id).mesh.children[0].material.color.getHexString()
      };
      viewer.update({...state,works:[{...worker,modelColor:undefined},entityAGV,box,carried]});
      colors.reset = entry.animator.vest.material === viewer.works.workerAssets.materials.vest && entry === viewer.works.entries.get(worker.id);
      viewer.update(base);
      return colors;
    });
    assert.deepEqual(result,{vest:'558c5c',cargo:'c95852',entityAGV:'8c6aad',equipmentAGV:'29958e',box:'dc844c',reset:true});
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
      let now = start, sample = 0;
      const update = works => {
        now = start + ++sample * 700;
        viewer.update({...base,time:base.time + sample,connections:[route],works,running:true},now);
      };
      const render = ms => {
        viewer.works.render(now + ms); viewer.animations.render(); viewer.works.renderCargo(now + ms);
      };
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
      return {receives,carries,distinct,count,passes,received,released,finishes,cleaned:cargo.parcels.size === 0};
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
        return vehicle.root.position.toArray();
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
    const after=await page.evaluate(id=>{const viewer=App.view3d.viewer;return {progress:viewer.works.entries.get(id)?.work.operationProgress,vehicles:viewer.animations.vehicles.size};},before.id);
    assert.ok(after.progress>before.progress);assert.equal(after.vehicles,0);
    await page.waitForFunction(id=>{
      const viewer=App.view3d.viewer, robot=[...viewer.animations.robots.values()][0];
      const entry=viewer.works.entries.get(id);
      return robot.state==='RECOVERY' && !robot.workId && robot.returnMotion.current>FactSim3D.robotPlacementEnd &&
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
    const before=await page.evaluate(()=>{const vehicle=[...App.view3d.viewer.animations.vehicles.values()].find(vehicle=>vehicle.state==='TRANSPORT');return {id:vehicle.workId,position:vehicle.root.position.toArray()};});
    await page.waitForTimeout(150);const after=await page.evaluate(id=>App.view3d.viewer.animations.vehicles.get('work:'+id)?.root.position.toArray(),before.id);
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
  await check('browser console cleanliness',async()=>{assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.consoleErrors,[]);});
  report.status='PASS';
}catch(error){report.status='FAIL';report.error=error.stack;process.exitCode=1;}
finally{await fs.writeFile(path.join(repoRoot,reportPath),JSON.stringify(report,null,2));await runtime.close();}
console.log(JSON.stringify({status:report.status,checks:report.checks.map(({name,ok,error})=>({name,ok,error})),error:report.error,report:reportPath},null,2));
