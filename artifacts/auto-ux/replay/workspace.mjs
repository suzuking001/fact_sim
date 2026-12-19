import {FactSimRuntime} from '../../../mcp/dist/fact-sim-runtime.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const cases = {
'01': async({page,loc,click,shot,start,result,phase,assert,wait})=>{
 await start();
 const saved=await page.evaluate(()=>App.serializeGraphDataForSave());
 result.dialogs=[];page.on('dialog',async d=>{result.dialogs.push(d.message());await d.accept()});
 const invalid=structuredClone(saved);invalid.nodes[0].properties.flow.nodes=[null];
 const input=loc('#fileInput');
 await input.setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(invalid))});
 await wait(350);
 result.counts=await page.evaluate(()=>[App.graph._nodes.length,Object.keys(App.graph.links).length]);
 await shot();
 if(phase==='screenshots'){
  assert.deepEqual(result.counts,[3,2]);
  result.rejected=await page.evaluate(saved=>{
   const edits=[s=>s.links=[null],s=>s.groups=[null],s=>s.links[0][2]=999,s=>s.links[0][4]=-1,s=>s.links[1][0]=s.links[0][0],s=>s.nodes[0].properties.flow.links=[null],s=>s.nodes[0].properties.flow.nodes[0].outputs=[null],s=>s.nodes[0].inputs=[null],s=>s.nodes[1].id=s.nodes[0].id];
   return edits.map(edit=>{let data=structuredClone(saved);edit(data);try{App.assertFlowFileFormat(data);return false}catch{return true}})
  },saved); assert.ok(result.rejected.every(Boolean));
  result.samples=await page.evaluate(()=>Object.values(window.EXAMPLES).map(data=>App.assertFlowFileFormat(data).nodes.length));
  await input.setInputFiles({name:'valid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
  await wait(250);assert.equal(result.dialogs.length,1);
  assert.deepEqual(await page.evaluate(()=>App.graph._nodes.map(n=>n.title)),saved.nodes.map(n=>n.title));
 }
},
'02': async({page,start,loc,shot,result,phase,wait,assert})=>{
 await start();
 const json=await page.evaluate(()=>{
 const payload=App.serializeGraphDataForSave();
 const read=FileReader.prototype.readAsText;
 FileReader.prototype.readAsText=function(f,...args){
  if(f.name==='first.json')window.finishSlow=()=>read.call(this,f,...args);
  else read.call(this,f,...args);
 };return payload;});
 const pick=async (name,label)=>{json.nodes[1].title=label;await loc('#fileInput').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(json))})};
 await pick('first.json','OLD');await pick('second.json','NEW');
 await page.waitForFunction(()=>App.graph._nodes[1].title==='NEW');
 await page.evaluate(()=>window.finishSlow());await wait(320);
 result.final=await page.evaluate(()=>App.graph._nodes[1].title);
 await shot('02',{clip:{x:470,y:175,width:590,height:350}});
 if(phase==='screenshots')assert.equal(result.final,'NEW');
},
'03': async({page,start,loc,shot,result,phase,wait,assert})=>{
 await start();
 const bounds=()=>page.evaluate(()=>{
 const {ds,canvas}=App.canvas,rect=canvas.getBoundingClientRect();
 const left=document.querySelector('#sidebar').getBoundingClientRect().right;
 return {rect:[rect.x,rect.y,rect.width,rect.height],margin:Math.round((App.graph._nodes[0].pos[0]+ds.offset[0])*ds.scale+rect.x-left),scale:ds.scale};
 });
 result.initial=await bounds();
 await loc('#graph').focus();await page.keyboard.press('h');await wait(220);result.fit=await bounds();
 await shot('03',{clip:{x:200,y:135,width:1166,height:400}});
 await page.setViewportSize({width:1024,height:768});await wait(300);await page.keyboard.press('h');await wait(200);
 result.tablet=await bounds();
 await shot('03-tablet');
 if(phase==='screenshots'){assert.ok(result.initial.margin>0);assert.ok(result.fit.margin>=30)}
},
'04': async({page,shot,result,phase,lang,wait,assert})=>{
 result.rows=[];
 for(const width of [1366,1280,1024,390]){
  await page.setViewportSize({width,height:768});await wait(180);
  const rows=await page.evaluate(()=>{
    const el=document.querySelector('#landingTitle span'), r=document.createRange();r.selectNodeContents(el);
    return {lines:r.getClientRects().length,overflow:el.parentElement.scrollWidth>el.parentElement.clientWidth+1,button:Math.round(document.querySelector('#landingNewBtn').getBoundingClientRect().bottom)};
  });result.rows.push({width,...rows});
  await shot(width===1366?'04':'04-'+width,{clip:{x:0,y:0,width:Math.min(610,width),height:380}});
 }
 if(phase==='screenshots' && lang==='ja'){assert.ok(result.rows.every(r=>!r.overflow));assert.equal(result.rows[0].lines,1)}
},
'05': async({page,start,loc,click,shot,result,phase,assert,wait})=>{
 await start();
 const t=performance.now();
 result.open=await loc('#btnAddNode').isVisible();
 await shot('05',{clip:{x:0,y:95,width:280,height:550}});
 if(!result.open)await click('#addNodePanel .panelHeader');
 await click('#btnAddNode');await loc('#graph').click({position:{x:790,y:170}});
 result.clicks=result.open?2:3;result.nodeCount=await page.evaluate(()=>App.graph._nodes.length);
 result.interactionMs=Math.round(performance.now()-t);
 assert.equal(result.nodeCount,4);
 if(phase==='screenshots')assert.equal(result.clicks,2);
},
'06': async({page,start,click,loc,result,shot,phase,wait,assert})=>{
 await start();await click('#shortcutPanel .panelHeader');
 const read=()=>page.evaluate(()=>[btnUndo.disabled,btnRedo.disabled]);
 result.empty=await read();await shot('06',{clip:{x:0,y:120,width:280,height:645}});
 await loc('#graph').focus();await page.keyboard.press('Control+z');await wait(170);
 result.undoToast=await page.evaluate(()=>document.body.innerText.split('\n').filter(x=>['Undo','元に戻す'].includes(x)).length);
 if(!await loc('#btnAddNode').isVisible())await click('#addNodePanel .panelHeader');
 await click('#btnAddNode');await loc('#graph').click({position:{x:800,y:175}});await wait(400);
 await click('#shortcutPanel .panelHeader');result.added=await read();
 await click('#btnUndo');await wait(180);result.undone=await read();result.count=await page.evaluate(()=>App.graph._nodes.length);
 await click('#btnRedo');await wait(180);result.redone=await read();
 assert.equal(result.count,3);assert.equal(await page.evaluate(()=>App.graph._nodes.length),4);
 if(phase==='screenshots'){assert.deepEqual(result.empty,[true,true]);assert.deepEqual(result.added,[false,true]);assert.deepEqual(result.undone,[true,false]);assert.deepEqual(result.redone,[false,true]);}
},
'07': async({page,start,loc,click,shot,result,phase,lang,assert,wait,fs,dir})=>{
 await start();result.initialFocus=await page.evaluate(()=>document.activeElement.id);let downloaded;
 page.on('download',d=>downloaded=d);
 const t=performance.now();
 await page.keyboard.press('Control+s');await wait(180);
 result.shortcut=!!downloaded;
 if(!downloaded){
  await click('#fileControls .panelHeader');await click('#btnSave');
  await wait(160);
 }
 result.actions=result.shortcut?1:2;
 result.elapsedToDownload=Math.round(performance.now()-t);
 assert.ok(downloaded);const buffer=await fs.promises.readFile(await downloaded.path());
 const model=JSON.parse(buffer);
 result.nodes=model.nodes.length;result.links=model.links.length;
 if(!await loc('#btnSave').isVisible())await click('#fileControls .panelHeader');
 await shot('07',{clip:{x:0,y:185,width:1030,height:583}});
 await page.evaluate(()=>App.graph._nodes[1].title='TEMP');
 await loc('#fileInput').setInputFiles({name:'roundtrip.json',mimeType:'application/json',buffer});await page.waitForFunction(()=>App.graph._nodes[1]?.title==='Machine');
 result.same=await page.evaluate(model=>{const saved=App.serializeGraphDataForSave();return ['nodes','links','__factSimEntityModel'].every(k=>JSON.stringify(saved[k])===JSON.stringify(model[k]))},model);
 if(phase==='screenshots'){
  assert.equal(result.actions,1);assert.ok(result.same);
  result.shortcutTargets=[];
  for(const id of ['visualizationTab3D','view3dCanvas','visualizationTabGraph','graph']){
   const el=loc('#'+id);
   if(id.startsWith('visualization'))await el.click();else await el.focus();
   if(id==='visualizationTab3D')await page.waitForFunction(()=>App.view3d.viewer?.active);
   const saved=page.waitForEvent('download');await page.keyboard.press('Control+s');await saved;
   result.shortcutTargets.push(id);
  }
  await click('#workspaceTabAI');
  const input=loc('#aiChatInput');await input.focus();
  assert.ok(await input.evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:'s',ctrlKey:true}))));
 }
},
'08': async({page,click,shot,result,phase,assert,wait})=>{
 await click('#landingSampleBtn');await wait(320);
 result.state=await page.evaluate(async()=>{
 const data=await fetch('/sample/sample_line2.json').then(r=>r.json());
 const embedded=window.EXAMPLES.sample_line2;
 return [data.__factSimView.ui?.timelineView,embedded.__factSimView.ui?.timelineView,App.graph._nodes.length,JSON.stringify(data)===JSON.stringify(embedded),Object.keys(embedded.__factSimView)];
 });
 await shot('08',{clip:{x:280,y:610,width:1086,height:158}});
 if(phase==='screenshots')assert.equal(result.state[3],true)
},
'starter': async({page,click,start,result,shot,phase,assert,wait})=>{
 await start();
 result.issues=await page.evaluate(()=>App.FlowModel.graphErrors(App.graph));
 await click('#btnStart');await wait(450);
 result.running=await page.evaluate(()=>isSimRunning());await shot('05-start');
 if(phase==='screenshots'){
  assert.ok(result.running);assert.deepEqual(result.issues,[]);
  await page.waitForFunction(()=>App.graph._nodes[2]._recv.length>0);
  await click('#btnStart');result.received=await page.evaluate(()=>App.graph._nodes[2]._recv.length);
  await click('#btnReset');await wait(200);
  result.reset=await page.evaluate(()=>[App.graph._nodes[2]._recv.length,App.graph._nodes[0].properties.source.entries.length,simNow()]);
  assert.deepEqual(result.reset,[0,1,0]);
 }
},
'vertical': async({page,start,loc,shot,result,phase,wait,assert})=>{
 await start();
 await page.evaluate(()=>{App.graph._nodes.forEach((n,i)=>{n.pos[0]=200;n.pos[1]=i*400})});
 result.views=[];
 for(const [width,height] of [[1280,720],[1024,768],[390,844],[844,390],[768,1024]]){
  await page.setViewportSize({width,height});await wait(360);
  const canvas=loc('[data-mobile-panel="canvas"]');
  if(await canvas.isVisible())await canvas.click();
  await wait(240);await loc('#graph').focus();await page.keyboard.press('h');await wait(260);
  const clearance=await page.evaluate(()=>{
    const c=App.canvas,box=App.graph._nodes.at(-1).getBounding();
    const end=(box[1]+c.ds.offset[1]+box[3])*c.ds.scale;
    const tops=['mobileNav','tabletActionBar','timelineDock'].map(id=>document.getElementById(id).getBoundingClientRect()).filter(r=>r.width && r.height && r.top>0).map(r=>r.top);
    return Math.round(Math.min(innerHeight,...tops)-end)
  });
  result.views.push({width,height,clearance});
  if(width===844)await shot('03-vertical');
 }
 if(phase==='screenshots')assert.ok(result.views.every(v=>v.clearance>0));
}
};
const runtime=new FactSimRuntime({repoRoot:process.cwd(),preferredPort:0}),dir='artifacts/auto-ux/';
const [id,lang='ja']=process.argv.slice(2),phase='screenshots';
if(!Object.hasOwn(cases,id) || !['en','ja'].includes(lang))throw new Error('Choose 01 to 08, starter or vertical, then ja or en');
fs.mkdirSync('tmp/auto-ux',{recursive:true});
let page,errors=[],warnings=[],blocked=[],result={},t=performance.now();
try {
 const base=await runtime.ensureReady();
 const browser=base.context().browser();
 const context=await browser.newContext({locale:lang==='ja'?'ja-JP':'en-US',viewport:{width:1366,height:768},colorScheme:'light'});
 await context.route('**/*',r=>{let u=new URL(r.request().url()); if(['127.0.0.1','localhost'].includes(u.hostname)||!/^https?:/.test(u.protocol))return r.continue();blocked.push(u.hostname);return r.abort()});
 page=await context.newPage();page.setDefaultTimeout(4700);
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text()); if(m.type()==='warning')warnings.push(m.text().slice(0,150))});
 const loc=s=>page.locator(s),click=s=>loc(s).click(),wait=ms=>page.waitForTimeout(ms),shot=async(name=id,opt={})=>{await wait(170);await page.screenshot({path:dir+phase+'/'+name+(lang==='ja'?'':'-en')+'.png',...opt});};
 const start=async()=>{await click('#landingNewBtn');await page.waitForFunction(()=>document.body.classList.contains('landing-hidden'));await wait(380)};
 t=performance.now();
 await page.goto(new URL('/',base.url()).href);
 await page.waitForFunction(()=>!document.querySelector('#landingNewBtn').disabled);
 result.readyMs=Math.round(performance.now()-t);
 await cases[id]({page,context,runtime,loc,click,shot,wait,start,result,phase,lang,dir,assert,fs});
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);result.ok=true;
} catch(e){result.error=e.stack;process.exitCode=1;await page?.screenshot({path:'tmp/auto-ux/'+id+'-failure.png'}).catch(()=>{})}
finally{
 Object.assign(result,{elapsedMs:Math.round(performance.now()-t),errors,warnings,blocked});
 fs.writeFileSync(dir+'test-results/'+id+'-'+phase+'-'+lang+'.json',JSON.stringify(result,null,2));
 console.log(JSON.stringify(result).slice(0,1150));
 await runtime.close()
}
