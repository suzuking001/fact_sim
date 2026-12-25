import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FactSimRuntime } from '../dist/fact-sim-runtime.js';

const repoRoot = fileURLToPath(new URL('../../',import.meta.url));
const temporary = path.join(repoRoot,'tmp/ui-ux-next');
const runtime = new FactSimRuntime({repoRoot, preferredPort:0});
const checks = [], errors = [];
await mkdir(temporary,{recursive:true});

async function check(name, test){
  await test();
  checks.push(name);
}

try{
  const page = await runtime.ensureReady();
  const context = page.context();
  const recordError = error=>errors.push(error.message);
  page.on('pageerror',recordError);
  page.setDefaultTimeout(8000);
  await runtime.loadExample('sample_line2');
  await runtime.stopSimulation();
  await page.evaluate(()=>{
    App.i18n.setLanguage('ja');
    App.setSidebarHidden(false,{persist:false});
    App.resetToInitialState();
  });
  const dialog = page.locator('#timelineComparison');
  const compare = page.locator('#timelineCompareBtn');
  const tableRows = dialog.locator('tbody [data-equipment-id]');
  const column = name=>dialog.locator('th').filter({has:page.locator('[data-sort="'+name+'"]')});
  const readColumn = name=>dialog.locator('tbody td:nth-child('+name+')').evaluateAll(nodes=>nodes.map(node=>parseFloat(node.textContent)));
  const confirmOrder = async (index, descending)=>{
    const values = (await readColumn(index)).filter(Number.isFinite);
    assert.ok(values.length > 10);
    assert.ok(values.every((value,i)=>i===0 || (descending ? values[i-1]>=value : values[i-1]<=value)));
  };
  await check('empty records and Escape',async()=>{
    await compare.click();
    assert.equal(await tableRows.count(),0);
    await dialog.getByText('モデルを実行すると、設備ごとの状態が記録されます。').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(),false);
    await compare.evaluate(element=>{ if(element.ownerDocument.activeElement!==element) throw new Error('Compare button lost focus'); });
  });
  await check('recording preserves history without sorting established rows at each event',async()=>{
    const result=await page.evaluate(()=>{
      const nodes=[1,2,3].map(id=>({id,title:'Machine '+id,properties:{timelineOrder:4-id},_state:'IDLE'}));
      let now=0,sorts=0;
      const graph={_nodes:nodes};
      const recording=Object.create(App.timelineChart),reference=Object.create(App.timelineChart);
      for(const chart of [recording,reference]){
        chart.graph=graph;
        chart.entries=new Map();
        chart._nowSec=()=>now;
        chart.draw=()=>{};
      }
      const sorted=recording._nodeList.bind(recording);
      recording._nodeList=()=>{sorts++;return sorted();};
      function step(time){
        now=time;
        recording.onStep(false);
        reference.capture();
      }
      step(0);
      sorts=0;
      nodes[0]._state='PROCESS';
      nodes[0]._currentWork={id:'A'};
      step(1);
      nodes[2]._state='WAIT';
      step(2);
      const steadySorts=sorts;
      nodes.push({id:4,title:'Extra',properties:{timelineOrder:0}});
      nodes[0].title='Renamed';
      step(3);
      nodes[1].properties.timelineOrder=5;
      step(605);
      return {steadySorts,recorded:[...recording.entries],expected:[...reference.entries]};
    });
    assert.equal(result.steadySorts,0);
    assert.deepEqual(result.recorded,result.expected);
  });
  await check('timeline follows type, title and identity changes during recording',async()=>{
    const rows=await page.evaluate(()=>{
      const chart=Object.create(App.timelineChart);
      const node={id:1,title:'Station',type:'factory/basic',_state:'PROCESS',_currentWork:{id:0}};
      chart.graph={_nodes:[node]};
      chart.entries=new Map();
      const snapshot=time=>{
        chart._nowSec=()=>time;
        chart.onStep(false);
        const entry=chart.entries.get(1);
        return [entry.label,entry.lastState,entry.lastWorkId,entry.segments.at(-1).end];
      };
      const samples=[snapshot(0)];
      node.title='SiNk';
      node._state='WAIT';
      samples.push(snapshot(1));
      node.title='Renamed';
      node.type='Factory/Note';
      samples.push(snapshot(2));
      node.type='factory/basic';
      samples.push(snapshot(3));
      chart.graph._nodes[0]={id:1,type:'Replacement',_stateName:'Recovery time',_workOffer:{id:7}};
      samples.push(snapshot(4));
      return samples;
    });
    assert.deepEqual(rows,[
      ['Station #1','process',0,0],
      ['Station #1','process',0,0],
      ['Station #1','process',0,0],
      ['Renamed #1','wait',0,3],
      ['Replacement #1','recovery',7,4]
    ]);
  });
  const sampled = await page.evaluate(()=>{
    startSimulation();
    for(let step=0;step<600;step++) App.engine.update(100);
    stopSimulation();
    const chart=App.timelineChart;
    chart.capture();
    chart.resize();
    const data=chart.equipmentComparison();
    assertResult(data);
    function assertResult({start,end,rows}){
      if(start!==0 || end!==60 || rows.length<100) throw new Error('Sample timing records are incomplete');
      for(const row of rows){
        if(['source','sink'].includes(row.node.properties.role)) throw new Error('Unexpected endpoint in comparison');
        if(Math.abs(row.process+row.wait+row.recovery+row.idle+row.other-(end-start))>1e-6) throw new Error('State durations do not add up to the recorded time');
      }
    }
    return { start:data.start, end:data.end, rows:data.rows.length };
  });
  await check('chart and model select the same equipment',async()=>{
    const box=await page.locator('#timelineCanvas').boundingBox();
    await page.mouse.click(box.x+48,box.y+26);
    const selected=await page.evaluate(()=>({chart:App.timelineChart.selectedNodeId, model:App.visualization.getSelection()}));
    assert.notEqual(selected.chart,null);
    assert.deepEqual(selected.model,[selected.chart]);
    await page.screenshot({path:path.join(temporary,'after-selection.png')});
    await page.mouse.click(box.x+48,box.y+26);
    assert.deepEqual(await page.evaluate(()=>App.visualization.getSelection()),[]);
  });
  await check('model review restores a hidden chart and opens equipment comparison',async()=>{
    const show = page.locator('#btnShowTimeline');
    assert.equal(await show.isVisible(),false);
    await page.evaluate(()=>App.setTimelineHidden(true,{toast:false}));
    await show.click();
    assert.equal(await page.locator('#timelineCanvas').isVisible(),true);
    assert.equal(await show.isVisible(),false);
    await page.evaluate(()=>App.setTimelineHidden(true,{toast:false}));
    await page.locator('#btnCompareEquipment').click();
    assert.equal(await dialog.isVisible(),true);
    assert.equal(await tableRows.count(),sampled.rows);
    await page.keyboard.press('Escape');
  });
  await check('recorded durations, utilization, and both sort orders',async()=>{
    await compare.click();
    assert.equal(await tableRows.count(),sampled.rows);
    assert.equal(await dialog.locator('#timelineComparisonRange').textContent(),'0.0–60.0 s');
    assert.equal(await column('wait').getAttribute('aria-sort'),'descending');
    await confirmOrder(2,true);
    const first=await tableRows.first().getAttribute('data-equipment-id');
    const match=await page.evaluate(id=>{
      const chart=App.timelineChart;
      const row=chart.equipmentComparison().rows.find(row=>String(row.node.id)===id);
      const utilization=chart._utilizationStats(chart.entries.get(row.node.id),60,0).pct;
      const segments=chart.entries.get(row.node.id).segments;
      const expected=segments.filter(segment=>segment.state==='wait').reduce((total,segment)=>total+segment.end-segment.start,0);
      chart.historySec=20;
      const window=chart.equipmentComparison();
      chart.historySec=600;
      const clipped=window.rows.every(row=>Math.abs(row.process+row.wait+row.recovery+row.idle+row.other-20)<1e-6);
      return { pct:row.utilization===utilization, wait:Math.abs(row.wait-expected)<1e-6, windowStart:window.start, windowEnd:window.end, clipped };
    },first);
    assert.deepEqual(match,{pct:true,wait:true,windowStart:40,windowEnd:60,clipped:true});
    await page.screenshot({path:path.join(temporary,'after-comparison.png')});
    await tableRows.first().click();
    assert.deepEqual(await page.evaluate(()=>App.visualization.getSelection().map(String)),[first]);
    await compare.click();
    await dialog.locator('[data-sort="wait"]').press('Enter');
    assert.equal(await column('wait').getAttribute('aria-sort'),'ascending');
    await confirmOrder(2,false);
    await dialog.locator('[data-sort="utilization"]').click();
    assert.equal(await column('utilization').getAttribute('aria-sort'),'descending');
    await confirmOrder(3,true);
    const detailed=await tableRows.first().getAttribute('data-equipment-id');
    await tableRows.first().click();
    assert.equal(await dialog.isVisible(),false);
    assert.deepEqual(await page.evaluate(()=>App.visualization.getSelection().map(String)),[detailed]);
  });
  await check('the chart fits the separate window and the dock after returning',async()=>{
    const matchesCanvasSize=()=>{
      const canvas=document.getElementById('timelineCanvas');
      const chart=(window.opener || window).App.timelineChart;
      const {width,height}=canvas.getBoundingClientRect();
      return width>0 && height>0 && chart.width===width && chart.height===height &&
        canvas.width===Math.floor(width*devicePixelRatio) && canvas.height===Math.floor(height*devicePixelRatio);
    };
    const opened=context.waitForEvent('page');
    await page.locator('#timelineChartPopoutBtn').click();
    const popup=await opened;
    popup.on('pageerror',recordError);
    await popup.waitForFunction(matchesCanvasSize);
    await page.locator('#btnCompareEquipment').click();
    await popup.locator('#timelineComparison').waitFor({state:'visible'});
    await popup.keyboard.press('Escape');
    const initialBox=await popup.locator('#timelineCanvas').boundingBox();
    assert.ok(initialBox.height>400);
    await popup.setViewportSize({width:980,height:600});
    await popup.waitForFunction(matchesCanvasSize);
    const resizedBox=await popup.locator('#timelineCanvas').boundingBox();
    assert.ok(resizedBox.width<initialBox.width && resizedBox.height<initialBox.height);
    await popup.getByRole('button',{name:'設備を比較',exact:true}).click();
    const popoutDialog=popup.locator('#timelineComparison');
    assert.equal(await popoutDialog.locator('tbody [data-equipment-id]').count(),sampled.rows);
    await page.evaluate(()=>App.i18n.setLanguage('en'));
    await popoutDialog.getByRole('heading',{name:'Compare equipment'}).waitFor();
    await popup.keyboard.press('Escape');
    assert.equal(await popoutDialog.isVisible(),false);
    await popup.getByRole('button',{name:'Return to Dock'}).click();
    await page.waitForFunction(matchesCanvasSize);
  });
  await check('mobile results take the user to the selected equipment',async()=>{
    await page.setViewportSize({width:390,height:844});
    await page.locator('[data-mobile-panel="menu"]').click();
    await page.locator('#btnCompareEquipment').click();
    assert.equal(await page.locator('[data-mobile-panel="timeline"]').getAttribute('aria-pressed'),'true');
    const box=await dialog.boundingBox();
    assert.ok(box.x>=0 && box.x+box.width<=390);
    await page.screenshot({path:path.join(temporary,'after-mobile-comparison.png')});
    const id=await tableRows.first().getAttribute('data-equipment-id');
    await tableRows.first().click();
    assert.equal(await page.locator('[data-mobile-panel="canvas"]').getAttribute('aria-pressed'),'true');
    assert.deepEqual(await page.evaluate(()=>App.visualization.getSelection().map(String)),[id]);
  });
  assert.deepEqual(errors,[]);
  await writeFile(path.join(temporary,'timeline-comparison.json'),JSON.stringify({checks,errors,sampled},null,2));
  console.log('Timeline comparison: '+checks.length+' checks passed');
}finally{
  await runtime.close();
}
