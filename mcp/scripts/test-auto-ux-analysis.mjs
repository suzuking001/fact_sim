import { FactSimRuntime } from '../dist/fact-sim-runtime.js';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const root = 'artifacts/auto-ux/';
const cycle = process.argv[2] || '09';
assert.match(cycle,/^(09|1[0-4])$/);
await fs.mkdir(root+'screenshots/',{recursive:true});
const metrics = {cycle};
const shot = async locator => {
  await locator.screenshot({path:root+'screenshots/'+cycle+'.png'});
};
const started = performance.now();
const runtime = new FactSimRuntime({ repoRoot:process.cwd(), preferredPort:0 });
const page = await runtime.ensureReady();
const errors=[];
const hook=p=>{p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5000)};
hook(page);
page.context().on('page',hook);
try {
  await runtime.reloadPage();
  await runtime.stopSimulation();
  await runtime.loadExample('sample_line2');
  await runtime.stopSimulation();
  await page.setViewportSize({width:1280,height:800});
  await page.evaluate(()=>{App.i18n.setLanguage('ja'); document.body.classList.add('landing-hidden');App.setSidebarHidden(false,{persist:false});App.setTimelineHidden(false);});
  const listOpen = async()=>{
    if(!await page.locator('#btnOpenNodeList').isVisible()) await page.locator('#addNodePanel .panelHeader').click();
    const opened=page.waitForEvent('popup');
    await page.locator('#btnOpenNodeList').click();
    const list=await opened;
    await list.setViewportSize({width:1050,height:615});
    await list.waitForFunction(()=>document.querySelectorAll('#nodePropsBody .nodePropsTitle').length>2);
    await list.waitForFunction(()=>document.styleSheets.length>1);
    return list;
  };
  if(cycle==='09'){
    const list=await listOpen(), filter=list.locator('#nodePropsFilter');
    const target = await list.locator('.node-id-link').nth(1).textContent();
    const begin=performance.now();
    await filter.fill('#'+target);
    await list.waitForFunction(()=>document.querySelector('#nodePropsSummary').textContent.includes('#'+document.querySelector('#nodePropsFilter').value.slice(1)) || document.querySelectorAll('.node-id-link').length<145);
    metrics.ids=await list.locator('.node-id-link').allTextContents();
    metrics.queryMs=performance.now()-begin;
    await shot(list);
    assert.deepEqual(metrics.ids,[target]);
    await filter.fill('Shuttle Stage');
    await list.waitForFunction(()=>document.querySelectorAll('.node-id-link').length>1);
    await page.selectOption('#workspaceLanguageSelect','en');
    await filter.fill('#'+target);
    await list.waitForFunction(()=>document.querySelectorAll('.node-id-link').length===1);
    assert.equal(await list.locator('.node-id-link').textContent(),target);
  }
  if(cycle==='10'){
    const list=await listOpen(), filter=list.locator('#nodePropsFilter');
    const count=await list.locator('.node-id-link').count();
    await list.locator('.node-id-link').nth(1).click();
    await filter.fill('no_match');
    await list.locator('.nodePropsEmptyHint').waitFor();
    metrics.hint=await list.locator('.nodePropsEmptyHint').textContent();
    metrics.summary=await list.locator('#nodePropsSummary').textContent();
    await shot(list);
    await filter.press('Escape');
    await list.waitForTimeout(150);
    metrics.restored=await list.locator('.node-id-link').count();
    assert.equal(metrics.restored,count);
    assert.match(metrics.hint,/検索/);
    assert.doesNotMatch(metrics.summary,/filter|selected/);
    await filter.fill('no_match');
    await list.locator('.nodePropsEmptyHint').waitFor();
    await page.selectOption('#workspaceLanguageSelect','en');
    await list.getByRole('button',{name:'Clear search'}).click();
    await list.waitForFunction(n=>document.querySelectorAll('.node-id-link').length===n,count);
    assert.equal(await filter.evaluate(el=>el===document.activeElement),true);
  }
  const dock=page.locator('#timelineDock'), canvas=page.locator('#timelineCanvas');
  if(['11','12','13'].includes(cycle)){
    metrics.simTime=await page.evaluate(()=>{
      startSimulation();
      for(let i=0;i<140;i++) App.engine.update(100);
      stopSimulation();
      App.timelineChart.capture();
      return simNow();
    });
    assert.ok(Math.abs(metrics.simTime-14000)<1);
  }
  if(cycle==='11'){
    const headerPixels=()=>page.evaluate(()=>{
      const {ctx,topPadding}=App.timelineChart;
      return Array.from(ctx.getImageData(0,0,ctx.canvas.width,topPadding).data);
    });
    const before=await headerPixels();
    await canvas.hover();
    await page.mouse.wheel(0,12);
    await page.waitForFunction(()=>App.timelineChart.scrollY===12);
    const after=await headerPixels();
    metrics.changedPixels=after.reduce((total,_,i)=>i%4===0 && after.slice(i,i+4).some((v,j)=>v!==before[i+j]) ? total+1 : total,0);
    await shot(dock);
    assert.equal(metrics.changedPixels,0);
    await canvas.click({position:{x:50,y:37}});
    assert.equal(await page.evaluate(()=>App.timelineChart.selectedNodeId==App.timelineChart._nodeList()[1].id),true);
  }
  if(cycle==='12'){
    await page.setViewportSize({width:390,height:844});
    await page.locator('[data-mobile-panel="timeline"]').click();
    await page.waitForFunction(()=>App.timelineChart.width>300 && App.timelineChart.width<=390);
    const measure = async()=>page.evaluate(()=>{
      const chart=App.timelineChart, ctx=chart.ctx, draw=ctx.fillText;
      const labels=[];
      ctx.fillText=function(text,x,y,...args){
        if(x>=chart.leftGutter && y<chart.topPadding) labels.push({text,left:x,right:x+this.measureText(text).width});
        return draw.call(this,text,x,y,...args);
      };
      try { chart.draw(); } finally { ctx.fillText=draw; }
      return {
        chartWidth:chart.width-chart.leftGutter-8,
        clipped:labels.filter(t=>t.right>chart.width).length,
        crowded:labels.filter((t,i)=>i>0 && labels[i-1].right+6>t.left).length,
        ticks:labels.map(t=>t.text)
      };
    });
    metrics.mobile=await measure();
    await shot(dock);
    assert.equal(metrics.mobile.clipped+metrics.mobile.crowded,0);
    assert.ok(metrics.mobile.chartWidth>=180 && metrics.mobile.ticks.length>=3);
    await page.evaluate(()=>App.i18n.setLanguage('en'));
    await page.setViewportSize({width:1280,height:800});
    await page.waitForFunction(()=>App.timelineChart.width>800);
    metrics.desktop=await measure();
    assert.equal(metrics.desktop.clipped+metrics.desktop.crowded,0);
    assert.ok(metrics.desktop.ticks.length>=6);
  }
  if(cycle==='13'){
    const rect=await canvas.boundingBox();
    const pan=async dx=>{
      await page.mouse.move(rect.x+650,rect.y+25);
      await page.mouse.down();
      await page.mouse.move(rect.x+650+dx,rect.y+25,{steps:4});
      await page.mouse.up();
    };
    const view=()=>page.evaluate(()=>({offset:App.timelineChart.offsetSec,follow:App.timelineChart.follow}));
    await pan(-300);
    metrics.short=await view();
    await shot(dock);
    assert.deepEqual(metrics.short,{offset:0,follow:true});
    await runtime.setSimulationTime(713000);
    await page.evaluate(()=>App.timelineChart.capture());
    await pan(200);
    metrics.back=await view();
    assert.ok(metrics.back.offset<613 && metrics.back.offset>113 && !metrics.back.follow);
    await canvas.dispatchEvent('wheel',{deltaY:-20000,shiftKey:true});
    assert.deepEqual(await view(),{offset:113,follow:false});
    await canvas.dispatchEvent('wheel',{deltaY:20000,shiftKey:true});
    assert.deepEqual(await view(),{offset:613,follow:false});
    await page.locator('#timelineFollowBtn').click();
    assert.deepEqual(await view(),{offset:613,follow:true});
  }
  if(cycle==='14'){
    const downloads=[];
    page.on('download',file=>downloads.push(file));
    await page.locator('#timelineExportBtn').click();
    await page.waitForTimeout(300);
    metrics.emptyDownloads=downloads.length;
    metrics.message=await page.locator('#toast.show').allTextContents();
    await shot(page);
    await page.evaluate(()=>{
      const chart=App.timelineChart;
      chart._nodeList()[0].title='工程A\r設備B';
      startSimulation();
      for(let i=0;i<140;i++) App.engine.update(100);
      stopSimulation();
      chart.capture();
    });
    const saved=page.waitForEvent('download');
    await page.locator('#timelineExportBtn').click();
    const csv=await fs.readFile(await (await saved).path(),'utf8');
    metrics.header=csv.split('\n')[0];
    metrics.hasQuotedCR=csv.includes('"工程A\r設備B #');
    assert.equal(metrics.emptyDownloads,0);
    assert.match(metrics.message.join(''),/CSV/);
    assert.equal(metrics.hasQuotedCR,true);
    assert.equal(metrics.header,'node,nodeId,nodeOrder,start,end,duration,state,workId,agvId');
    await runtime.loadExample('sample_line2');
    await runtime.stopSimulation();
    await page.evaluate(()=>App.i18n.setLanguage('en'));
    const opened=page.waitForEvent('popup');
    await page.locator('#timelineChartPopoutBtn').click();
    const popup=await opened;
    await popup.getByRole('button',{name:'Export CSV'}).click();
    await popup.getByRole('status').waitFor();
    assert.match(await popup.getByRole('status').textContent(),/simulation/);
  }
  assert.deepEqual(errors,[]);
} finally {
  metrics.elapsedMs=performance.now()-started;
  metrics.errors=errors;
  console.log(JSON.stringify(metrics));
  await runtime.close();
}
