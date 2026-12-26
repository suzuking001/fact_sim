const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {root,graph,node,source,at,App}=require('../../../mcp/scripts/flow-v2-test-harness.cjs');
vm.runInThisContext(fs.readFileSync(path.join(root,'js/app/flow-status.js'),'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(root,'js/app/work-sampling.js'),'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(root,'js/link-anim.js'),'utf8'));
const model=App.FlowModel,results=[];
function test(name,fn){try{fn();results.push({name,ok:true});}catch(e){results.push({name,ok:false,error:e.stack});}}
function equipment(g){
 const m=node(g);m.addInput('inPort2','entity');App.ensureBasicNodePortIds(m);
 const f=model.empty(),add=(k,c)=>model.add(f,k,c),link=model.connect;
 const i1=add('inPort',{portId:m.inputs[0].portId}),i2=add('inPort',{portId:m.inputs[1].portId}),j1=add('join'),p1=add('process',{seconds:2}),j2=add('join'),p2=add('process',{seconds:0}),fork=add('fork'),out=add('outPort',{portId:m.outputs[0].portId}),recovery=add('recovery',{seconds:3});
 link(f,i1,j1);link(f,j1,p1);link(f,p1,j2);link(f,i2,j2,0,1);link(f,j2,p2);link(f,p2,fork);link(f,fork,out);link(f,fork,recovery,1);link(f,recovery,j1,0,1);m.properties.flow=f;
 return {g,m,f,i1,i2,j1,j2,p1,p2,fork,out,recovery};
}
function setup({count=1,secondType='a',delay=0}={}){
 const e=equipment(graph());e.s1=source(e.g,'a',count);e.s2=source(e.g,secondType,count);e.sink=node(e.g,'sink');
 e.s1.connect(0,e.m,0);e.s2.connect(0,e.m,1);e.m.connect(0,e.sink,0);App.FlowRuntime.runtime(e.s2).nextAt=delay;return e;
}
function fanoutSetup(){
 const e=equipment(graph()),s=source(e.g,'a',3),split=node(e.g);split.addOutput('outPort2','entity');App.ensureBasicNodePortIds(split);
 const f=model.empty(),input=model.add(f,'inPort',{portId:split.inputs[0].portId}),fork=model.add(f,'fork');model.connect(f,input,fork);
 for(let i=0;i<2;i++){const out=model.add(f,'outPort',{portId:split.outputs[i].portId});model.connect(f,fork,out,i);split.connect(i,e.m,i);}
 split.properties.flow=f;s.connect(0,split,0);e.sink=node(e.g,'sink');e.m.connect(0,e.sink,0);return {...e,s,split};
}

for(const mode of ['manual','dt','event','event-fast']){
 const e=fanoutSetup(),engine=mode==='manual'?null:App.createSimEngine(mode,e.g);
 if(engine)engine.reset();
 const events=[],native=e.m.canAcceptEntityInput;
 e.m.canAcceptEntityInput=function(slot,entity){
   const result=native.call(this,slot,entity);
   if(events.length<2)events.push({slot,result,cells:this._flowRuntime.cells.map(c=>[c.nodeId,c.input])});
   return result;
 };
 for(let i=0;i<130;i++)if(engine)engine.update(100);else at(e.g,i*100);
 console.log(mode,JSON.stringify({events,firstEntry:e.i1.id,secondJoin:e.j2.id,splitReason:e.split._flowRuntime.reason,copies:e.split._flowRuntime.duplicated||0,merged:e.m._flowRuntime.merged||0,received:e.sink._recv.length}));
}
