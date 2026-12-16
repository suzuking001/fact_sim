import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FactSimRuntime } from '../dist/fact-sim-runtime.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const runtime = new FactSimRuntime({ repoRoot, preferredPort:0 });
const report = { date:new Date().toISOString(), checks:[], pageErrors:[], consoleErrors:[] };
await fs.mkdir(path.join(repoRoot, 'artifacts/factory3d'), { recursive:true });
await fs.mkdir(path.join(repoRoot, 'tmp'), { recursive:true });
async function check(name, fn){
  console.log('Checking: ' + name);
  try { const detail = await fn(); report.checks.push({ name, ok:true, detail }); }
  catch(error){ report.checks.push({ name, ok:false, error:error.stack }); throw error; }
}
try {
  const page = await runtime.ensureReady();
  page.on('pageerror', error => report.pageErrors.push(error.message));
  page.on('console', message => { if(['error','warning'].includes(message.type())) report.consoleErrors.push(message.text()); });
  await runtime.reloadPage(); await runtime.loadExample('simple'); await runtime.stopSimulation();
  await page.setViewportSize({ width:1440, height:1100 });
  await page.evaluate(() => { document.body.classList.add('landing-hidden','sidebar-hidden','timeline-hidden'); });
  await page.locator('#visualizationTab3D').click(); await page.waitForFunction(() => App.view3d.viewer?.active);
  await page.locator('#aiPanelClose').click();
  const project = (kind, id) => page.evaluate(({ kind, id }) => {
    const viewer = App.view3d.viewer, B = BABYLON;
    const position = kind === 'object' ? viewer.nodes.entries.get(id).mesh.getAbsolutePosition() : new B.Vector3(id.x,id.y,id.z);
    const camera = viewer.scene.activeCamera;
    const transform = camera.getViewMatrix().multiply(camera.getProjectionMatrix());
    const projected = B.Vector3.Project(position, B.Matrix.Identity(), transform, camera.viewport.toGlobal(viewer.engine.getRenderWidth(), viewer.engine.getRenderHeight()));
    const rect = viewer.canvas.getBoundingClientRect();
    return { x:rect.left + projected.x * rect.width / viewer.engine.getRenderWidth(), y:rect.top + projected.y * rect.height / viewer.engine.getRenderHeight() };
  }, {kind,id});
  const object = id => page.evaluate(id => JSON.parse(JSON.stringify(App.factoryLayout3D.object(id))), id);
  const press = async key => { await page.locator('#view3dCanvas').focus(); await page.keyboard.press(key); };
  const field = name => page.locator(`#factory3dEditor [data-field="${name}"]`);
  const setVector = async (name, vector) => {
    for(const axis of ['x','y','z']) await page.locator(`#factory3dEditor [data-vector="${name}"][data-axis="${axis}"]`).fill(String(vector[axis]));
  };
  const firstId = await page.evaluate(() => App.factoryLayout3D.objectForNode(App.graph._nodes[1].id).id);
  await check('one-time migration and independent graph / spatial coordinates', async () => {
    const result = await page.evaluate(() => {
      const store = App.factoryLayout3D, node = App.graph._nodes[1], object = store.objectForNode(node.id), before = {...object.position};
      const logical = App.visualization.getLogicalState();
      node.pos[0] += 900; node.size[0] += 150; const after = App.getVisualizationState().nodes.find(row => row.id === object.id).position;
      const graphBefore = [...node.pos]; store.update(object.id, { position:{x:3,y:0,z:3} });
      return { before,after,graphBefore,graphAfter:[...node.pos], hasGraphCoordinates:logical.nodes.some(node => 'position' in node || 'size' in node), schema:store.getData().schemaVersion };
    });
    assert.deepEqual(result.before,result.after); assert.deepEqual(result.graphBefore,result.graphAfter); assert.equal(result.hasGraphCoordinates,false); assert.equal(result.schema,1);
    return result;
  });
  await check('Graph history and simulation Reset preserve spatial history', async () => {
    const result=await page.evaluate(id=>{
      const store=App.factoryLayout3D, nodeId=store.object(id).nodeId, before={...store.object(id).position};
      resetHistory(); const graphBefore=App.graph.getNodeById(nodeId).pos[0];
      App.graph.getNodeById(nodeId).pos[0]+=50; pushHistory(); flushHistory();
      store.update(id,{position:{...before,x:before.x+1}}); const spatialCount=store.undoStack.length;
      pushHistory(); flushHistory(); const graphCount=App.history.undo.length;
      undo(); const graphRestored=App.graph.getNodeById(nodeId).pos[0];
      const heldPosition={...store.getData().objects.find(row=>row.id===id).position}, historyHeld=store.undoStack.length===spatialCount;
      store.undo(); const spatialRestored={...store.object(id).position}; redo();
      store.update(id,{position:{...before,z:before.z+1}}); const count=store.undoStack.length;
      App.restoreInitialGraphState(); store.getData(); const resetHistoryHeld=store.undoStack.length===count;
      store.undo();
      return {before,graphBefore,graphRestored,graphCount,heldPosition,historyHeld,spatialRestored,resetHistoryHeld,resetUndoPosition:{...store.object(id).position}};
    },firstId);
    assert.equal(result.graphCount,2); assert.equal(result.graphRestored,result.graphBefore);
    assert.equal(result.heldPosition.x,result.before.x+1); assert.equal(result.historyHeld,true);
    assert.deepEqual(result.spatialRestored,result.before); assert.equal(result.resetHistoryHeld,true); assert.deepEqual(result.resetUndoPosition,result.before);
    return result;
  });
  await check('VIEW is read-only; 3D mouse help and NX-style camera gestures', async () => {
    const help = page.locator('#view3dMouseHelp');
    assert.equal(await help.isVisible(),true);
    assert.equal(await help.evaluate(element => getComputedStyle(element).pointerEvents),'none');
    const language = await page.evaluate(() => { const current = App.i18n.language; App.i18n.setLanguage('ja'); return current; });
    assert.match(await help.innerText(),/中ボタンドラッグ/);
    await page.evaluate(language => App.i18n.setLanguage(language),language);
    await page.locator('[data-camera3d="top"]').click(); await page.locator('[data-camera3d="fit"]').click();
    const before = await object(firstId), point = await project('object',firstId);
    await page.mouse.move(point.x,point.y); await page.mouse.down(); await page.mouse.move(point.x+35,point.y+20,{steps:6}); await page.mouse.up();
    assert.deepEqual((await object(firstId)).position,before.position);
    const rect = await page.locator('#view3dCanvas').boundingBox();
    const drag = async (...buttons) => {
      await page.mouse.move(rect.x+200,rect.y+150);
      for(const button of buttons) await page.mouse.down({button});
      await page.mouse.move(rect.x+265,rect.y+175,{steps:8});
      for(const button of buttons.reverse()) await page.mouse.up({button});
    };
    const orbit = () => page.evaluate(() => {
      const {alpha,beta,radius,target} = App.view3d.viewer.camera.camera;
      return {alpha,beta,radius,target:target.asArray()};
    });
    const topBefore = await orbit();
    await page.keyboard.down('Shift'); await drag('middle'); await page.keyboard.up('Shift');
    const topAfter = await orbit();
    assert.notDeepEqual(topAfter.target,topBefore.target);
    assert.equal(topAfter.alpha,topBefore.alpha); assert.equal(topAfter.radius,topBefore.radius);
    await page.evaluate(() => App.view3d.editor.select(null));
    await page.locator('[data-camera3d="perspective"]').click();
    const orbitBefore = await orbit();
    await drag('right'); assert.deepEqual(await orbit(),orbitBefore);
    await drag('middle');
    const rotated = await orbit();
    assert.ok(Math.abs(rotated.alpha-orbitBefore.alpha)>0.02);
    assert.notEqual(rotated.beta,orbitBefore.beta);
    assert.deepEqual(rotated.target,orbitBefore.target);
    for(const buttons of [['middle','right'],['right','middle']]){
      const panBefore = await orbit(), projected = await project('object',firstId);
      await drag(...buttons);
      const panAfter = await orbit(), moved = await project('object',firstId);
      assert.ok(moved.x > projected.x + 10 && moved.y > projected.y + 5);
      assert.notDeepEqual(panAfter.target,panBefore.target);
      assert.equal(panAfter.alpha,panBefore.alpha); assert.equal(panAfter.beta,panBefore.beta); assert.equal(panAfter.radius,panBefore.radius);
    }
    assert.deepEqual((await object(firstId)).position,before.position);
    const radius = (await orbit()).radius;
    await page.mouse.wheel(0,-120);
    await page.waitForFunction(radius => App.view3d.viewer.camera.camera.radius < radius,radius);
    await page.locator('[data-camera3d="free"]').click();
    const free = () => page.evaluate(() => {
      const {position,rotation} = App.view3d.viewer.camera.camera;
      return {position:position.asArray(),rotation:rotation.asArray()};
    });
    const freeBefore = await free();
    await drag('middle','right');
    const freePanned = await free();
    assert.notDeepEqual(freePanned.position,freeBefore.position);
    assert.deepEqual(freePanned.rotation,freeBefore.rotation);
    await drag('middle');
    const cameraBefore = await free();
    assert.notDeepEqual(cameraBefore.rotation,freePanned.rotation);
    await page.locator('#view3dCanvas').focus(); await page.keyboard.down('w'); await page.waitForTimeout(180); await page.keyboard.up('w');
    const cameraAfter = await free();
    assert.ok(Math.hypot(...cameraAfter.position.map((value,index)=>value-cameraBefore.position[index]))>0.25);
    assert.equal(await page.evaluate(()=>App.view3d.viewer.scene.activeCamera===App.view3d.viewer.camera.freeCamera),true);
  });
  await check('orbit and top rotation keep the selected equipment fixed on screen', async () => {
    const ids = await page.evaluate(() => [App.graph._nodes[0], App.graph._nodes.at(-1)]
      .map(node => App.factoryLayout3D.objectForNode(node.id).id));
    const camera = () => page.evaluate(() => {
      const {alpha,beta,radius,target} = App.view3d.viewer.camera.camera;
      return {alpha,beta,radius,target:target.asArray()};
    });
    const displacement = (point,before) => Math.hypot(point.x - before.x,point.y - before.y);
    const rect = await page.locator('#view3dCanvas').boundingBox();
    for(const [mode,id,otherId] of [['perspective',ids[0],ids[1]],['perspective',ids[1],ids[0]],['top',ids[0],ids[1]]]){
      await page.locator(`[data-camera3d="${mode}"]`).click();
      const pivot = await project('object',id), other = await project('object',otherId), before = await camera();
      await page.mouse.click(pivot.x,pivot.y);
      await page.waitForFunction(id => App.view3d.editor.selectedObjectId === id,id);
      assert.deepEqual(await camera(),before);
      await page.mouse.move(rect.x+140,rect.y+140); await page.mouse.down({button:'middle'});
      await page.mouse.move(rect.x+220,rect.y+175,{steps:8}); await page.mouse.up({button:'middle'});
      const after = await camera();
      assert.ok(Math.abs(after.alpha - before.alpha)>0.02);
      assert.equal(after.radius,before.radius);
      assert.ok(displacement(await project('object',id),pivot)<1,`${mode} pivot drift for ${id}`);
      assert.ok(displacement(await project('object',otherId),other)>10,`${mode} should rotate around ${id}`);
    }
    await page.mouse.click(rect.x+25,rect.y+90);
    await page.waitForFunction(() => App.view3d.editor.selectedObjectId === null);
    const before = await camera();
    await page.mouse.move(rect.x+140,rect.y+140); await page.mouse.down({button:'middle'});
    await page.mouse.move(rect.x+220,rect.y+140,{steps:8}); await page.mouse.up({button:'middle'});
    const after = await camera();
    assert.notEqual(after.alpha,before.alpha);
    assert.deepEqual(after.target,before.target);
  });
  await page.locator('[data-camera3d="top"]').click(); await page.locator('[data-camera3d="fit"]').click();
  await page.locator('[data-world-mode="edit"]').click();
  await check('left drag grid snapping and spatial undo / redo', async () => {
    const before = await object(firstId), graphBefore = await page.evaluate(()=>App.graph._nodes.map(node=>[...node.pos]));
    const point = await project('object',firstId);
    await page.mouse.move(point.x,point.y); await page.mouse.down(); await page.mouse.move(point.x+70,point.y+45,{steps:10}); await page.mouse.up();
    const after = await object(firstId); assert.notDeepEqual(after.position,before.position);
    assert.ok(['x','z'].every(axis=>Math.abs(after.position[axis]*4-Math.round(after.position[axis]*4))<1e-7));
    assert.deepEqual(await page.evaluate(()=>App.graph._nodes.map(node=>[...node.pos])),graphBefore);
    await press('Control+z'); assert.deepEqual((await object(firstId)).position,before.position);
    await press('Control+y'); assert.deepEqual((await object(firstId)).position,after.position);
    return {before:before.position,after:after.position};
  });
  await check('rotate / scale gizmos, keyboard rotation and model transform history', async () => {
    await page.locator('[data-tool="rotate"]').click();
    assert.equal(await page.evaluate(()=>App.view3d.editor.gizmos.rotationGizmoEnabled && !!App.view3d.editor.gizmos.attachedNode),true);
    const before = await object(firstId); await press('e'); assert.equal((await object(firstId)).rotation.y,before.rotation.y+15);
    await press('Control+z'); assert.equal((await object(firstId)).rotation.y,before.rotation.y);
    await page.locator('[data-camera3d="perspective"]').click();
    await page.locator('[data-tool="scale"]').click();
    assert.equal(await page.evaluate(()=>App.view3d.editor.gizmos.scaleGizmoEnabled),true);
    await page.waitForTimeout(80);
    const handle = await page.evaluate(() => {
      const editor=App.view3d.editor,viewer=editor.viewer,B=BABYLON;
      const mesh=editor.gizmos.gizmos.scaleGizmo.xGizmo._rootMesh.getChildMeshes().at(-1);
      const point=B.Vector3.Project(mesh.getBoundingInfo().boundingBox.centerWorld,B.Matrix.Identity(),viewer.scene.getTransformMatrix(),viewer.scene.activeCamera.viewport.toGlobal(viewer.engine.getRenderWidth(),viewer.engine.getRenderHeight()));
      const rect=viewer.canvas.getBoundingClientRect();
      return {x:rect.left+point.x*rect.width/viewer.engine.getRenderWidth(),y:rect.top+point.y*rect.height/viewer.engine.getRenderHeight()};
    });
    await page.mouse.move(handle.x,handle.y); await page.mouse.down(); await page.mouse.move(handle.x+65,handle.y,{steps:8}); await page.mouse.up();
    assert.notDeepEqual((await object(firstId)).scale,before.scale); await press('Control+z'); assert.deepEqual((await object(firstId)).scale,before.scale);
    await setVector('rotation',{x:20,y:35,z:15}); await setVector('scale',{x:1.5,y:0.8,z:1.2});
    await field('model').fill('unregistered-model'); await page.locator('[data-object-form] button[type="submit"]').click();
    assert.deepEqual((await object(firstId)).scale,{x:1.5,y:0.8,z:1.2}); assert.equal((await object(firstId)).model,'unregistered-model');
    await press('Control+z'); assert.deepEqual((await object(firstId)).scale,before.scale); assert.equal((await object(firstId)).model,before.model);
    await press('Control+y'); assert.equal((await object(firstId)).model,'unregistered-model');
    await page.locator('[data-tool="move"]').click();
    await page.locator('[data-camera3d="top"]').click(); await page.locator('[data-camera3d="fit"]').click();
  });
  let decorationId;
  await check('library ghost placement, duplicate / delete and unique binding', async () => {
    const before = await page.evaluate(()=>App.factoryLayout3D.getData().objects.length);
    await field('library').selectOption('wall'); await page.locator('[data-action="place"]').click();
    const point = await project('point',{x:2,y:0,z:5}); await page.mouse.move(point.x,point.y);
    assert.equal(await page.evaluate(()=>!!App.view3d.editor.placement?.position),true);
    await page.mouse.click(point.x,point.y);
    decorationId = await page.evaluate(()=>App.view3d.editor.selectedObjectId);
    assert.ok(decorationId); assert.equal((await object(decorationId)).nodeId,null); assert.equal((await object(decorationId)).equipmentType,'wall');
    assert.equal(await page.evaluate(()=>App.factoryLayout3D.getData().objects.length),before+1);
    await press('Control+d'); const duplicateId = await page.evaluate(()=>App.view3d.editor.selectedObjectId);
    assert.notEqual(duplicateId,decorationId); assert.equal((await object(duplicateId)).nodeId,null);
    const graphNodes = await page.evaluate(()=>App.graph._nodes.length); await press('Delete');
    assert.equal(await page.evaluate(()=>App.graph._nodes.length),graphNodes);
    assert.equal(await page.evaluate(id=>!!App.factoryLayout3D.object(id),duplicateId),false);
    await press('Control+z'); assert.ok(await object(duplicateId)); await press('Control+z');
    assert.equal(await page.evaluate(id=>!!App.factoryLayout3D.object(id),duplicateId),false);
    await page.evaluate(id=>App.view3d.editor.select(id),decorationId);
    const nodeId = await page.evaluate(()=>App.graph._nodes[1].id); await field('binding').selectOption(String(nodeId));
    await page.locator('[data-object-form] button[type="submit"]').click();
    assert.equal((await object(decorationId)).nodeId,nodeId); assert.equal((await object(firstId)).nodeId,null);
    assert.equal(await page.evaluate(id=>App.factoryLayout3D.getData().objects.filter(row=>row.nodeId===id).length,nodeId),1);
    await press('Control+z'); assert.equal((await object(decorationId)).nodeId,null); assert.equal((await object(firstId)).nodeId,nodeId);
    await page.evaluate(id=>App.view3d.editor.select(id),firstId); await press('Delete');
    assert.equal(await page.evaluate(id=>!!App.factoryLayout3D.object(id),firstId),false);
    await page.waitForTimeout(150); assert.equal(await page.evaluate(id=>!!App.factoryLayout3D.object(id),firstId),false);
    assert.equal(await page.evaluate(()=>App.graph._nodes.length),graphNodes); await press('Control+z');
    return {decorationId,graphNodes};
  });
  await check('local port editing matches Babylon all-axis scaled transforms', async () => {
    await page.evaluate(id=>App.view3d.editor.select(id),firstId);
    await page.locator('[data-port-section] summary').click(); await field('port').selectOption('output');
    await setVector('port',{x:1.2,y:0.8,z:-0.4}); await page.locator('[data-port-form] button[type="submit"]').click();
    const result = await page.evaluate(id=>{
      const object=App.factoryLayout3D.object(id), B=BABYLON;
      const matrix=B.Matrix.Compose(new B.Vector3(object.scale.x,object.scale.y,object.scale.z), B.Quaternion.RotationYawPitchRoll(object.rotation.y*Math.PI/180,object.rotation.x*Math.PI/180,object.rotation.z*Math.PI/180),new B.Vector3(object.position.x,object.position.y,object.position.z));
      const expected=B.Vector3.TransformCoordinates(new B.Vector3(1.2,0.8,-0.4),matrix), actual=FactSim3D.portPosition(object,'output');
      return {local:object.ports.output,distance:B.Vector3.Distance(expected,new B.Vector3(actual.x,actual.y,actual.z))};
    },firstId);
    assert.deepEqual(result.local,{x:1.2,y:0.8,z:-0.4}); assert.ok(result.distance<1e-5); return result;
  });
  let connectionId;
  await check('route points add, drag, edit, remove and undo independently', async () => {
    connectionId=await page.evaluate(()=>App.getVisualizationState().connections[0].id);
    await field('connection').selectOption(String(connectionId)); await page.locator('[data-action="add-point"]').click();
    const point=await project('point',{x:0,y:0,z:4}); await page.mouse.click(point.x,point.y);
    const readPoints=()=>page.evaluate(id=>App.factoryLayout3D.getData().routes.find(row=>row.connectionId===id).points,connectionId);
    assert.equal((await readPoints()).length,1); assert.equal(await page.evaluate(()=>App.view3d.editor.routes.handles.length),1);
    const before=(await readPoints())[0], handle=await project('point',before);
    await page.mouse.move(handle.x,handle.y); await page.mouse.down(); await page.mouse.move(handle.x+40,handle.y+35,{steps:8}); await page.mouse.up();
    assert.notDeepEqual((await readPoints())[0],before); assert.equal((await readPoints())[0].y,before.y);
    await press('Control+z'); assert.deepEqual((await readPoints())[0],before);
    await setVector('waypoint',{x:2,y:1,z:7}); await page.locator('[data-route-form] button[type="submit"]').click();
    assert.deepEqual((await readPoints())[0],{x:2,y:1,z:7});
    await page.locator('[data-action="remove-point"]').click(); assert.equal((await readPoints()).length,0);
    await press('Control+z'); assert.equal((await readPoints()).length,1);
    // Install a clear dogleg for the live simulation check.
    await page.evaluate(id=>{
      const store=App.factoryLayout3D, route=App.getVisualizationState().connections.find(row=>row.id===id), a=route.points[0], b=route.points.at(-1);
      store.setRoute(id,[{x:a.x,y:a.y,z:a.z+5},{x:b.x,y:b.y,z:a.z+5}]);
    },connectionId);
    await page.locator('[data-camera3d="fit"]').click();
    assert.equal(await page.evaluate(()=>{
      const viewer=App.view3d.viewer; return viewer.state.connections.every(connection=>connection.points.every(point=>point.x>=viewer.bounds.minX && point.x<=viewer.bounds.maxX && point.z>=viewer.bounds.minZ && point.z<=viewer.bounds.maxZ));
    }),true);
  });
  await check('live Work follows physical routes without cutting corners; PLAY locks editing', async () => {
    // Simple's first stage is a process timer. Classify it as a carrier mission
    // for this transport test, leaving the logical Flow and its timing intact.
    await page.evaluate(id=>{ const connection=App.getVisualizationState().connections.find(row=>row.id===id); App.factoryLayout3D.update(App.factoryLayout3D.objectForNode(connection.to).id,{equipmentType:'agv',animation:{type:'none'}}); },connectionId);
    await runtime.setPlaybackSpeed(1,false); await runtime.startSimulation();
    await page.waitForFunction(()=>App.view3d.editor.mode==='view' && document.querySelector('[data-world-mode="edit"]').disabled);
    await page.waitForFunction(id=>App.getVisualizationState().works.some(work=>work.connectionId===id && work.progress>0.05 && work.progress<0.9),connectionId);
    const result=await page.evaluate(id=>{
      const state=App.getVisualizationState(), viewer=App.view3d.viewer, route=state.connections.find(row=>row.id===id), work=state.works.find(row=>row.connectionId===id);
      const distanceToRoute=position=>Math.min(...route.points.slice(1).map((b,index)=>{
        const a=route.points[index], ab={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z}, ap={x:position.x-a.x,y:position.y-a.y,z:position.z-a.z};
        const t=Math.max(0,Math.min(1,(ap.x*ab.x+ap.y*ab.y+ap.z*ab.z)/(ab.x*ab.x+ab.y*ab.y+ab.z*ab.z||1)));
        return Math.hypot(ap.x-ab.x*t,ap.y-ab.y*t,ap.z-ab.z*t);
      }));
      const before=JSON.stringify(App.factoryLayout3D.getData()), blocked=!App.factoryLayout3D.update(App.factoryLayout3D.getData().objects[0].id,{position:{x:999,y:0,z:999}});
      const entry=viewer.works.entries.get(work.id);
      return {distance:distanceToRoute(work.position),meshDistance:entry?distanceToRoute(entry.mesh.getAbsolutePosition()):0,waypoints:route.points.length,blocked,unchanged:before===JSON.stringify(App.factoryLayout3D.getData()),progress:work.progress};
    },connectionId);
    assert.ok(result.distance<1e-6); assert.ok(result.meshDistance<1e-5); assert.equal(result.waypoints,4); assert.equal(result.blocked,true); assert.equal(result.unchanged,true);
    await runtime.stopSimulation(); await page.waitForFunction(()=>App.view3d.viewer.state.time===simNow()/1000);
    await page.screenshot({path:path.join(repoRoot,'tmp/factory3d-play.png')}); return result;
  });
  await check('save, page reload, load and simulation reset preserve the full layout', async () => {
    const saved=await page.evaluate(()=>App.serializeGraphDataForSave());
    await runtime.reloadPage();
    await page.evaluate(saved=>{ stopSimulation(); App.applyGraphData(saved,{source:'file'}); document.body.classList.add('landing-hidden','sidebar-hidden','timeline-hidden'); },saved);
    await page.locator('#visualizationTab3D').click(); await page.waitForFunction(()=>App.view3d.viewer?.active);
    if(await page.evaluate(()=>!document.getElementById('aiPanel').classList.contains('is-collapsed'))) await page.locator('#aiPanelClose').click();
    assert.deepEqual(await page.evaluate(()=>App.factoryLayout3D.getData()),saved.extra.factory3d);
    const before=await page.evaluate(()=>JSON.parse(JSON.stringify(App.factoryLayout3D.getData())));
    await page.evaluate(()=>App.restoreInitialGraphState());
    assert.deepEqual(await page.evaluate(()=>App.factoryLayout3D.getData()),before); assert.equal(await page.evaluate(()=>simNow()),0);
    await page.locator('[data-world-mode="edit"]').click(); await page.evaluate(id=>App.view3d.editor.select(id),firstId);
    await page.waitForTimeout(250); await page.screenshot({path:path.join(repoRoot,'tmp/factory3d-editor.png')});
  });
  await check('FASTEST stops rendering and resumes authoritative positions', async () => {
    await runtime.setPlaybackSpeed(undefined,true); await runtime.startSimulation(); await page.waitForFunction(()=>!App.view3d.viewer.active);
    const before=await page.evaluate(()=>({frames:App.view3d.viewer.frames,snapshots:App.view3d.viewer.snapshots}));
    await page.waitForTimeout(180);
    assert.deepEqual(await page.evaluate(()=>({frames:App.view3d.viewer.frames,snapshots:App.view3d.viewer.snapshots})),before);
    await runtime.stopSimulation(); await page.waitForFunction(()=>App.view3d.viewer.active && App.view3d.viewer.state.time===simNow()/1000);
    const distance=await page.evaluate(()=>Math.max(0,...[...App.view3d.viewer.works.entries.values()].map(entry=>BABYLON.Vector3.Distance(entry.mesh.getAbsolutePosition(),entry.target))));
    assert.ok(distance<1e-6); await runtime.setPlaybackSpeed(1,false);
  });
  await check('browser console cleanliness', async()=>{ assert.deepEqual(report.pageErrors,[]); assert.deepEqual(report.consoleErrors,[]); });
  report.status='PASS';
}catch(error){ report.status='FAIL'; report.error=error.stack; process.exitCode=1; }
finally{ await fs.writeFile(path.join(repoRoot,'artifacts/factory3d/verification.json'),JSON.stringify(report,null,2)); await runtime.close(); }
console.log(JSON.stringify({status:report.status,checks:report.checks.map(({name,ok,error})=>({name,ok,error})),error:report.error,report:'artifacts/factory3d/verification.json'},null,2));
