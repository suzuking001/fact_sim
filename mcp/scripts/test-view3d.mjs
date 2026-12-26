import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FactSimRuntime } from '../dist/fact-sim-runtime.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const reportPath = 'artifacts/view3d/workspace.json';
const temporary = path.join(repoRoot, 'tmp');
const runtime = new FactSimRuntime({ repoRoot, preferredPort:0 });
const report = { date:new Date().toISOString(), checks:[], pageErrors:[], resourceErrors:[], consoleErrors:[] };
await fs.mkdir(path.dirname(path.join(repoRoot, reportPath)), { recursive:true });
await fs.mkdir(temporary, { recursive:true });
async function check(name, fn){
  try { const detail = await fn(); report.checks.push({ name, ok:true, detail }); }
  catch(error){ report.checks.push({ name, ok:false, error:error.stack }); throw error; }
}
const counters = page => page.evaluate(() => {
  const viewer = App.view3d.viewer, materials = new Set();
  let meshes = 0;
  viewer.scene.traverse(object => {
    if(object.isMesh) meshes++;
    if(object.material) for(const material of [].concat(object.material)) materials.add(material);
  });
  return { frames:viewer.frames,snapshots:viewer.snapshots,meshes,materials:materials.size,
    textures:viewer.renderer.info.memory.textures,loops:Number(viewer.frameId !== null) };
});

