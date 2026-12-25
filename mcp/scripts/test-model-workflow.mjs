import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {FactSimRuntime} from '../dist/fact-sim-runtime.js';

const repoRoot = fileURLToPath(new URL('../../',import.meta.url));
const screenshots = process.env.FACTSIM_WORKFLOW_SCREENSHOT_DIR || path.join(repoRoot,'tmp/ui-ux');
const reports = process.env.FACTSIM_WORKFLOW_REPORT_DIR || path.join(repoRoot,'artifacts/ui-ux');
await mkdir(screenshots,{recursive:true});
await mkdir(reports,{recursive:true});
const runtime = new FactSimRuntime({repoRoot,preferredPort:0});
const page = await runtime.ensureReady();
const context = page.context();
const errors = [], result = {checks:[],errors,actions:{}};
page.setDefaultTimeout(10000);
context.on('page',p=>p.on('pageerror',error=>errors.push(error.message)));
page.on('pageerror',error=>errors.push(error.message));
let clicks=0;
const loc=s=>page.locator(s);
const click=async s=>{await loc(s).click();clicks++;};
const shot=async name=>{await page.mouse.move(1210,165);await page.waitForTimeout(250);await page.screenshot({path:path.join(screenshots,'after-'+name+'.png')});};
const wait=(fn,arg)=>page.waitForFunction(fn,arg);
const coordinates=async(i,kind='center',slot=0)=>page.evaluate(({i,kind,slot})=>{
  const n=App.graph._nodes.find(node=>node.id===i);
  const p=kind==='center' ? [n.pos[0]+n.size[0]/2,n.pos[1]-12] : n.getConnectionPos(kind==='input',slot);
  return {x:(p[0]+App.canvas.ds.offset[0])*App.canvas.ds.scale,y:(p[1]+App.canvas.ds.offset[1])*App.canvas.ds.scale};
},{i,kind,slot});
const gesture=async(from,to,keys={})=>{
  if(keys.shift)await page.keyboard.down('Shift');
  await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:12});await page.mouse.up();clicks++;
  if(keys.shift)await page.keyboard.up('Shift');
};
const state=()=>loc('#simulationRunState').getAttribute('data-state');
const check=async(name,fn)=>{const start=clicks;await fn();result.checks.push(name);result.actions[name]=clicks-start;};
try{
  const landing = new URL(page.url());
  landing.searchParams.delete('skipLanding');
  await page.goto(landing.toString());
  await page.selectOption('#landingLanguageSelect','ja');
  await check('new starter model',async()=>{
    await click('#landingNewBtn');
    await wait(()=>App.graph._nodes.length===3 && document.body.classList.contains('landing-hidden'));
    const name=await loc('#visualizationTabGraph').textContent();
    assert.equal(name,'モデル');
    await page.waitForTimeout(350);
  });
  const ids=await page.evaluate(()=>Object.fromEntries(App.graph._nodes.map(n=>[n.properties.role,n.id])));
  await check('model groups fold independently and reveal the placement controls on demand',async()=>{
    const files=loc('#modelFileGroup > summary');
    const edit=loc('#modelEditGroup > summary');
    const review=loc('#modelReviewGroup > summary');
    await files.click();
    assert.ok(await loc('#btnSave').isHidden());
    assert.ok(await loc('#btnAddNode').isVisible());
    await edit.press('Space');
    assert.ok(await loc('#btnAddNode').isHidden());
    assert.ok(await loc('#btnOpenNodeList').isVisible());
    await review.click();
    assert.ok(await loc('#btnOpenNodeList').isHidden());
    assert.ok(await loc('#btnCompareEquipment').isHidden());
    await page.evaluate(()=>App.focusSidebarPanel('addNodePanel'));
    assert.ok(await loc('#btnAddNode').isVisible());
    assert.ok(await loc('#btnSave').isHidden());
    assert.ok(await loc('#btnFit').isHidden());
    await review.press('Enter');
    assert.ok(await loc('#btnCompareEquipment').isVisible());
    await files.press('Enter');
    assert.ok(await loc('#btnSave').isVisible());
  });
  await check('settings initially hide rendering, shortcuts and developer tools',async()=>{
    const settings=loc('#modelSettingsGroup > summary');
    assert.equal(await loc('#modelSettingsGroup .panelHeader:visible').count(),0);
    await settings.click();
    for(const id of ['advancedPanel','shortcutPanel','developerPanel']){
      const header=loc('#'+id+' .panelHeader');
      await header.click();
      assert.equal(await header.getAttribute('aria-expanded'),'true');
    }
    await settings.click();
    assert.ok(await loc('#btnEditNodeDefinition').isHidden());
  });
  await check('primary model actions stay visible while settings open and close',async()=>{
    const direct=['btnNewModel','btnLoad','btnSave','nodeKindPickerTrigger','btnAddNode','btnUndo','btnRedo','btnFit','btnOpenNodeList'];
    const checkActions=async()=>{
      for(const id of direct)assert.ok(await loc('#'+id).isVisible(),id);
    };
    await checkActions();
    assert.equal(await loc('#exampleSelect').isVisible(),false);
    await click('#controls .panelHeader');
    assert.ok(await loc('#exampleSelect').isVisible());
    await click('#sharePanel .panelHeader');
    assert.ok(await loc('#btnShareUrl').isVisible() && await loc('#btnExportHtml').isVisible());
    await checkActions();
    const tools=loc('#modelEditTools > summary');
    const toolHeaders=loc('#modelEditTools .sidebar-panel-collapsible > .panelHeader:visible');
    assert.equal(await toolHeaders.count(),0);
    await tools.press('Enter');
    assert.equal(await toolHeaders.count(),4);
    await click('#groupPanel .panelHeader');
    assert.ok(await loc('#btnAddGroup').isVisible() && await loc('#btnAddSyncroGroup').isVisible());
    await click('#layoutPanel .panelHeader');
    assert.ok(await loc('#btnAutoLayout').isVisible() && await loc('#btnSelectionLayout').isVisible());
    assert.equal(await loc('#btnAddGroup').isVisible(),false);
    await loc('#layoutPanel .panelHeader').press('Enter');
    assert.equal(await loc('#btnAutoLayout').isVisible(),false);
    await tools.click();
    assert.equal(await toolHeaders.count(),0);
    await page.evaluate(()=>App.focusSidebarPanel('groupPanel'));
    assert.ok(await loc('#btnAddGroup').isVisible());
    await click('#groupPanel .panelHeader');
    await tools.click();
    await checkActions();
    await click('#btnFit');
  });
  await check('edit processing time inline',async()=>{
    const p=await coordinates(ids.equipment);
    await page.mouse.click(p.x,p.y);clicks++;
    await click('#selectedNodeSettings summary');
    const editor=loc('#selectedNodeFields input[type=number]').first();
    await editor.fill('3.2');await editor.press('Enter');
    await wait(()=>App.graph._nodes.find(n=>n.properties.role==='equipment').properties.flow.nodes.find(n=>n.kind==='process').config.seconds===3.2);
    await shot('node-settings');
  });
  await check('equipment state fills stay the same across Model zoom levels',async()=>{
    const samples=await page.evaluate(()=>{
      const node=LiteGraph.createNode('factory/basic');
      node.title='設備';
      const renderer=Object.create(App.canvas);
      const surface=document.createElement('canvas');
      surface.width=500;
      surface.height=270;
      const ctx=surface.getContext('2d');
      const scales=[.42,.62,.77,.78,1,1.28];
      function draw(scale){
        renderer.ds={scale};
        ctx.setTransform(scale,0,0,scale,8,50);
        renderer.drawNodeShape(node,ctx,node.size,LiteGraph.NODE_DEFAULT_COLOR,LiteGraph.NODE_DEFAULT_BGCOLOR,false,false);
        const sample=y=>Array.from(ctx.getImageData(Math.floor(8+(node.size[0]-24)*scale),Math.floor(50+y*scale),1,1).data);
        return [sample(-14),sample(node.size[1]-16)];
      }
      return ['IDLE','PROCESS','WAIT','RECOVERY','ERROR'].map(state=>{
        node._state=state;
        return scales.map(draw);
      });
    });
    for(const colors of samples){
      for(const color of colors)assert.deepEqual(color,colors[0]);
    }
    for(const index of [0,1]){
      assert.equal(new Set(samples.map(colors=>String(colors[0][index]))).size,samples.length);
    }
  });
  await check('double-click opens the selected node details directly in a separate window',async()=>{
    await page.evaluate(()=>{
      const create=App.createFlowView;
      window.detailFlowBuilds=0;
      App.createFlowView=function(...args){
        window.detailFlowBuilds++;
        return create.apply(this,args);
      };
      window.restoreDetailFlowView=()=>{App.createFlowView=create;};
    });
    const p=await coordinates(ids.equipment);
    try{
      await page.mouse.click(p.x,p.y);clicks++;
      assert.deepEqual(context.pages(),[page]);
      assert.equal(await page.evaluate(()=>window.detailFlowBuilds),0);
      const opened=page.waitForEvent('popup');
      await page.mouse.dblclick(p.x,p.y);clicks+=2;
      const popup=await opened;
      await popup.locator('#selectionInspectorContent .flowNode[data-kind="process"]').waitFor();
      assert.equal(await loc('#selectionInspectorPanel').isVisible(),false);
      assert.deepEqual(await popup.locator('.workspacePopoutActions button').allTextContents(),['更新','消去','閉じる']);
      assert.equal(await popup.locator('.flowNode[data-kind="process"] input[type="number"]').first().inputValue(),'3.2');
      assert.equal(await popup.locator('#nodeDetailsTitleId').textContent(),'#'+ids.equipment);
      assert.equal(await page.evaluate(()=>window.detailFlowBuilds),1);
      await popup.screenshot({path:path.join(screenshots,'after-node-double-click.png')});

      const source=await coordinates(ids.source);
      const closed=popup.waitForEvent('close');
      await popup.getByRole('button',{name:'閉じる',exact:true}).click();
      await closed;
      const reopened=page.waitForEvent('popup');
      await page.mouse.dblclick(source.x,source.y);clicks+=2;
      const second=await reopened;
      await second.locator('#selectionInspectorContent .flowNode[data-kind="sourceSequence"]').waitFor();
      assert.equal(await second.locator('#nodeDetailsTitleId').textContent(),'#'+ids.source);
      assert.equal(await page.evaluate(()=>window.detailFlowBuilds),2);
      await second.close();
    }finally{
      await page.evaluate(()=>window.restoreDetailFlowView());
    }
  });
  await check('add equipment and cancel placement',async()=>{
    await click('#nodeKindPickerTrigger');
    await click('#nodeKindOption-buffer');
    await click('#btnAddNode');
    await page.mouse.click(1050,630);clicks++;
    await wait(()=>App.graph._nodes.length===4 && !App.placement.active);
    await click('#btnAddNode');
    await page.keyboard.press('Escape');
    await wait(()=>App.graph._nodes.length===4 && !App.placement.active);
  });
  const newId=await page.evaluate(()=>App.graph._nodes.at(-1).id);
  await check('connect, preview replacement, cancel, and undo redo',async()=>{
    const read=()=>page.evaluate(()=>Object.values(App.graph.links).map(l=>[l.origin_id,l.target_id]).sort());
    const initial=await read();
    let message='';
    page.once('dialog',async d=>{message=d.message();await d.dismiss();});
    await gesture(await coordinates(newId,'output'),await coordinates(ids.sink,'input'));
    assert.match(message,/置き換え/);
    assert.deepEqual(await read(),initial);
    page.once('dialog',async d=>d.accept());
    await gesture(await coordinates(newId,'output'),await coordinates(ids.sink,'input'));
    assert.notDeepEqual(await read(),initial);
    const output=await coordinates(ids.equipment,'output');
    const bufferInput=await coordinates(newId,'input');
    await page.mouse.click(output.x,output.y);clicks++;
    await loc('#graphConnectionHint').waitFor();
    assert.match(await loc('#graphConnectionHint').textContent(),/入力ポート/);
    const waitingLinks=await read();
    await page.keyboard.press('Escape');
    await loc('#graphConnectionHint').waitFor({state:'hidden'});
    assert.deepEqual(await read(),waitingLinks);
    await page.mouse.click(output.x,output.y);clicks++;
    await page.mouse.click(bufferInput.x,bufferInput.y);clicks++;
    await wait(id=>App.graph.getNodeById(id).inputs[0].link!=null,newId);
    const linked=await read();
    assert.equal(linked.length,3);
    await page.keyboard.press('Control+z');
    await wait(id=>App.graph.getNodeById(id)?.inputs[0].link==null,newId);
    await page.keyboard.press('Control+y');
    await wait(id=>App.graph.getNodeById(id)?.inputs[0].link!=null,newId);
    assert.deepEqual(await read(),linked);
    // An aborted reconnect from a wired input leaves its original connection.
    const input=await coordinates(ids.sink,'input');
    await page.keyboard.down('Shift');
    await page.mouse.move(input.x,input.y);await page.mouse.down();await page.mouse.move(1370,180,{steps:8});
    await page.keyboard.press('Escape');await page.mouse.up();await page.keyboard.up('Shift');
    assert.deepEqual(await read(),linked);
  });
  await check('run, pause, observe results, reset and rerun',async()=>{
    await click('#btnStart');
    await wait(()=>document.getElementById('simulationRunState').dataset.state==='running');
    await page.locator('#speedRange').focus();
    await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');
    await wait(()=>Number(document.getElementById('timelineCompletedCount').textContent)>0);
    await shot('running');
    await click('#btnStart');assert.equal(await state(),'paused');
    const time=await loc('#simTime').textContent();
    await page.waitForTimeout(300);
    assert.equal(await loc('#simTime').textContent(),time);
    const timeline=await loc('#timelineCanvas').boundingBox();
    await page.mouse.click(timeline.x+55,timeline.y+26);clicks++;
    await wait(id=>String(App.timelineChart.selectedNodeId)===String(id),ids.equipment);
    assert.deepEqual(await page.evaluate(()=>App.visualization.getSelection()),[ids.equipment]);
    assert.ok(await loc('#timelineSelection').isVisible());
    await click('#btnReset');await wait(()=>document.getElementById('simulationRunState').dataset.state==='reset');
    await wait(()=>document.getElementById('timelineCompletedCount').textContent==='0');
    assert.equal(await page.evaluate(id=>App.graph.getNodeById(id).properties.flow.nodes.find(n=>n.kind==='process').config.seconds,ids.equipment),3.2);
    await click('#btnStart');await click('#btnStart');
  });
  await check('save and reopen compatible JSON',async()=>{
    const downloadPromise=page.waitForEvent('download');
    await click('#btnSave');const download=await downloadPromise;
    await download.saveAs(path.join(screenshots,'roundtrip.json'));
    const chooserPromise=page.waitForEvent('filechooser');
    await click('#btnLoad');const chooser=await chooserPromise;
    await chooser.setFiles(path.join(screenshots,'roundtrip.json'));
    await wait(()=>document.getElementById('simulationRunState').dataset.state==='ready');
    assert.equal(await page.evaluate(()=>App.graph._nodes.length),4);
  });
  await check('AI from Model and 3D keeps mode, selection and draft',async()=>{
    const p=await coordinates(ids.equipment);
    await page.mouse.click(p.x,p.y);clicks++;
    await click('#workspaceTabAI');
    await wait(()=>!document.getElementById('aiContextTarget').textContent.includes('モデル全体'));
    assert.equal(await loc('#visualizationTabGraph').getAttribute('aria-selected'),'true');
    assert.equal(await loc('#aiSettings').isVisible(),false);
    await loc('#aiChatInput').fill('条件を確認');
    await shot('ai');
    result.chatHeight=(await loc('#aiChatMessages').boundingBox()).height;
    await click('#aiSettingsToggle');
    assert.equal(await loc('#aiProviderSelect').isVisible(),true);
    assert.equal(await loc('#aiChatInput').isVisible(),false);
    await page.keyboard.press('Escape');
    assert.equal(await loc('#aiChatInput').inputValue(),'条件を確認');
    await click('#visualizationTab3D');
    await wait(()=>App.view3d.viewer?.active);
    await click('#workspaceTabAI');
    assert.equal(await loc('#visualizationTab3D').getAttribute('aria-selected'),'true');
    assert.equal(await loc('#view3dPanel').isVisible(),true);
    assert.equal(await loc('#aiChatInput').inputValue(),'条件を確認');
    await shot('ai-3d');
    await click('#workspaceTabAI');
    assert.equal(await loc('#workspace3DMenu').isVisible(),true);
  });
  await check('mobile menu, AI chat and 3D',async()=>{
    await page.setViewportSize({width:390,height:844});
    await click('[data-mobile-panel="menu"]');
    await click('#workspaceTabAI');
    assert.equal(await loc('#aiChatInput').isVisible(),true);
    await shot('mobile-ai');
    await click('[data-mobile-panel="canvas"]');
    await wait(()=>App.view3d.viewer?.active);
    await shot('mobile-canvas');
    result.mobileHud=await loc('#editorTopHud').evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,viewport:innerWidth}));
  });
  await check('internal Flow commits and supports undo and redo from its window',async()=>{
    await page.setViewportSize({width:1440,height:900});
    await click('#visualizationTabGraph');
    const p=await coordinates(ids.equipment);
    await page.mouse.click(p.x,p.y);clicks++;
    await click('#selectedNodeSettings summary');
    const opened=context.waitForEvent('page');
    await click('#selectedNodeFields button');
    const popup=await opened;
    popup.setDefaultTimeout(10000);
    const timer=popup.locator('.flowNode[data-kind="process"] .flowTime input').first();
    await timer.fill('4.1');
    await timer.press('Enter');
    const read=()=>page.evaluate(id=>App.graph.getNodeById(id).properties.flow.nodes.find(step=>step.kind==='process').config.seconds,ids.equipment);
    assert.equal(await read(),4.1);
    await popup.locator('.flowToolbar').getByRole('button',{name:'元に戻す',exact:true}).click();
    assert.equal(await read(),3.2);
    await popup.keyboard.press('Control+y');
    assert.equal(await read(),4.1);
    await popup.close();
  });
  await check('work moves continuously across equipment handoffs',async()=>{
    await runtime.loadExample('simple');
    const motion=await page.evaluate(()=>{
      startSimulation();
      const realNow=performance.now;
      let wall=performance.now();
      performance.now=()=>wall;
      const canvas={graph:App.graph,computeConnectionPoint:App.canvas.computeConnectionPoint.bind(App.canvas)};
      const ctx=document.createElement('canvas').getContext('2d');
      const markers=[];
      const arc=ctx.arc.bind(ctx);
      ctx.arc=(x,y,radius,...angles)=>{
        if(radius>3)markers.push([x,y]);
        arc(x,y,radius,...angles);
      };
      let id,previous,previousLink,handoffs=0,maxFrameStep=0;
      try{
        for(let frame=0;frame<340;frame++){
          wall+=16;
          App.engine.update(16);
          markers.length=0;
          WorkLinkAnimator.draw(canvas,ctx);
          const rows=WorkLinkAnimator.animations;
          id??=rows[0]?.entityId;
          const index=rows.findIndex(row=>row.entityId===id);
          if(index<0)continue;
          const row=rows[index],point=markers[index];
          if(previous){
            const distance=Math.hypot(point[0]-previous[0],point[1]-previous[1]);
            maxFrameStep=Math.max(maxFrameStep,distance);
            if(previousLink!==row.linkId)handoffs++;
          }
          previous=point;
          previousLink=row.linkId;
        }
        return {handoffs,maxFrameStep,completed:App.graph._nodes.find(node=>node.properties.role==='sink')._recv.length};
      }finally{
        performance.now=realNow;
        stopSimulation();
      }
    });
    assert.equal(motion.handoffs,2);
    assert.ok(motion.maxFrameStep>0 && motion.maxFrameStep<45,JSON.stringify(motion));
    assert.equal(motion.completed,1);
    result.handoff=motion;
  });
  await check('waiting work sits on the output port and the port still connects',async()=>{
    for(const flip of [false,true]){
      await runtime.loadExample('simple');
      const nodeId=await page.evaluate(flip=>{
        const [node,downstream]=App.graph._nodes.filter(n=>n.properties.role==='equipment');
        node.properties.flipIO=flip;
        if(flip)refreshFlipIO(node);
        downstream.canAcceptEntityInput=()=>false;
        return node.id;
      },flip);
      await runtime.startSimulation();
      await wait(id=>WorkLinkAnimator.sample(App.graph).some(row=>row.nodeId===id && row.waitingOutputSlot===0),nodeId);
      await runtime.stopSimulation();
      const markerOnPort=await page.evaluate(id=>{
        const canvas=App.canvas,ctx=canvas.ctx;
        const port=canvas.graph.getNodeById(id).getConnectionPos(false,0);
        const arc=ctx.arc;
        let found=false;
        ctx.arc=function(x,y,radius,...args){
          if(radius===14 && x===port[0] && y===port[1])found=true;
          arc.call(this,x,y,radius,...args);
        };
        try{canvas.draw(true,true);}
        finally{ctx.arc=arc;}
        return found;
      },nodeId);
      assert.ok(markerOnPort);
      const p=await coordinates(nodeId,'output');
      await page.mouse.click(p.x,p.y);clicks++;
      await loc('#graphConnectionHint').waitFor();
      await page.keyboard.press('Escape');
      await loc('#graphConnectionHint').waitFor({state:'hidden'});
      await shot(flip ? 'port-wait-flipped' : 'port-wait');
    }
  });
  await check('a merged work waits at its actual output until the next machine accepts it',async()=>{
    await runtime.loadExample('sample_line2');
    await runtime.setSimulationMode('dt');
    const frames=await page.evaluate(()=>{
      const canvas=App.canvas,graph=canvas.graph,node=graph.getNodeById(206);
      const downstream=graph.getNodeById(graph.links[node.outputs[0].links[0]].target_id);
      // Hold the second input until the first is parked, then block the transfer to #63.
      const accept=node.canAcceptEntityInput,nextAccept=downstream.canAcceptEntityInput;
      node.canAcceptEntityInput=function(slot,entity){
        return !(slot===1 && simNow()<72100) && accept.call(this,slot,entity);
      };
      downstream.canAcceptEntityInput=function(slot,entity){
        return simNow()>=80500 && nextAccept.call(this,slot,entity);
      };
      startSimulation();
      try{
        let elapsed=0;
        const sample=seconds=>{
          for(;elapsed<seconds*1000;elapsed+=100)App.engine.update(100);
          return WorkLinkAnimator.sample(graph,simNow(),true).find(row=>row.nodeId===node.id);
        };
        const input=sample(71);
        const merging=sample(73);
        const waiting=sample(78);
        const offer=node._flowRuntime.offers.find(o=>o.entity.instanceId===waiting.entityId);
        const point=WorkLinkAnimator.position(canvas,waiting);
        const port=node.getConnectionPos(false,offer.slot);
        const held=sample(80);
        const released=sample(81);
        return {
          input:input.waitingInputSlot,merging:merging.mergingInputSlot,
          sameWork:input.entityId===waiting.entityId && held.entityId===waiting.entityId,
          slot:waiting.waitingOutputSlot,stillHeld:held.waitingOutputSlot,
          atOutput:point[0]===port[0] && point[1]===port[1],
          mergingAfter:waiting.mergingInputSlot,released:released?.entityId!==waiting.entityId
        };
      }finally{
        node.canAcceptEntityInput=accept;
        downstream.canAcceptEntityInput=nextAccept;
        stopSimulation();
      }
    });
    assert.deepEqual(frames,{
      input:0,merging:0,sameWork:true,slot:0,stillHeld:0,atOutput:true,mergingAfter:undefined,released:true
    });
  });
  await check('simulation reuses static wiring and redraws it after selection or navigation',async()=>{
    await runtime.loadExample('sample_line2');
    const paints=await page.evaluate(()=>{
      const canvas=App.canvas;
      const front=canvas.drawFrontCanvas,back=canvas.drawBackCanvas;
      const draws={front:0,back:0};
      canvas.drawFrontCanvas=function(...args){draws.front++;return front.apply(this,args);};
      canvas.drawBackCanvas=function(...args){draws.back++;return back.apply(this,args);};
      const paint=()=>{
        App.resetRenderBudget();
        App.redrawModelAfterSimulationStep();
        return {...draws};
      };
      startSimulation();
      try{
        canvas.draw(true,true);
        draws.front=draws.back=0;
        for(let step=0;step<4;step++){
          App.engine.update(100);
          paint();
        }
        const steady={...draws};
        canvas.selectNode(App.graph.getNodeById(239));
        const selected=paint();
        canvas.deselectAllNodes();
        const cleared=paint();
        canvas.setZoom(canvas.ds.scale*1.2);
        const zoomed=paint();
        return {steady,selected,cleared,zoomed};
      }finally{
        canvas.drawFrontCanvas=front;
        canvas.drawBackCanvas=back;
        stopSimulation();
      }
    });
    assert.deepEqual(paints,{
      steady:{front:4,back:0},selected:{front:5,back:1},
      cleared:{front:6,back:2},zoomed:{front:7,back:3}
    });
  });
  await check('moving and waiting work are drawn in front of nodes',async()=>{
    await runtime.loadExample('sample_line2');
    await runtime.setSimulationMode('dt');
    const frames=await page.evaluate(()=>{
      const canvas=App.canvas,node=App.graph.getNodeById(239);
      const crossing=App.graph.getNodeById(243);
      App.graph.getNodeById(228).pos[0]+=360;
      const radius=Math.min(window.NODES_CONFIG?.animations?.radius || 22.5,14);
      canvas.draw(true,true);
      const frames=[];
      function recordFrame(){
        const row=WorkLinkAnimator.sample(App.graph).find(row=>row.nodeId===node.id && row.entity.typeId==='type-carrier-1');
        const point=WorkLinkAnimator.position(canvas,row);
        // Route the moving work behind the body of another node.
        if(!row.waiting)crossing.pos=[point[0]-45,point[1]-55];
        const slot=App.graph.links[row.linkId].target_slot;
        const port=node.getConnectionPos(true,slot);
        const atPort=point.every((value,i)=>value===port[i]);
        const layers={front:0,back:0};
        const restore=Object.entries({front:canvas.ctx,back:canvas.bgctx}).map(([layer,ctx])=>{
          const roundRect=ctx.roundRect;
          ctx.roundRect=function(x,y,w,h,...args){
            if(w===2*radius && h===2*radius && Math.abs(x+radius-point[0])<.001 && Math.abs(y+radius-point[1])<.001)layers[layer]++;
            roundRect.call(this,x,y,w,h,...args);
          };
          return ()=>{ctx.roundRect=roundRect;};
        });
        try{canvas.draw(true,true);}
        finally{restore.forEach(reset=>reset());}
        return {waiting:row.waiting,atPort,layers};
      }
      startSimulation();
      try{
        for(let step=1;step<=81;step++){
          App.engine.update(100);
          if(step===75 || step===81)frames.push(recordFrame());
        }
      }finally{stopSimulation();}
      return frames;
    });
    assert.deepEqual(frames,[
      {waiting:false,atPort:false,layers:{front:1,back:0}},
      {waiting:true,atPort:true,layers:{front:1,back:0}}
    ]);
  });
  await check('moving work follows the sampled connections at 128x speed',async()=>{
    await runtime.loadExample('sample_line2');
    await runtime.setSimulationMode('dt');
    const speed=128;
    await runtime.setPlaybackSpeed(speed);
    const motion=await page.evaluate(speed=>{
      const canvas=App.canvas,ctx=document.createElement('canvas').getContext('2d');
      const registry=App.entityModelForGraph(canvas.graph);
      const realNow=performance.now;
      let wall=performance.now(),maxOffset=0,movingSamples=0,linkChanges=0;
      const markers=[],previousLinks=new Map();
      const arc=ctx.arc;
      ctx.arc=function(x,y,radius,...angles){
        if(radius>3)markers.push([x,y]);
        arc.call(this,x,y,radius,...angles);
      };
      startSimulation();
      performance.now=()=>wall;
      try{
        for(let frame=0;frame<35;frame++){
          wall+=16;
          App.engine.update(16*speed);
          markers.length=0;
          WorkLinkAnimator.draw(canvas,ctx);
          let index=0;
          for(const row of WorkLinkAnimator.animations){
            if(registry.get(row.entity.typeId).appearance.shape!=='circle')continue;
            const target=WorkLinkAnimator.position(canvas,row);
            if(!target)continue;
            const point=markers[index++];
            if(row.waiting || row.waitingInputSlot!==undefined)continue;
            const previous=previousLinks.get(row.entityId);
            if(previous!==undefined && previous!==row.linkId)linkChanges++;
            previousLinks.set(row.entityId,row.linkId);
            movingSamples++;
            maxOffset=Math.max(maxOffset,Math.hypot(point[0]-target[0],point[1]-target[1]));
          }
        }
      }finally{
        performance.now=realNow;
        stopSimulation();
      }
      return {movingSamples,linkChanges,maxOffset};
    },speed);
    assert.ok(motion.movingSamples>0 && motion.linkChanges>0,JSON.stringify(motion));
    assert.ok(motion.maxOffset<.001,JSON.stringify(motion));
    result.highSpeedMotion=motion;
  });
  assert.deepEqual(errors,[]);
}catch(error){
  result.failure=error.stack;
  await shot('failure');
  throw error;
}finally{
  await writeFile(path.join(reports,'browser-results.json'),JSON.stringify(result,null,2));
  await runtime.close();
  console.log(`Model workflow: ${result.checks.length} checks passed, ${errors.length} browser errors`);
}
