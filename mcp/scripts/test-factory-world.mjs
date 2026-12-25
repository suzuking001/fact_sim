import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FactSimRuntime } from '../dist/fact-sim-runtime.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const reportPath = 'artifacts/view3d/factory-world.json';
const runtime = new FactSimRuntime({ repoRoot, preferredPort:0 });
const report = { date:new Date().toISOString(), checks:[], pageErrors:[], consoleErrors:[] };
await fs.mkdir(path.dirname(path.join(repoRoot,reportPath)), { recursive:true });
await fs.mkdir(path.join(repoRoot, 'tmp'), { recursive:true });
async function check(name, fn){
  console.log('Checking: ' + name);
  try { const detail = await fn(); report.checks.push({ name, ok:true, detail }); }
  catch(error){ report.checks.push({ name, ok:false, error:error.stack }); throw error; }
}
try {
  const page = await runtime.ensureReady();
  page.on('pageerror', error => report.pageErrors.push(error.message));
  page.on('console', message => {
    const text = message.text();
    // Chromium emits this driver message when Playwright reads back a WebGL screenshot.
    if(/\]GL Driver Message .*GPU stall due to ReadPixels/.test(text)) return;
    if(['error','warning'].includes(message.type())) report.consoleErrors.push(text);
  });
  await runtime.reloadPage(); await runtime.loadExample('simple'); await runtime.stopSimulation();
  await page.setViewportSize({ width:1440, height:1100 });
  await page.evaluate(() => { App.setSidebarHidden(false, { persist:false }); document.body.classList.add('landing-hidden','timeline-hidden'); });
  await page.locator('#visualizationTab3D').click(); await page.waitForFunction(() => App.view3d.viewer?.active);
  const project = (kind, id) => page.evaluate(({ kind, id }) => {
    const viewer = App.view3d.viewer, T = FactSim3D.THREE;
    const position = kind === 'object' ? viewer.nodes.entries.get(id).mesh.getWorldPosition(new T.Vector3()) : new T.Vector3(id.x,id.y,-id.z);
    const projected = position.project(viewer.camera.camera);
    const rect = viewer.canvas.getBoundingClientRect();
    return { x:rect.left + (projected.x + 1) * rect.width / 2,y:rect.top + (1 - projected.y) * rect.height / 2 };
  }, {kind,id});
  const object = id => page.evaluate(id => JSON.parse(JSON.stringify(App.factoryLayout3D.object(id))), id);
  const resetCamera = () => page.evaluate(() => {
    const viewer = App.view3d.viewer;
    viewer.camera.alpha = Math.PI / 2;
    viewer.camera.beta = Math.PI / 3;
    viewer.fit();
  });
  const press = async key => { await page.locator('#view3dCanvas').focus(); await page.keyboard.press(key); };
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
  await check('View mode drags selected equipment and pans the background', async () => {
    const help = page.locator('#view3dMouseHelp');
    const guide = page.locator('#workspace3DMenu details').filter({ has:help }).locator('summary');
    await guide.click();
    assert.equal(await help.isVisible(),true);
    const language = await page.evaluate(() => { const current = App.i18n.language; App.i18n.setLanguage('ja'); return current; });
    assert.match(await help.innerText(),/左ドラッグ/);
    assert.match(await help.innerText(),/中ボタンドラッグ/);
    await page.evaluate(language => App.i18n.setLanguage(language),language);
    await guide.click();
    await resetCamera();
    const rect = await page.locator('#view3dCanvas').boundingBox();
    const drag = async button => {
      await page.mouse.move(rect.x+200,rect.y+150);
      await page.mouse.down({button});
      await page.mouse.move(rect.x+265,rect.y+175,{steps:8});
      await page.mouse.up({button});
    };
    const orbit = () => page.evaluate(() => {
      const {alpha,beta,radius,target} = App.view3d.viewer.camera;
      return {alpha,beta,radius,target:target.toArray()};
    });
    const before = await object(firstId), point = await project('object',firstId);
    await page.mouse.click(point.x,point.y);
    await page.waitForFunction(id => App.view3d.editor.selectedObjectId === id,firstId);
    const panBefore = await orbit();
    await page.mouse.down(); await page.mouse.move(point.x+35,point.y+20,{steps:6}); await page.mouse.up();
    const panAfter = await orbit();
    const moved = await project('object',firstId);
    assert.ok(moved.x > point.x + 20 && moved.y > point.y + 10);
    assert.notDeepEqual((await object(firstId)).position,before.position);
    assert.equal(await page.evaluate(() => App.view3d.editor.selectedObjectId),firstId);
    assert.deepEqual(panAfter,panBefore);
    await press('Control+z');
    assert.deepEqual((await object(firstId)).position,before.position);
    await page.evaluate(() => App.view3d.editor.select(null));
    await resetCamera();
    const orbitBefore = await orbit();
    await drag('right'); assert.deepEqual(await orbit(),orbitBefore);
    await drag('middle');
    const rotated = await orbit();
    assert.ok(Math.abs(rotated.alpha-orbitBefore.alpha)>0.02);
    assert.notEqual(rotated.beta,orbitBefore.beta);
    assert.deepEqual(rotated.target,orbitBefore.target);
    await drag('left');
    const panned = await orbit();
    assert.notDeepEqual(panned.target,rotated.target);
    assert.equal(panned.alpha,rotated.alpha); assert.equal(panned.beta,rotated.beta); assert.equal(panned.radius,rotated.radius);
    assert.deepEqual((await object(firstId)).position,before.position);
    const radius = (await orbit()).radius;
    await page.mouse.wheel(0,-120);
    await page.waitForFunction(radius => App.view3d.viewer.camera.radius < radius,radius);
    const cameraBefore = await orbit();
    await page.locator('#view3dCanvas').focus(); await page.keyboard.down('w'); await page.waitForTimeout(180); await page.keyboard.up('w');
    const cameraAfter = await orbit();
    assert.ok(Math.hypot(...cameraAfter.target.map((value,index)=>value-cameraBefore.target[index]))>0.25);
    assert.equal(cameraAfter.alpha,cameraBefore.alpha); assert.equal(cameraAfter.beta,cameraBefore.beta);
  });
  await check('selected equipment exposes only X, Y and Z translation handles', async () => {
    await resetCamera();
    await page.evaluate(id => App.factoryLayout3D.update(id,{animation:{type:'robot'}}),firstId);
    const before = await object(firstId), center = await project('object',firstId);
    await page.mouse.click(center.x,center.y);
    await page.waitForFunction(() => App.view3d.editor.gizmo.center);
    const drag = async (x,y,dx,dy) => {
      await page.mouse.move(center.x+x,center.y+y);
      await page.mouse.down();
      await page.mouse.move(center.x+x+dx,center.y+y+dy,{steps:6});
      await page.mouse.up();
    };
    const handles = await page.locator('.factoryGizmo [data-handle]').evaluateAll(groups => groups.map(group => group.dataset.handle));
    assert.deepEqual(handles,['x','y','z']);
    for(const axis of handles){
      const {x,y} = await page.locator(`.factoryGizmo [data-handle="${axis}"]`).evaluate(group => {
        const {a,b} = group.getScreenCTM();
        return {x:a*50,y:b*50};
      });
      await drag(x,y,x,y);
      const after = await object(firstId);
      assert.notEqual(after.position[axis],before.position[axis]);
      assert.deepEqual(after.rotation,before.rotation);
      for(const key of ['x','y','z']) if(key !== axis) assert.equal(after.position[key],before.position[key]);
      await press('Control+z');
      assert.deepEqual((await object(firstId)).position,before.position);
    }
    await page.mouse.move(center.x+50,center.y);
    await page.mouse.down();
    await page.mouse.move(center.x+100,center.y);
    await press('Escape');
    await page.mouse.up();
    assert.deepEqual((await object(firstId)).position,before.position);
    await press('Control+z');
    await page.evaluate(() => App.view3d.editor.select(null));
  });
  await check('wheel zoom stays anchored to either selected equipment and responds to repeated scrolling', async () => {
    const ids = await page.evaluate(() => [App.graph._nodes[0], App.graph._nodes.at(-1)]
      .map(node => App.factoryLayout3D.objectForNode(node.id).id));
    const rect = await page.locator('#view3dCanvas').boundingBox();
    const depth = id => page.evaluate(id => {
      const viewer = App.view3d.viewer, camera = viewer.camera.camera;
      const position = viewer.nodes.entries.get(id).mesh.getWorldPosition(new FactSim3D.THREE.Vector3());
      return position.sub(camera.position).dot(camera.getWorldDirection(new FactSim3D.THREE.Vector3()));
    },id);
    let ratio;
    for(const id of ids){
      await resetCamera();
      const pivot = await project('object',id);
      await page.mouse.click(pivot.x,pivot.y);
      await page.waitForFunction(id => App.view3d.editor.selectedObjectId === id,id);
      const initial = await depth(id);
      for(const cursorX of [rect.x+70,rect.x+rect.width-70]){
        const before = await depth(id);
        const frames = await page.evaluate(() => App.view3d.viewer.frames);
        await page.mouse.move(cursorX,rect.y+120);
        await page.mouse.wheel(0,-120);
        await page.waitForFunction(frames => App.view3d.viewer.frames > frames && !App.view3d.viewer.renderRequested,frames);
        const changed = (await depth(id)) / before;
        assert.ok(changed < 0.9);
        ratio ??= changed;
        assert.ok(Math.abs(changed-ratio)<0.001);
      }
      for(let i=0;i<7;i++) await page.mouse.wheel(0,-120);
      await page.waitForFunction(({id,initial}) => {
        const viewer = App.view3d.viewer, camera = viewer.camera.camera;
        const position = viewer.nodes.entries.get(id).mesh.getWorldPosition(new FactSim3D.THREE.Vector3());
        return position.sub(camera.position).dot(camera.getWorldDirection(new FactSim3D.THREE.Vector3())) < initial / 3;
      },{id,initial});
      const zoomed = await project('object',id);
      assert.ok(Math.hypot(zoomed.x-pivot.x,zoomed.y-pivot.y)<1,`Zoom pivot drift for ${id}`);
      const near = await depth(id);
      await page.mouse.wheel(0,120);
      await page.waitForFunction(near => App.view3d.viewer.camera.radius > near,near);
      const restored = await project('object',id);
      assert.ok(Math.hypot(restored.x-pivot.x,restored.y-pivot.y)<1);
    }
  });
  await check('camera rotation keeps the selected equipment fixed on screen', async () => {
    const ids = await page.evaluate(() => [App.graph._nodes[0], App.graph._nodes.at(-1)]
      .map(node => App.factoryLayout3D.objectForNode(node.id).id));
    const camera = () => page.evaluate(() => {
      const {alpha,beta,radius,target} = App.view3d.viewer.camera;
      return {alpha,beta,radius,target:target.toArray()};
    });
    const displacement = (point,before) => Math.hypot(point.x - before.x,point.y - before.y);
    const rect = await page.locator('#view3dCanvas').boundingBox();
    for(const [id,otherId] of [ids, [...ids].reverse()]){
      await resetCamera();
      const pivot = await project('object',id), other = await project('object',otherId), before = await camera();
      await page.mouse.click(pivot.x,pivot.y);
      await page.waitForFunction(id => App.view3d.editor.selectedObjectId === id,id);
      assert.deepEqual(await camera(),before);
      await page.mouse.move(rect.x+140,rect.y+140); await page.mouse.down({button:'middle'});
      await page.mouse.move(rect.x+220,rect.y+175,{steps:8}); await page.mouse.up({button:'middle'});
      const after = await camera();
      assert.ok(Math.abs(after.alpha - before.alpha)>0.02);
      assert.equal(after.radius,before.radius);
      assert.ok(displacement(await project('object',id),pivot)<1,`Pivot drift for ${id}`);
      assert.ok(displacement(await project('object',otherId),other)>10,`Camera should rotate around ${id}`);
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
  await resetCamera();
  await page.locator('[data-world-mode="edit"]').click();
  await check('Edit Layout keeps equipment dragging and shows its pan gesture', async () => {
    const help = page.locator('#view3dMouseHelp');
    const summary = page.locator('#workspace3DMenu details').filter({has:help}).locator('summary');
    await summary.click();
    assert.equal(await help.locator('[data-view-pan]').isVisible(),false);
    assert.equal(await help.locator('[data-edit-pan]').isVisible(),true);
    await summary.click();
    const rect = await page.locator('#view3dCanvas').boundingBox();
    const before = await project('object',firstId);
    await page.mouse.move(rect.x+130,rect.y+160);
    await page.keyboard.down('Shift'); await page.mouse.down({button:'middle'});
    await page.mouse.move(rect.x+180,rect.y+200,{steps:6});
    await page.mouse.up({button:'middle'}); await page.keyboard.up('Shift');
    const after = await project('object',firstId);
    assert.ok(after.x > before.x + 10 && after.y > before.y + 10);
    await resetCamera();
  });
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
  await check('equipment rotation and coordinates have independent undo and redo', async () => {
    assert.equal(await page.locator('#view3dEquipment').inputValue(),firstId);
    const before = await object(firstId);
    await page.locator('[data-turn="90"]').click();
    assert.equal((await object(firstId)).rotation.y,before.rotation.y + 90);
    await page.locator('#factory3dEditor summary').click();
    const height = page.locator('[data-coordinate="y"]');
    await height.fill('0.65'); await height.press('Tab');
    assert.equal((await object(firstId)).position.y,0.65);
    await page.locator('[data-action="undo"]').click();
    assert.equal((await object(firstId)).position.y,before.position.y);
    await page.locator('[data-action="redo"]').click();
    assert.equal((await object(firstId)).position.y,0.65);
  });
  await check('3D cannot add, delete, bind or reconnect nodes', async () => {
    const read = () => page.evaluate(()=>({
      ids:App.graph._nodes.map(node=>node.id), links:Object.keys(App.graph.links),
      bindings:App.factoryLayout3D.getData().objects.map(object=>[object.id,object.nodeId])
    }));
    const before = await read();
    await press('Control+d'); await press('Delete');
    assert.deepEqual(await read(),before);
    assert.equal(await page.locator('#workspace3DMenu [data-action="place"], [data-field="binding"], [data-route-form]').count(),0);
    const editMode = await page.evaluate(()=>App.view3d.editor.mode);
    await page.locator('#workspaceTabAI').click();
    assert.equal(await page.evaluate(()=>App.view3d.editor.mode),editMode);
    await page.locator('#visualizationTab3D').click();
  });
  await check('legacy tilt, scaling and transfer height keep a single transfer point', async () => {
    await page.evaluate(id=>App.factoryLayout3D.update(id,{
      transferHeight:0.8,rotation:{x:10,y:90,z:30},scale:{x:1,y:1.4,z:1}
    }),firstId);
    const result = await page.evaluate(id=>{
      const object=App.factoryLayout3D.object(id), state=App.getVisualizationState();
      const input=state.connections.find(link=>link.to===object.nodeId);
      const output=state.connections.find(link=>link.from===object.nodeId);
      return {input:input.points.at(-1),output:output.points[0],
        expected:{...object.position,y:object.position.y+0.8*object.scale.y}};
    },firstId);
    assert.deepEqual(result.input,result.expected);
    assert.deepEqual(result.output,result.input);
    return result;
  });
  let connectionId;
  await check('existing waypoints remain part of the visible route', async () => {
    connectionId=await page.evaluate(()=>App.getVisualizationState().connections[0].id);
    // Install a clear dogleg for the live simulation check.
    await page.evaluate(id=>{
      const store=App.factoryLayout3D, route=App.getVisualizationState().connections.find(row=>row.id===id), a=route.points[0], b=route.points.at(-1);
      store.setRoute(id,[{x:a.x,y:a.y,z:a.z+5},{x:b.x,y:b.y,z:a.z+5}]);
    },connectionId);
    await page.evaluate(() => App.view3d.fit());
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
    await page.waitForFunction(()=>!App.view3d.editor.gizmo.center);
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
      const displayed=entry?.mesh.getWorldPosition(new FactSim3D.THREE.Vector3());
      if(displayed) displayed.z=-displayed.z;
      return {distance:distanceToRoute(work.position),meshDistance:displayed?distanceToRoute(displayed):0,waypoints:route.points.length,blocked,unchanged:before===JSON.stringify(App.factoryLayout3D.getData()),progress:work.progress};
    },connectionId);
    assert.ok(result.distance<1e-6); assert.ok(result.meshDistance<1e-5); assert.equal(result.waypoints,4); assert.equal(result.blocked,true); assert.equal(result.unchanged,true);
    await runtime.stopSimulation(); await page.waitForFunction(()=>App.view3d.viewer.state.time===simNow()/1000);
    await page.screenshot({path:path.join(repoRoot,'tmp/factory3d-play.png')}); return result;
  });
  await check('save, page reload, load and simulation reset preserve the full layout', async () => {
    const saved=await page.evaluate(()=>App.serializeGraphDataForSave());
    await runtime.reloadPage();
    await page.evaluate(saved=>{ stopSimulation(); App.applyGraphData(saved,{source:'file'}); App.setSidebarHidden(false, { persist:false }); document.body.classList.add('landing-hidden','timeline-hidden'); },saved);
    await page.locator('#visualizationTab3D').click(); await page.waitForFunction(()=>App.view3d.viewer?.active);
    assert.deepEqual(await page.evaluate(()=>App.factoryLayout3D.getData()),saved.extra.factory3d);
    const before=await page.evaluate(()=>JSON.parse(JSON.stringify(App.factoryLayout3D.getData())));
    await page.evaluate(()=>App.restoreInitialGraphState());
    assert.deepEqual(await page.evaluate(()=>App.factoryLayout3D.getData()),before); assert.equal(await page.evaluate(()=>simNow()),0);
    await page.locator('[data-world-mode="edit"]').click(); await page.evaluate(id=>App.view3d.editor.select(id),firstId);
    await page.waitForTimeout(250); await page.screenshot({path:path.join(repoRoot,'tmp/factory3d-editor.png')});
  });
  await check('FASTEST stops rendering and resumes authoritative positions', async () => {
    await runtime.setPlaybackSpeed(undefined,true); await runtime.startSimulation(); await page.waitForFunction(()=>!App.view3d.viewer.active);
    assert.equal(await page.locator('#view3dAnimation').isDisabled(),true);
    assert.equal(await page.locator('#view3dMove').isDisabled(),true);
    const before=await page.evaluate(()=>({frames:App.view3d.viewer.frames,snapshots:App.view3d.viewer.snapshots}));
    await page.waitForTimeout(180);
    assert.deepEqual(await page.evaluate(()=>({frames:App.view3d.viewer.frames,snapshots:App.view3d.viewer.snapshots})),before);
    await runtime.stopSimulation(); await page.waitForFunction(()=>App.view3d.viewer.active && App.view3d.viewer.state.time===simNow()/1000);
    const distance=await page.evaluate(()=>Math.max(0,...[...App.view3d.viewer.works.entries.values()].map(entry=>entry.mesh.getWorldPosition(new FactSim3D.THREE.Vector3()).distanceTo(new FactSim3D.THREE.Vector3(entry.target.x,entry.target.y,-entry.target.z)))));
    assert.ok(distance<1e-6); await runtime.setPlaybackSpeed(1,false);
  });
  await check('developer sample overwrite uses one model and 3D snapshot for JSON and bundled JS',async()=>{
    const target=page.locator('#exampleSaveTarget'), save=page.locator('#btnOverwriteExample');
    await page.locator('#view3dDeveloperPanel summary').click();
    const before=await page.evaluate(()=>App.serializeGraphDataForSave());
    await target.selectOption('branch');
    assert.equal(await page.evaluate(()=>App.graph._nodes.length),before.nodes.length);
    // Use browser-private storage so this test cannot change the repository's examples.
    await page.evaluate(async()=>{
      const root = await navigator.storage.getDirectory();
      const sample = await root.getDirectoryHandle('sample',{create:true});
      await sample.getFileHandle('simple.json',{create:true});
      window.showDirectoryPicker = async options=>{
        if(options.mode !== 'readwrite') throw new Error('Missing write access');
        return sample;
      };
    });
    page.once('dialog',dialog=>dialog.dismiss());
    await save.click();
    assert.equal(await page.evaluate(async()=>{
      const sample = await (await navigator.storage.getDirectory()).getDirectoryHandle('sample');
      return (await Array.fromAsync(sample.keys())).includes('branch.json');
    }),false);
    page.once('dialog',dialog=>dialog.accept());
    await save.click();
    await page.waitForFunction(()=>!document.getElementById('exampleSaveTarget').disabled);
    const result=await page.evaluate(async()=>{
      const sample=await (await navigator.storage.getDirectory()).getDirectoryHandle('sample');
      const read = async name=>(await (await sample.getFileHandle(name)).getFile()).text();
      const data=JSON.parse(await read('branch.json'));
      const script=document.createElement('script');
      script.textContent=await read('branch.js');
      delete window.EXAMPLES.branch;
      document.body.append(script);
      script.remove();
      const same=JSON.stringify(data)===JSON.stringify(window.EXAMPLES.branch);
      App.applyGraphData(window.EXAMPLES.branch,{source:'example'});
      return {same,layout:App.factoryLayout3D.ensure(),nodes:data.nodes.length};
    });
    assert.equal(result.same,true);
    assert.equal(result.nodes,before.nodes.length);
    assert.deepEqual(result.layout,before.extra.factory3d);
    await page.locator('#visualizationTabGraph').click();
    await page.evaluate(()=>{
      document.querySelector('#modelSettingsGroup').open=true;
      App.setSidebarPanelCollapsed('developerPanel',false);
      window.showDirectoryPicker=undefined;
    });
    assert.equal(await target.inputValue(),'branch');
    await target.selectOption('simple');
    await save.click();
    assert.deepEqual(await page.locator('#exampleDownloads a').evaluateAll(links=>links.map(link=>link.download)),['simple.json','simple.js']);
    const layout=await page.evaluate(async()=>{
      const link=document.querySelector('#exampleDownloads a');
      return (await (await fetch(link.href)).json()).extra.factory3d;
    });
    assert.deepEqual(layout,before.extra.factory3d);
  });
  await check('browser console cleanliness', async()=>{ assert.deepEqual(report.pageErrors,[]); assert.deepEqual(report.consoleErrors,[]); });
  report.status='PASS';
}catch(error){ report.status='FAIL'; report.error=error.stack; process.exitCode=1; }
finally{ await fs.writeFile(path.join(repoRoot,reportPath),JSON.stringify(report,null,2)); await runtime.close(); }
console.log(JSON.stringify({status:report.status,checks:report.checks.map(({name,ok,error})=>({name,ok,error})),error:report.error,report:reportPath},null,2));