try {
  const page = await runtime.ensureReady();
  page.on('pageerror', error => report.pageErrors.push(error.message));
  page.on('console', message => {
    const text = message.text();
    // Chromium emits this driver message when Playwright reads back a WebGL screenshot.
    if(/\]GL Driver Message .*GPU stall due to ReadPixels/.test(text)) return;
    if(['error','warning'].includes(message.type())) report.consoleErrors.push(text);
  });
  page.on('response', response => { if(response.status() >= 400) report.resourceErrors.push({ url:response.url(), status:response.status() }); });
  await runtime.reloadPage(); // always test the newly edited scripts
  await runtime.stopSimulation();
  await page.evaluate(() => {
    document.body.classList.add('landing-hidden');
    document.getElementById('appRoot').setAttribute('aria-hidden', 'false');
  });
  await check('lazy Three.js load and empty Scene', async () => {
    assert.equal(await page.evaluate(() => !!FactSim3D.THREE), false);
    await runtime.clearGraph();
    await page.locator('#visualizationTab3D').click();
    await page.waitForFunction(() => App.view3d.viewer?.active);
    const state = await page.evaluate(() => {
      const viewer = App.view3d.viewer, {ground,grid} = viewer.sceneManager;
      return { nodes:viewer.nodes.entries.size,ground:!!ground,camera:!!viewer.camera.camera,
        lights:viewer.scene.children.filter(object => object.isLight).length,
        gridOnFloor:grid.parent === ground };
    });
    assert.equal(state.nodes, 0); assert.equal(state.ground, true); assert.equal(state.camera, true); assert.ok(state.lights > 0);
    assert.equal(state.gridOnFloor,true);
    return state;
  });
  await check('model and 3D grids reveal subdivisions as the camera zooms in', async () => {
    assert.equal(await page.locator('#view3dGridSpacing').count(),0);
    const samples = await page.evaluate(() => {
      // Sample a row away from horizontal lines at the origin, 0.25 m and 0.0625 m.
      const viewer = App.view3d.viewer, renderer = viewer.renderer;
      const gl = renderer.getContext(), camera = viewer.camera.camera.clone();
      const middle = Math.floor(gl.drawingBufferWidth / 2);
      const lineDepths = (row, scale) => {
        const background = row[4 * 5];
        return [0,0.25,0.0625].map(distance => background - row[4 * Math.round(distance * scale)]);
      };
      const samples = [96,384].map(scale => {
        const canvas = document.createElement('canvas');
        canvas.width = 160; canvas.height = 20;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = App.canvas.clear_background_color;
        ctx.fillRect(0,0,160,20);
        ctx.translate(0.5,0.5);
        ctx.scale(scale/100,scale/100);
        App.canvas.onDrawBackground.call({ds:{scale:scale/100}},ctx,[0,0,16000/scale,2000/scale]);
        const model = lineDepths(ctx.getImageData(0,6,160,1).data,scale);

        // Look straight down on the empty floor and align the origin to a pixel centre.
        const pixels = scale * renderer.getPixelRatio();
        const height = gl.drawingBufferHeight * camera.projectionMatrix.elements[5] / (2 * pixels);
        camera.position.set(-0.5/pixels,height,0);
        camera.up.set(0,0,-1);
        camera.lookAt(-0.5/pixels,0,0);
        renderer.render(viewer.scene,camera);
        const row = new Uint8Array(160 * 4);
        gl.readPixels(middle,Math.floor(gl.drawingBufferHeight/2)+6,160,1,gl.RGBA,gl.UNSIGNED_BYTE,row);
        return {model,floor:lineDepths(row,pixels)};
      });
      viewer.requestRender();
      return samples;
    });
    for(const view of ['model','floor']){
      const [far,near] = samples.map(sample => sample[view]);
      assert.ok(far[0] > far[1] && far[1] > 2 && far[2] === 0,JSON.stringify(samples));
      assert.ok(near[0] >= near[1] && near[1] > near[2] && near[2] > 2,JSON.stringify(samples));
    }
    return samples;
  });
  await runtime.loadExample('simple');
  await page.waitForFunction(() => App.view3d.viewer.nodes.entries.size === App.graph._nodes.length && App.graph._nodes.length > 0);
  const shortcuts = page.locator('#workspaceViewShortcuts');
  const graphCanvas = page.locator('#graph');
  const factoryCanvas = page.locator('#view3dCanvas');
  await check('idle scene skips updates and Fit draws the next frame', async () => {
    await page.waitForFunction(() => {
      const viewer = App.view3d.viewer;
      return viewer.frames > 0 && !viewer.renderRequested && viewer.frameId === null;
    });
    const before = await counters(page);
    assert.equal(before.loops,0);
    await page.waitForTimeout(300);
    const after = await counters(page);
    assert.equal(after.frames, before.frames);
    assert.equal(after.snapshots, before.snapshots);
    await factoryCanvas.press('h');
    await page.waitForFunction(frames => App.view3d.viewer.frames > frames, after.frames);
  });
  await check('Graph and 3D provide separate Fit and Focus keyboard shortcuts', async () => {
    await page.locator('#visualizationTabGraph').click();
    await page.evaluate(() => App.canvas.selectNodes([App.graph._nodes[0]], false));
    assert.equal(await page.locator('#workspaceViewAction').count(), 0);
    assert.deepEqual(await shortcuts.locator('li:visible kbd').allTextContents(), ['F','H']);
    await graphCanvas.press('h');
    const graphFitScale = await page.evaluate(() => App.canvas.ds.scale);
    await graphCanvas.press('f');
    assert.ok(await page.evaluate(scale => App.canvas.ds.scale > scale, graphFitScale));
    await graphCanvas.press('h');
    assert.equal(await page.evaluate(() => App.canvas.ds.scale), graphFitScale);
    await page.locator('#visualizationTab3D').click();
    await page.waitForFunction(() => App.view3d.viewer.active);
    assert.equal(await shortcuts.isVisible(), false);
    await factoryCanvas.press('h');
    const factoryFitRadius = await page.evaluate(() => App.view3d.viewer.camera.radius);
    await factoryCanvas.press('f');
    assert.ok(await page.evaluate(radius => App.view3d.viewer.camera.radius < radius, factoryFitRadius));
    await factoryCanvas.press('h');
    assert.equal(await page.evaluate(() => App.view3d.viewer.camera.radius), factoryFitRadius);
  });
  await check('the view cube preserves zoom and target on all six faces and Home frames the line', async () => {
    const views = page.locator('#view3dViews');
    const checkAxes = async () => {
      const geometry = await views.evaluate(panel => {
        const center = selector => {
          const box = panel.querySelector(selector).getBoundingClientRect();
          return [box.x + box.width / 2,box.y + box.height / 2];
        };
        const middle = center('.viewCube');
        const origin = center('.viewAxes circle');
        const corner = ['left','bottom','front'].map(face => center(`[data-view="${face}"]`));
        const edges = ['right','top','back'].map((face,i) => {
          const end = center(`[data-view="${face}"]`);
          return end.map((n,j) => n - corner[i][j]);
        });
        const paths = [...panel.querySelectorAll('.viewAxes path')].map(path => {
          const point = path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM());
          return [point.x - origin[0],point.y - origin[1]];
        });
        return { origin, vertex:middle.map((n,j) => corner.reduce((sum,v) => sum + v[j],-2 * n)), edges, paths };
      });
      const close = (a,b) => Math.hypot(a[0] - b[0],a[1] - b[1]) < 1;
      assert.ok(close(geometry.origin,geometry.vertex),'XYZ origin on the cube corner');
      geometry.edges.forEach((edge,i) => assert.ok(close(edge,geometry.paths[i]),'XYZ follows cube edges'));
    };
    const direction = () => page.evaluate(() => {
      const camera = App.view3d.viewer.camera.camera;
      return camera.getWorldDirection(new FactSim3D.THREE.Vector3()).toArray().map(n => Math.round(n * 1000) / 1000);
    });
    const framing = () => page.evaluate(() => {
      const {radius,target} = App.view3d.viewer.camera;
      return {radius,target:target.toArray()};
    });
    const home = await framing();
    const initial = await direction();
    await checkAxes();
    const cube = await views.locator('.viewCube').boundingBox();
    const x = cube.x + cube.width / 2, y = cube.y + cube.height / 2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x + 60,y + 20,{steps:6});
    await page.mouse.up();
    const rotated = await direction();
    await checkAxes();
    assert.ok(rotated[0] > 0 && rotated[1] > -1 && rotated[1] < 0);
    await views.locator('[data-view="default"]').click();
    assert.deepEqual(await direction(),initial);
    const faces = [
      ['top',1,-1], ['front',2,-1], ['right',0,-1],
      ['bottom',1,1], ['back',2,1], ['left',0,1]
    ];
    const rect = await factoryCanvas.boundingBox();
    for(const [face,axis,sign] of faces){
      if(sign === 1){
        await page.mouse.move(rect.x + 120,rect.y + 300);
        await page.mouse.down({button:'middle'});
        await page.mouse.move(rect.x + 640,rect.y + 100,{steps:6});
        await page.mouse.up({button:'middle'});
      }
      await factoryCanvas.press('f');
      const focused = await framing();
      assert.ok(focused.radius < home.radius);
      await views.locator(`button[data-view="${face}"]`).click({timeout:3000});
      assert.ok((await direction())[axis] * sign > 0.999,face);
      await checkAxes();
      assert.deepEqual(await framing(),focused,face);
      assert.ok(await factoryCanvas.evaluate(canvas => document.activeElement === canvas));
      await views.locator('[data-view="default"]').click();
      assert.deepEqual(await direction(),initial);
      assert.deepEqual(await framing(),home);
    }
  });
  await check('legacy layout, connections, shared palette, read-only plain snapshots', async () => {
    const result = await page.evaluate(() => {
      const before = JSON.stringify(App.serializeGraphData());
      const snapshot = App.getVisualizationState();
      const clone = JSON.parse(JSON.stringify(snapshot));
      const correctPositions = snapshot.nodes.every(node => {
        const position = FactSim3D.nodePosition(node), entry = App.view3d.viewer.nodes.entries.get(node.id);
        return Math.abs(position.x - entry.parent.position.x) < 1e-7 && Math.abs(position.z - entry.parent.position.z) < 1e-7;
      });
      return { unchanged:before === JSON.stringify(App.serializeGraphData()), plain:JSON.stringify(clone) === JSON.stringify(snapshot),
        noGraph:!JSON.stringify(snapshot).includes('_flowRuntime'), correctPositions,
        nodes:snapshot.nodes.length, links:snapshot.connections.length,
        colors:snapshot.nodes.every(node => node.color === _getNodeStatePalette(node.state).accent) };
    });
    for(const key of ['unchanged','plain','noGraph','correctPositions','colors']) assert.equal(result[key], true, key);
    assert.ok(result.nodes > 0); assert.ok(result.links > 0);
    return result;
  });
  await check('2D selection → highlight and 3D click → existing inspector', async () => {
    await page.evaluate(() => App.canvas.selectNodes([App.graph._nodes[1]], false));
    await page.waitForFunction(() => App.view3d.viewer.nodes.entries.get(App.factoryLayout3D.objectForNode(App.graph._nodes[1].id).id).outline.visible);
    await factoryCanvas.press('h');
    const target = await page.evaluate(() => {
      const viewer = App.view3d.viewer, node = App.graph._nodes[0], mesh = viewer.nodes.entries.get(App.factoryLayout3D.objectForNode(node.id).id).mesh;
      const position = mesh.getWorldPosition(new FactSim3D.THREE.Vector3()).project(viewer.camera.camera);
      const rect = viewer.canvas.getBoundingClientRect();
      return { id:node.id,x:rect.left + (position.x + 1) * rect.width / 2,y:rect.top + (1 - position.y) * rect.height / 2 };
    });
    await page.mouse.click(target.x, target.y);
    await page.waitForFunction(id => App.canvas.selected_nodes[id] && App.selectionInspector.target.nodeId === id, target.id);
    return { selectedNodeId:target.id };
  });
  await check('camera, labels and connection controls', async () => {
    await factoryCanvas.press('f');
    const focused = await page.evaluate(() => App.view3d.viewer.camera.radius);
    await factoryCanvas.press('h');
    assert.ok(await page.evaluate(radius => App.view3d.viewer.camera.radius > radius, focused));
    assert.equal(await page.evaluate(() => App.view3d.viewer.camera.camera.isPerspectiveCamera), true);
    await page.locator('#view3dLabels').uncheck(); await page.locator('#view3dConnections').uncheck();
    assert.equal(await page.evaluate(() => [...App.view3d.viewer.labels.labels.values()].every(row => !row.mesh?.visible) && !App.view3d.viewer.connections.mesh.visible), true);
    await page.locator('#view3dLabels').check(); await page.locator('#view3dConnections').check();
  });
  await check('live Work motion, node state and final snapshot', async () => {
    // Count foreground paints on the tab that is hidden during this simulation.
    await page.evaluate(() => {
      const canvas = App.canvas, draw = canvas.drawFrontCanvas;
      canvas.testForegroundDraws = 0;
      canvas.testRestoreForegroundDraw = () => { canvas.drawFrontCanvas = draw; };
      canvas.drawFrontCanvas = function(...args){
        this.testForegroundDraws++;
        return draw.apply(this, args);
      };
    });
    await runtime.setPlaybackSpeed(1, false);
    await runtime.startSimulation();
    await page.waitForFunction(() => App.getVisualizationState().works.some(work => work.processing && work.operationProgress > 0 && work.operationProgress < 1));
    const before = await page.evaluate(() => App.getVisualizationState());
    await page.waitForTimeout(250);
    const after = await page.evaluate(() => App.getVisualizationState());
    assert.ok(after.time > before.time);
    assert.ok(after.works.some(work => {
      const old = before.works.find(row => row.id === work.id && row.operationId === work.operationId);
      return work.processing && old && work.operationProgress > old.operationProgress;
    }));
    await page.waitForFunction(() => App.getVisualizationState().nodes.some(node => node.state === 'PROCESS'));
    assert.ok(await page.evaluate(() => [...App.view3d.viewer.works.entries.values()].some(entry => entry.previous.distanceTo(entry.target) > 0)));
    await runtime.stopSimulation();
    await page.waitForFunction(() => App.view3d.viewer.state.time === simNow() / 1000 && !App.view3d.viewer.state.running);
    const label = await page.evaluate(() => {
      const viewer = App.view3d.viewer;
      const work = [...viewer.works.entries.values()].find(entry => entry.work.type)?.work;
      if(!work) return null;
      const entity = App.runtimeInstancesForGraph(App.graph).get(work.id);
      const type = App.entityModelForGraph(App.graph).get(entity.typeId);
      const entry = viewer.labels.workLabels.get(work.id);
      return {id:entry.id,type:entry.type,entityId:entity.id,entityType:type.name};
    });
    assert.ok(label);
    assert.equal(label.id,label.entityId);
    assert.equal(label.type,label.entityType);
    await page.locator('#view3dLabels').uncheck();
    assert.equal(await page.evaluate(() => [...App.view3d.viewer.labels.workLabels.values()].some(entry => entry.mesh?.visible)),false);
    await page.locator('#view3dLabels').check();
    await page.waitForFunction(() => [...App.view3d.viewer.labels.workLabels.values()].some(entry => entry.mesh?.visible));
    assert.equal(await page.evaluate(() => App.canvas.testForegroundDraws), 0);
    await page.evaluate(() => {
      App.canvas.testRestoreForegroundDraw();
      delete App.canvas.testRestoreForegroundDraw;
      delete App.canvas.testForegroundDraws;
    });
    await page.screenshot({ path:path.join(temporary, 'view3d-perspective.png') });
    return { fromTime:before.time, toTime:after.time, works:after.works.length };
  });
  await check('FASTEST stops snapshot / render and restores final state', async () => {
    await runtime.setPlaybackSpeed(undefined, true); await runtime.startSimulation();
    await page.waitForFunction(() => !App.view3d.viewer.active);
    const before = await counters(page);
    await page.waitForTimeout(220);
    const after = await counters(page);
    assert.equal(after.frames, before.frames); assert.equal(after.snapshots, before.snapshots);
    await runtime.stopSimulation();
    await page.waitForFunction(() => {
      const viewer = App.view3d.viewer;
      return viewer.active && viewer.state.time === simNow() / 1000 && !viewer.stateChanged && !viewer.renderRequested;
    });
    await runtime.setPlaybackSpeed(1, false);
    return { pausedFrames:after.frames, pausedSnapshots:after.snapshots };
  });
  await check('hidden view has zero 3D update and tab switches reuse resources', async () => {
    const baseline = await counters(page);
    await page.locator('#visualizationTabGraph').click();
    const hiddenBefore = await counters(page); await page.waitForTimeout(200); const hiddenAfter = await counters(page);
    assert.equal(hiddenAfter.frames, hiddenBefore.frames); assert.equal(hiddenAfter.snapshots, hiddenBefore.snapshots);
    assert.equal(hiddenAfter.loops, 0); assert.equal(await page.evaluate(() => App.view3d.timer), null);
    for(let i = 0; i < 8; i++){
      await page.locator('#visualizationTab3D').click(); await page.waitForFunction(() => App.view3d.viewer.active);
      await page.locator('#visualizationTabGraph').click();
    }
    await page.locator('#visualizationTab3D').click(); await page.waitForFunction(() => App.view3d.viewer.active);
    const final = await counters(page);
    for(const key of ['meshes','textures','materials']) assert.equal(final[key], baseline[key], key);
    assert.equal(final.loops, 1);
    return { switches:8, resources:final };
  });
  await check('optional view3d save/load and reset compatibility', async () => {
    const result = await page.evaluate(() => {
      const node = App.graph._nodes[1];
      node.view3d = { height:1.7, rotation:35, scale:1.1 };
      App.graph._nodes[2].properties.view3d = { kind:'buffer', height:0.6 };
      const saved = App.serializeGraphDataForSave();
      delete saved.extra.factory3d; // Exercise first-import migration of legacy attributes.
      const rootAttributes = saved.nodes.find(row => row.id === node.id).view3d;
      App.applyGraphData(saved, { source:'file', fitViewport:false });
      const restored = App.graph.getNodeById(node.id);
      return { rootAttributes, restored:restored.view3d,
        buffer:App.getVisualizationState().nodes.find(row => row.nodeId === App.graph._nodes[2].id).kind };
    });
    assert.deepEqual(result.restored, result.rootAttributes); assert.equal(result.buffer, 'buffer');
    await page.waitForTimeout(120);
    await page.locator('#btnReset').click();
    assert.equal(await page.evaluate(() => simNow()), 0);
    return result;
  });
  await check('actual GLB loader, optional model replacement and disposal', async () => {
    assert.equal(await page.evaluate(() => !!FactSim3D.threeLoaders),false);
    // Minimal valid glTF triangle with an embedded buffer; no downloaded model.
    const binary = Buffer.alloc(36);
    [0,0,0, 1,0,0, 0,1,0].forEach((value, index) => binary.writeFloatLE(value, index * 4));
    const gltf = { asset:{ version:'2.0' }, buffers:[{ byteLength:36 }], bufferViews:[{ buffer:0, byteOffset:0, byteLength:36 }],
      accessors:[{ bufferView:0, componentType:5126, count:3, type:'VEC3', min:[0,0,0], max:[1,1,0] }],
      meshes:[{ primitives:[{ attributes:{ POSITION:0 } }] }], nodes:[{ mesh:0 }], scenes:[{ nodes:[0] }], scene:0 };
    const json = Buffer.from(JSON.stringify(gltf));
    const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 0x20); json.copy(padded);
    const header = Buffer.alloc(20); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4);
    header.writeUInt32LE(28 + padded.length + binary.length, 8); header.writeUInt32LE(padded.length, 12); header.writeUInt32LE(0x4e4f534a, 16);
    const binHeader = Buffer.alloc(8); binHeader.writeUInt32LE(binary.length, 0); binHeader.writeUInt32LE(0x004e4942, 4);
    const fixtureRoute = '**/tmp/view3d-fixture.glb';
    await page.route(fixtureRoute, route => route.fulfill({
      contentType:'model/gltf-binary',
      body:Buffer.concat([header, padded, binHeader, binary])
    }));
    await page.evaluate(() => {
      FactSim3D.models.register('test-model', 'tmp/view3d-fixture.glb');
      App.factoryLayout3D.update(App.factoryLayout3D.objectForNode(App.graph._nodes[1].id).id, { model:'test-model' });
    });
    await page.waitForFunction(() => !!App.view3d.viewer.nodes.entries.get(App.factoryLayout3D.objectForNode(App.graph._nodes[1].id).id).model);
    // Verify the imported model reaches a ready scene before testing disposal.
    // Removing it during parallel shader compilation can produce driver warnings.
    await page.waitForFunction(() => App.view3d.viewer.frameId === null);
    await page.evaluate(async () => {
      const blob = await (await fetch('tmp/view3d-fixture.glb')).blob();
      FactSim3D.models.register('test-local-file',new File([blob],'fixture.glb'));
      App.factoryLayout3D.update(App.factoryLayout3D.objectForNode(App.graph._nodes[1].id).id,{ model:'test-local-file' });
    });
    await page.waitForFunction(() => !!App.view3d.viewer.nodes.entries.get(App.factoryLayout3D.objectForNode(App.graph._nodes[1].id).id).model);
    await page.evaluate(() => {
      App.factoryLayout3D.update(App.factoryLayout3D.objectForNode(App.graph._nodes[1].id).id,{ model:'' });
    });
    await page.waitForFunction(() => !App.view3d.viewer.nodes.entries.get(App.factoryLayout3D.objectForNode(App.graph._nodes[1].id).id).model);
    await page.unroute(fixtureRoute);
  });
  await check('workspace tabs switch one left menu at a time and keep the canvas visible', async () => {
    const graphTab = page.locator('#visualizationTabGraph');
    const viewTab = page.locator('#visualizationTab3D');
    const aiTab = page.locator('#workspaceTabAI');
    const visiblePanels = () => page.locator('#sidebar .workspaceTabPanel:visible').evaluateAll(panels => panels.map(panel => panel.id));
    await viewTab.click();
    await page.waitForFunction(() => App.view3d.viewer.active);
    await aiTab.click();
    assert.deepEqual(await visiblePanels(), ['aiPanel']);
    assert.equal(await aiTab.getAttribute('aria-pressed'), 'true');
    assert.equal(await viewTab.getAttribute('aria-selected'), 'true');
    assert.equal(await page.evaluate(() => App.view3d.viewer.active), true);
    await page.locator('#aiChatInput').fill('Draft');
    assert.equal(await page.locator('#aiProviderSelect').isVisible(), false);
    await page.locator('#aiSettingsToggle').click();
    assert.equal(await page.locator('#aiProviderSelect').isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#aiChatInput').inputValue(), 'Draft');
    await aiTab.click();
    assert.deepEqual(await visiblePanels(), ['workspace3DMenu']);
    await viewTab.focus();
    await page.keyboard.press('Home');
    assert.deepEqual(await visiblePanels(), ['workspaceNodePanel']);
    assert.equal(await graphTab.getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('#view3dPanel').isVisible(), false);
    await aiTab.click();
    assert.deepEqual(await visiblePanels(), ['aiPanel']);
    assert.equal(await page.locator('#aiChatInput').inputValue(), 'Draft');
    assert.equal(await graphTab.getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('#graph').isVisible(), true);
    await graphTab.focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => App.view3d.viewer.active);
    assert.deepEqual(await visiblePanels(), ['workspace3DMenu']);
    const editorToggle = page.locator('[data-world-mode="edit"]');
    await editorToggle.click();
    assert.equal(await page.locator('#workspace3DMenu #factory3dEditor').isVisible(), true);
    await editorToggle.click();
    assert.equal(await page.locator('#factory3dEditor').isVisible(), false);
  });
  await check('mobile Menu / Canvas / Timeline navigation shares the workspace tabs', async () => {
    await page.setViewportSize({ width:390, height:844 });
    await page.locator('[data-mobile-panel="menu"]').click();
    await page.locator('#visualizationTab3D').click();
    await page.locator('[data-mobile-panel="canvas"]').click();
    await page.waitForFunction(() => App.view3d.viewer.active && App.view3d.canvas.clientWidth > 0 && App.view3d.canvas.clientHeight > 0);
    const size = await page.evaluate(() => {
      const viewer = App.view3d.viewer;
      return { width:viewer.canvas.clientWidth, height:viewer.canvas.clientHeight,
        aspect:viewer.canvas.width / viewer.canvas.height };
    });
    assert.ok(Math.abs(size.aspect - size.width / size.height) < 0.01);
    await page.locator('[data-mobile-panel="menu"]').click(); await page.waitForFunction(() => !App.view3d.viewer.active);
    await page.locator('#workspaceTabAI').click();
    assert.equal(await page.locator('#aiChatInput').isVisible(), true);
    await page.locator('[data-mobile-panel="timeline"]').click();
    await page.locator('#timelineHeader').waitFor({state:'visible'});
    const toolbar = await page.locator('#timelineChartActions').evaluate(actions => ({
      height:actions.parentElement.clientHeight,
      allActionsFit:actions.scrollWidth <= actions.clientWidth
    }));
    assert.ok(toolbar.height <= 48);
    assert.equal(toolbar.allActionsFit,true);
    await page.locator('[data-mobile-panel="canvas"]').click(); await page.waitForFunction(() => App.view3d.viewer.active);
    assert.equal(await shortcuts.isVisible(), false);
    const views = await page.locator('#view3dViews').boundingBox();
    const canvas = await factoryCanvas.boundingBox();
    assert.ok(views.y >= canvas.y && views.y + views.height <= canvas.y + canvas.height);
    assert.ok(views.x >= 0 && views.x + views.width <= page.viewportSize().width);
    await page.screenshot({ path:path.join(temporary, 'view3d-mobile.png') });
    await page.locator('[data-mobile-panel="menu"]').click();
    await page.locator('#visualizationTabGraph').click();
    await page.locator('[data-mobile-panel="canvas"]').click();
    assert.equal(await page.evaluate(() => document.body.classList.contains('view3d-active')), false);
    assert.deepEqual(await shortcuts.locator('li:visible kbd').allTextContents(), ['F','H']);
    await page.setViewportSize({ width:1440, height:900 });
    await page.locator('#visualizationTab3D').click();
    await page.waitForFunction(() => App.view3d.viewer.active);
    await page.evaluate(() => App.view3d.fit());
    return size;
  });
  await check('the bottom dock shows only Timeline and can still pop out', async () => {
    assert.equal(await page.locator('#timelineDock [role="tab"]').count(), 0);
    const header = await page.locator('#timelineHeader').boundingBox();
    const chart = await page.locator('#timelineCanvas').boundingBox();
    assert.ok(header && header.height <= 36);
    assert.ok(chart && chart.height > header.height);
    const opened = page.waitForEvent('popup');
    await page.locator('#timelineChartPopoutBtn').click();
    const popup = await opened;
    assert.equal(await popup.locator('#timelineCanvas').isVisible(), true);
    await popup.locator('.workspacePopoutActions button').last().click();
    await page.locator('#timelineDock #timelineCanvas').waitFor({ state:'visible' });
  });
  await check('dragging the side menu resizes the 3D canvas and the timeline dock', async () => {
    await page.evaluate(() => App.setSidebarHidden(false,{persist:false}));
    const rail = page.locator('#sidebarDragRail');
    const sidebar = page.locator('#sidebar');
    assert.equal(await rail.evaluate(element => getComputedStyle(element,'::before').content),'none');
    assert.equal(await rail.evaluate(element => getComputedStyle(element).cursor),'ew-resize');
    const before = await sidebar.evaluate(menu => menu.offsetWidth);
    const drag = async delta => {
      await page.waitForFunction(() => {
        const sidebar = document.getElementById('sidebar').getBoundingClientRect();
        const handle = document.getElementById('sidebarDragRail').getBoundingClientRect();
        return Math.abs(handle.left + handle.width / 2 - sidebar.right) < 1;
      });
      const {x,y,width,height} = await rail.boundingBox();
      await page.mouse.move(x + width / 2,y + height / 2);
      await page.mouse.down();
      await page.mouse.move(x + width / 2 + delta,y + height / 2,{steps:8});
      await page.mouse.up();
    };
    await drag(120);
    assert.equal(await sidebar.evaluate(menu => menu.offsetWidth),before + 120);
    await page.waitForFunction(width => [document.getElementById('view3dCanvas'),document.getElementById('timelineDock')]
      .every(element => Math.abs(element.getBoundingClientRect().left - width) < 1),before + 120);
    await drag(-120);
    assert.equal(await sidebar.evaluate(menu => menu.offsetWidth),before);
  });
  await check('Graph editing still works after switching the canvas', async () => {
    await page.locator('#visualizationTabGraph').click();
    const original = await page.evaluate(() => App.graph._nodes[1].pos[0]);
    const spatial = await page.evaluate(() => App.factoryLayout3D.objectForNode(App.graph._nodes[1].id).position);
    await page.evaluate(() => { App.graph._nodes[1].pos[0] += 50; App.canvas.setDirty(true, true); });
    await page.locator('#visualizationTab3D').click();
    await page.waitForFunction(() => App.view3d.viewer.active);
    assert.equal(await page.evaluate(() => App.graph._nodes[1].pos[0]), original + 50);
    assert.deepEqual(await page.evaluate(() => App.factoryLayout3D.objectForNode(App.graph._nodes[1].id).position), spatial);
  });
  await check('only confirmed Graph nodes appear in the 3D equipment list', async () => {
    const list = page.locator('#view3dEquipment');
    const count = await list.locator('option').count();
    const add = page.locator('#btnAddNode');
    const begin = async () => {
      await page.locator('#visualizationTabGraph').click();
      if(!await add.isVisible()) await page.locator('#addNodePanel .panelHeader').click();
      await add.click();
    };
    const show = async () => {
      await page.locator('#visualizationTab3D').click();
      await page.waitForFunction(() => App.view3d.viewer.active);
    };
    await begin();
    await show();
    assert.equal(await list.locator('option').count(),count);
    await begin();
    await graphCanvas.click({position:{x:540,y:185}});
    await show();
    assert.equal(await list.locator('option').count(),count+1);
    const id = await list.inputValue();
    assert.ok(id);
    const radius = await page.evaluate(() => App.view3d.viewer.camera.radius);
    await list.selectOption({index:1});
    await list.selectOption(id);
    assert.equal(await page.evaluate(() => App.view3d.viewer.camera.radius),radius);
    await page.locator('#visualizationTabGraph').click();
    await graphCanvas.focus();
    await page.keyboard.press('Delete');
    await show();
    assert.equal(await list.locator('option').count(),count);
    assert.equal(await page.evaluate(id=>App.view3d.viewer.nodes.entries.has(id),id),false);
  });
  await check('animation and model colors are selected independently and restored from project JSON', async () => {
    await runtime.loadExample('simple');
    await page.waitForFunction(() => App.view3d.viewer.animations.robots.size === 2);
    const type = page.locator('#view3dEntityType');
    const animation = page.locator('#view3dEntityAnimation');
    const entityColor = page.locator('#view3dEntityColor');
    const equipment = page.locator('#view3dEquipment');
    const equipmentColor = page.locator('#view3dEquipmentColor');
    const [robot,otherRobot] = await page.evaluate(() => [...App.view3d.viewer.animations.robots.keys()]);
    const [first,second] = await page.evaluate(() => App.entityModelForGraph(App.graph).list().map(row => ({
      id:row.typeId, appearance:row.appearance
    })));
    assert.ok(first && second && robot && otherRobot);
    assert.equal(await entityColor.locator('option').count(),11);
    assert.equal(await equipmentColor.locator('option').count(),11);
    await equipment.selectOption(robot);
    assert.equal(await equipmentColor.inputValue(),'');
    await equipmentColor.selectOption('#426eab');
    const robotColors = await page.evaluate(([firstId,otherId]) => {
      const viewer = App.view3d.viewer;
      const hasPaint = (id,hex) => {
        const robot = viewer.animations.robots.get(id);
        const arm = robot.assemblies.find(part => part.mesh.name === 'robot-upper-arm');
        const tint = new FactSim3D.THREE.Color(hex);
        return [arm.shared.detail,arm.shared.distant].every(geometry => {
          const colors = geometry.getAttribute('color');
          for(let i=0;i<colors.count;i++){
            if(Math.abs(colors.getX(i) - tint.r) < 1e-5 && Math.abs(colors.getY(i) - tint.g) < 1e-5 &&
              Math.abs(colors.getZ(i) - tint.b) < 1e-5) return true;
          }
          return false;
        });
      };
      return [hasPaint(firstId,'#426eab'),hasPaint(otherId,'#ffd122')];
    },[robot,otherRobot]);
    assert.deepEqual(robotColors,[true,true]);
    await equipment.selectOption(otherRobot);
    assert.equal(await equipmentColor.inputValue(),'');
    await type.selectOption(first.id);
    assert.equal(await animation.inputValue(),'box');
    await entityColor.selectOption('#c95852');
    await animation.selectOption('agv');
    await type.selectOption(second.id);
    await animation.selectOption('worker');
    await entityColor.selectOption('#558c5c');
    const saved = await page.evaluate(() => App.serializeGraphDataForSave());
    await page.evaluate(project => {
      App.applyGraphData(JSON.parse(JSON.stringify(project)),{source:'file'});
    },saved);
    await equipment.selectOption(robot);
    assert.equal(await equipmentColor.inputValue(),'#426eab');
    await equipmentColor.selectOption('');
    assert.equal(await page.evaluate(id => App.factoryLayout3D.object(id).animation.color,robot),undefined);
    await type.selectOption(first.id);
    assert.equal(await animation.inputValue(),'agv');
    assert.equal(await entityColor.inputValue(),'#c95852');
    await type.selectOption(second.id);
    assert.equal(await animation.inputValue(),'worker');
    assert.equal(await entityColor.inputValue(),'#558c5c');
    const appearances = await page.evaluate(ids => ids.map(id => App.entityModelForGraph(App.graph).get(id).appearance),[first.id,second.id]);
    assert.deepEqual(appearances,[{...first.appearance,animation3d:'agv',color3d:'#c95852'},
      {...second.appearance,animation3d:'worker',color3d:'#558c5c'}]);
    await animation.selectOption('box');
    assert.equal(await page.evaluate(id => App.entityModelForGraph(App.graph).get(id).appearance.animation3d,second.id),undefined);
    assert.equal(await entityColor.inputValue(),'#558c5c');
    await entityColor.selectOption('');
    assert.equal(await page.evaluate(id => App.entityModelForGraph(App.graph).get(id).appearance.color3d,second.id),undefined);
  });
  await check('resource and browser console cleanliness', async () => {
    assert.deepEqual(report.pageErrors, []); assert.deepEqual(report.resourceErrors, []); assert.deepEqual(report.consoleErrors, []);
  });
  await check('welding animation is available in the equipment menu and survives a project round trip', async () => {
    const equipment = page.locator('#view3dEquipment'), animation = page.locator('#view3dAnimation');
    const robot = await page.evaluate(() => App.view3d.viewer.animations.robots.keys().next().value);
    await equipment.selectOption(robot);
    await animation.selectOption('welding');
    const color = page.locator('#view3dEquipmentColor');
    await color.selectOption('#6ba8d3');
    await page.waitForFunction(id => App.view3d.viewer.animations.weldingCells.get(id)?.color === '#6ba8d3',robot);
    const project = await page.evaluate(() => App.serializeGraphDataForSave());
    await page.evaluate(data => App.applyGraphData(JSON.parse(JSON.stringify(data)),{source:'file'}),project);
    await equipment.selectOption(robot);
    assert.equal(await animation.inputValue(),'welding');
    assert.equal(await color.inputValue(),'#6ba8d3');
    assert.equal(await page.evaluate(id => App.view3d.viewer.animations.weldingCells.get(id)?.robots.length,robot),2);
    await animation.selectOption('robot');
    assert.equal(await page.evaluate(id => App.view3d.viewer.animations.weldingCells.has(id),robot),false);
  });
  await check('failed Three.js load is isolated; Retry recovers', async () => {
    const failurePage = await page.context().newPage();
    await failurePage.route(/\/js\/vendor\/three\/three\.min\.js(\?|$)/, route => route.abort());
    await failurePage.goto(page.url());
    await failurePage.waitForFunction(() => App.graph && App.view3d);
    await failurePage.evaluate(() => { stopSimulation(); document.body.classList.add('landing-hidden'); });
    await failurePage.locator('#visualizationTab3D').click();
    await failurePage.waitForFunction(() => !document.getElementById('view3dRetry').hidden);
    assert.match(await failurePage.locator('#view3dMessage').innerText(), /could not be initialized/);
    await failurePage.locator('#visualizationTabGraph').click();
    assert.equal(await failurePage.evaluate(() => getComputedStyle(document.getElementById('graph')).visibility), 'visible');
    await failurePage.locator('#visualizationTab3D').click();
    await failurePage.waitForFunction(() => !document.getElementById('view3dRetry').hidden);
    await failurePage.unroute(/\/js\/vendor\/three\/three\.min\.js(\?|$)/);
    await failurePage.locator('#view3dRetry').click();
    await failurePage.waitForFunction(() => App.view3d.viewer?.active);
    await failurePage.close();
  });
  await check('fixed-step results match with the model and 3D views', async () => {
    const results = [];
    await runtime.setSimulationMode('dt');
    for(const view of ['Graph','3D']){
      await runtime.loadExample('simple');
      await page.locator(`#visualizationTab${view}`).click();
      if(view === '3D') await page.waitForFunction(() => App.view3d.viewer?.active);
      await runtime.setRandomSeed(1);
      await page.evaluate(show3d => {
        startSimulation();
        try{
          for(let step=1;step<=200;step++){
            App.engine.update(100);
            if(show3d && step%10===0) App.view3d.syncActivity(true);
          }
        }finally{ stopSimulation(); }
      },view === '3D');
      results.push(await runtime.getKpiSummary());
    }
    assert.equal(results[0].simTimeMs,20000);
    assert.ok(results[0].totalCompleted>0);
    assert.deepEqual(results[1],results[0]);
    return {simTimeMs:results[0].simTimeMs,totalCompleted:results[0].totalCompleted};
  });
  report.status = 'PASS';
}catch(error){ report.status = 'FAIL'; report.error = error.stack; process.exitCode = 1; }
finally {
  await fs.writeFile(path.join(repoRoot, reportPath), JSON.stringify(report, null, 2));
  await runtime.close();
}
console.log(JSON.stringify({ status:report.status, checks:report.checks.map(({ name, ok, error }) => ({ name, ok, error })),
  errors:report.error, report:reportPath }, null, 2));
