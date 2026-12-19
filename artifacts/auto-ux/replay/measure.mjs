import {FactSimRuntime} from '../../../mcp/dist/fact-sim-runtime.js';
import fs from 'node:fs';
import path from 'node:path';
if(!process.argv[2])throw new Error('Supply the baseline checkout path');
const baseline=process.argv[2],previous=new FactSimRuntime({repoRoot:path.resolve(baseline),preferredPort:0});
const current=new FactSimRuntime({repoRoot:process.cwd(),preferredPort:0});
const results={baseline:[],current:[]};
async function measure(runtime){
  const base=await runtime.ensureReady();
  const ctx=await base.context().browser().newContext({locale:'ja-JP',viewport:{width:1366,height:768}});
  await ctx.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
  const p=await ctx.newPage(), errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(6000);
  try{
    await p.goto(new URL('/',base.url()).href);
    await p.click('#landingNewBtn');
    await p.waitForTimeout(480);
    const t=performance.now(),open=await p.locator('#btnAddNode').isVisible();
    if(!open)await p.click('#addNodePanel .panelHeader');
    await p.click('#btnAddNode');
    await p.locator('#graph').click({position:{x:790,y:170}});
    await p.waitForFunction(()=>App.graph._nodes.length===4&&!App.placement.active);
    const addMs=performance.now()-t;
    const t2=performance.now(), download=p.waitForEvent('download');
    const shortcut=await p.locator('#btnSave').getAttribute('aria-keyshortcuts');
    if(shortcut){await p.locator('#graph').focus();await p.keyboard.press('Control+s')}
    else {await p.click('#fileControls .panelHeader');await p.click('#btnSave')}
    await download;
    const saveMs=performance.now()-t2;
    await p.evaluate(async()=>{await makeExample('sample_line2');stopSimulation()});
    await p.waitForTimeout(320);
    const samples=await p.evaluate(async()=>{
      const values=[];
      for(let i=0;i<11;i++){
        const t=performance.now();fitToScreen({silent:true});App.canvas.draw(true,true);
        await new Promise(resolve=>requestAnimationFrame(resolve));if(i>0)values.push(performance.now()-t);
      }
      return {nodes:App.graph._nodes.length,values};
    });
    return {addClicks:open?2:3,addMs,saveActions:shortcut?1:2,saveMs,samples,errors};
  }finally{await ctx.close()}
}
try{
 for(let i=0;i<5;i++){
   for(const key of (i%2?['current','baseline']:['baseline','current'])){
     results[key].push(await measure(key==='current'?current:previous));
   }
 }
 const median=values=>{values.sort((a,b)=>a-b);const n=values.length;return (values[(n-1)>>1]+values[n>>1])/2};
 const stats=rows=>({addClicks:rows[0].addClicks,addMs:median(rows.map(r=>r.addMs)),saveActions:rows[0].saveActions,saveMs:median(rows.map(r=>r.saveMs)),drawMs:median(rows.flatMap(r=>r.samples.values)),errors:rows.flatMap(r=>r.errors).length});
 results.summary={baseline:stats(results.baseline),current:stats(results.current)};
 console.log(results.summary);
 fs.writeFileSync('artifacts/auto-ux/test-results/comparison.json',JSON.stringify(results,null,2));
}finally{await previous.close();await current.close()}
