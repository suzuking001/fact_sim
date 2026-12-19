import { FactSimRuntime } from '../../../mcp/dist/fact-sim-runtime.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const dir='artifacts/auto-ux/',r=new FactSimRuntime({repoRoot:process.cwd(),preferredPort:0});
const out={errors:[],blocked:[],warnings:[]};
try{
 const p=await r.ensureReady(),context=p.context();p.setDefaultTimeout(6500);
 await context.route('**/*',req=>{const u=new URL(req.request().url());if(!/^https?:/.test(u.protocol)||['localhost','127.0.0.1'].includes(u.hostname))return req.continue();out.blocked.push(u.hostname);return req.abort()});
 const onPage=pg=>pg.on('pageerror',e=>out.errors.push(e.message));
 onPage(p);context.on('page',onPage);
 p.on('console',m=>{if(m.type()==='warning')out.warnings.push(m.text());if(m.type()==='error')out.errors.push(m.text())});
 const click=s=>p.locator(s).click(),delay=ms=>p.waitForTimeout(ms),shot=async(name)=>{await delay(240);await p.screenshot({path:dir+'screenshots/'+name+'.png'})};
 await p.setViewportSize({width:1366,height:820});
 await p.goto(new URL('/',p.url()).href);
 await p.selectOption('#landingLanguageSelect','ja');
 await click('#landingNewBtn');await delay(420);
 const begun=performance.now();
 await click('#nodeKindPickerTrigger');
 await click('#nodeKindOption-buffer');
 await click('#btnAddNode');await p.locator('#graph').click({position:{x:640,y:480}});
 const [source,machine,sink,buffer]=await p.evaluate(()=>App.graph._nodes.map(n=>n.id));
 out.buffer=await p.evaluate(()=>App.graph._nodes.at(-1).title);
 assert.equal(out.buffer,'Buffer');
 const agv=(await r.addNode('factory/basic','AGV',960,180)).nodeId;
 await r.disconnectNodes({fromNodeId:machine,toNodeId:sink});
 await p.evaluate(()=>{for(const [i,n] of [0,1,3,4,2].entries()){App.graph._nodes[n].pos=[60+295*i,200]}fitToScreen({silent:true})});
 await delay(200);
 const drag=await p.evaluate(([a,b])=>[a,b].map((id,i)=>{
  const ds=App.canvas.ds,pt=App.graph.getNodeById(id).getConnectionPos(!!i,0);
  return [(pt[0]+ds.offset[0])*ds.scale,(pt[1]+ds.offset[1])*ds.scale];
 }),[machine,buffer]);
 await p.mouse.move(...drag[0]);await p.mouse.down();await p.mouse.move(...drag[1],{steps:10});await p.mouse.up();
 out.mouseConnected=await p.evaluate(([a,b])=>Object.values(App.graph.links).some(l=>l.origin_id===a && l.target_id===b),[machine,buffer]);assert.ok(out.mouseConnected);
 await r.connectNodes(buffer,agv);await r.connectNodes(agv,sink);
 const setTime=async(id,process,recovery)=>{
  const {flow}=await r.getNodeFlow(id);
  for(const n of flow.nodes){if(n.kind==='process')n.config.seconds=process;if(n.kind==='recovery')n.config.seconds=recovery;}
  const changed=await r.setNodeFlow(id,flow);assert.deepEqual(changed.errors,[]);
 };
 await setTime(agv,2,1);
 const open=context.waitForEvent('page');await p.evaluate(id=>App.selectionInspector.openNodeDetails(App.graph.getNodeById(id),false),machine);
 const popup=await open;popup.setDefaultTimeout(5000);
 const field=popup.locator('.flowTime input').first();await field.fill('8');await field.press('Enter');
 await popup.screenshot({path:dir+'screenshots/cycle-time.png'});
 await popup.close();
 out.processSeconds=(await r.getNodeFlow(machine)).flow.nodes.find(n=>n.kind==='process').config.seconds;
 assert.equal(out.processSeconds,8);
 out.buildMs=Math.round(performance.now()-begun);
 await click('#visualizationTab3D');await p.waitForFunction(()=>App.view3d.viewer?.active);
 await p.selectOption('#view3dEquipment','node:'+agv);
 await p.selectOption('#view3dAnimation','agv');
 await click('#view3dMove');await click('#factory3dEditor summary');
 await p.locator('[data-coordinate="z"]').fill('4');await p.locator('[data-coordinate="z"]').press('Tab');
 await click('#view3dMove');
 await click('#view3dLabels');
 const saved=await p.evaluate(()=>App.serializeGraphDataForSave());
 out.nodeCount=saved.nodes.length;out.linkCount=saved.links.length;assert.equal(out.linkCount,4);
 const simulate=async()=>{
   const metrics=await p.evaluate(()=>{
    startSimulation();
    for(let i=0;i<1200;i++){App.engine.update(100);if(i%10===9)App.timelineChart.capture()}
    stopSimulation();App.timelineChart.capture();App.timelineChart.draw();
    return {time:simNow(),mode:App.getSimMode(),count:App.graph._nodes.find(n=>n.properties.role==='sink')._recv.length};
   });
   assert.equal(metrics.time,120000);
   const stats=await r.getBottleneckReport(4);return {...metrics,ranking:stats.rows.map(x=>[x.nodeId,x.title,x.processSec,x.processRatio,x.bottleneckScore])};
 };
 const load=async data=>p.evaluate(s=>App.applyGraphData(s,{source:'file'}),data);
 await click('#visualizationTabGraph');
 await load(saved);
 out.before=await simulate();await shot('bottleneck-before');
 await load(saved);await setTime(machine,3,3);
 out.after=await simulate();await shot('bottleneck-after');assert.ok(out.after.count>out.before.count);
 await load(saved);await click('#visualizationTab3D');await p.waitForFunction(()=>App.view3d.viewer?.active);
 await p.evaluate(()=>{startSimulation();for(let i=0;i<90;i++)App.engine.update(100);stopSimulation();App.view3d.syncActivity(true)});
 out.agv=await p.evaluate(id=>({vehicles:App.view3d.viewer.animations.vehicles.size,time:simNow(),position:App.factoryLayout3D.objectForNode(id).position}),agv);
 await shot('agv');assert.ok(out.agv.vehicles>0);assert.equal(out.agv.position.z,4);
 await click('#visualizationTabGraph');
 await load(saved);
 const f=await p.evaluate(id=>{
   const m=App.FlowModel,f=m.empty(),n=App.graph.getNodeById(id);
   const entry=m.add(f,'inPort',{portId:n.inputs[0].portId}),fork=m.add(f,'fork');
   const branches=[1,2].map(seconds=>m.add(f,'process',{seconds}));
   const join=m.add(f,'join'),exit=m.add(f,'outPort',{portId:n.outputs[0].portId});
   m.connect(f,entry,fork);branches.forEach((item,i)=>{m.connect(f,fork,item,i,0);m.connect(f,item,join,0,i)});m.connect(f,join,exit);m.layout(f);return f;
 },buffer);
 const change=await r.setNodeFlow(buffer,f);assert.deepEqual(change.errors,[]);
 out.forkJoin=await simulate();out.forkJoin.merged=await p.evaluate(id=>App.graph.getNodeById(id)._flowRuntime.merged,buffer);
 assert.ok(out.forkJoin.count>0 && out.forkJoin.merged>0);
 await r.loadExample('sample_line2');await r.stopSimulation();
 const large=await p.evaluate(async()=>{
  const timings=[];for(let i=0;i<10;i++){const t=performance.now();fitToScreen({silent:true});App.canvas.draw(true,true);await new Promise(resolve=>requestAnimationFrame(resolve));timings.push(performance.now()-t)}
  timings.sort((a,b)=>a-b);return {nodes:App.graph._nodes.length,links:Object.keys(App.graph.links).length,medianMs:timings[5],maxMs:timings.at(-1)};
 });
 out.large=large;await shot('large');assert.equal(large.nodes,145);
 await p.emulateMedia({colorScheme:'dark'});
 out.dark=await p.evaluate(()=>({sidebar:getComputedStyle(document.getElementById('sidebar')).backgroundColor,text:getComputedStyle(document.getElementById('sidebar')).color}));
 await shot('dark-preference');
 assert.deepEqual(out.errors,[]);assert.deepEqual(out.blocked,[]);
 out.pass=true;
}catch(e){out.failure=e.stack;process.exitCode=1}
finally{fs.writeFileSync(dir+'test-results/scenario.json',JSON.stringify(out,null,2));delete out.warnings;console.log(JSON.stringify(out).slice(0,1420));await r.close()}
