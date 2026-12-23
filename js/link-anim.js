// Entity positions are a projection of active Flow operations, never a second clock.
(function(root){
  'use strict';
  const colors={blue:'#0a84ff',orange:'#d97706',green:'#16833c',purple:'#8e35bd',red:'#d92d20',cyan:'#087ea4',yellow:'#a16207',gray:'#63666a'};
  const handoffMs=160;
  let canvasMotion=new WeakMap();
  function waitingOutputSlot(node,cell){
    const flow=node.properties?.flow,items=new Map((flow?.nodes || []).map(item=>[item.id,item]));
    const signals=root.App.FlowModel.signalLinks(flow),seen=new Set();let item=items.get(cell.nodeId);
    while(item && !seen.has(item.id)){
      seen.add(item.id);
      if(item.kind==='outPort')return node.outputs.findIndex(port=>port.portId===item.config.portId);
      if(item.id!==cell.nodeId && !['fork','entityRouter'].includes(item.kind))return -1;
      let port=0;
      if(item.kind==='entityRouter'){
        port=item.config.dispatch==='round-robin' ? (node._flowRuntime.routerCursors?.[item.id] || 0)%item.outputs.length : item.outputs.findIndex(output=>output.typeId===cell.entity.typeId);
        if(port<0)port=item.outputs.findIndex(output=>output.typeId==='anyType');
      }
      const links=flow.links.filter(link=>link.from===item.id && !signals.has(link));
      const link=item.kind==='fork' ? links[0] : links.find(link=>link.output===item.outputs[port]?.id);
      item=items.get(link?.to);
    }
    return -1;
  }
  function waitingJoinInput(node,cell){
    const link=node.graph.links[cell?.incomingLink];
    if(link?.target_id!==node.id)return undefined;
    const join=node.properties.flow.nodes.find(item=>item.id===cell.nodeId && item.kind==='join');
    return join && root.App.FlowRuntime.joinWorkInputs(node,join).length>1 ? link.target_slot : undefined;
  }
  function previousJoinInput(graph,row,previous){
    if(row.kind!=='process' || row.progress===1 || previous?.kind!=='process' || previous.progress!==1 ||
      previous.nodeId!==row.nodeId || previous.cellId!==row.cellId || previous.linkId===row.linkId)return undefined;
    const first=graph.links[previous.linkId],next=graph.links[row.linkId];
    if(first?.target_id===row.nodeId && next?.target_id===row.nodeId && first.target_slot!==next.target_slot)return first.target_slot;
  }
  function sample(graph,time=Number(root.simNow?.()) || 0,modelView=false){
    const byEntity=new Map();
    for(const node of graph?._nodes || [])for(const visual of node._flowRuntime?.visuals || []){
      const r=node._flowRuntime,cell=visual.signal ? r.signals?.find(c=>c.id===visual.cellId && c.visualId===visual.id) : r.cells.find(c=>c.id===visual.cellId && c.entity.instanceId===visual.entityId),active=cell?.visualId===visual.id && cell.startedAt!==undefined ? cell : null;
      if(!cell)continue;
      const history=visual.history || [],phases=visual.phaseNodes || [],finished=new Set(history.map(p=>p.nodeId));
      const completed=history.reduce((sum,p)=>sum+Math.max(0,p.until-p.startedAt),0),remaining=phases.filter(id=>!finished.has(id)).reduce((sum,id)=>sum+(node.properties.flow.nodes.find(n=>n.id===id)?.config.seconds || 0)*1000,0),elapsed=active ? Math.max(0,Math.min(active.until-active.startedAt,time-active.startedAt)) : 0,total=completed+remaining;
      const start=history[0]?.startedAt ?? active?.startedAt ?? time,until=active?.until ?? history.at(-1)?.until ?? time;
      const row={...visual,graph,nodeId:node.id,start,until,progress:total>0 ? Math.max(0,Math.min(1,(completed+elapsed)/total)) : 1,waiting:!active || time>=until};
      if(!visual.signal && row.progress===1){
        const held=r.cells.find(candidate=>candidate.id===visual.cellId && candidate.entity.instanceId===visual.entityId);
        const offer=r.offers?.find(candidate=>candidate.cellId===visual.cellId && candidate.entity.instanceId===visual.entityId);
        if(offer || held && (held.ready || ['fork','outPort','entityRouter'].includes(node.properties.flow.nodes.find(item=>item.id===held.nodeId)?.kind))){
          const slot=offer?.slot ?? waitingOutputSlot(node,held);if(slot>=0)row.waitingOutputSlot=slot;
        }
      }
      const previous=byEntity.get(visual.entityId);
      if(!previous || start>=previous.start){
        if(modelView && !visual.signal){
          if(cell.startedAt===undefined)row.waitingInputSlot=waitingJoinInput(node,cell);
          // Keep the first copy visible while the other copy is shown on its incoming wire.
          if(row.waitingInputSlot===undefined)row.mergingInputSlot=previousJoinInput(graph,row,previous);
        }
        byEntity.set(visual.entityId,row);
      }
    }
    const store=root.App.runtimeInstancesForGraph(graph);
    for(const entity of store.instances.values()){
      if(entity.parentId!==null || entity.locationNodeId==null || byEntity.has(entity.instanceId))continue;
      const node=graph.getNodeById(entity.locationNodeId);if(!node)continue;
      const row={graph,nodeId:node.id,entity,entityId:entity.instanceId,progress:1,waiting:true,stationary:true};
      if(modelView)row.waitingInputSlot=waitingJoinInput(node,node._flowRuntime?.cells.find(cell=>cell.entity===entity));
      byEntity.set(entity.instanceId,row);
    }
    return [...byEntity.values()];
  }
  function shape(ctx,x,y,r,kind){ctx.beginPath();if(kind==='square' || kind==='rounded-square'){ctx.roundRect(x-r,y-r,r*2,r*2,kind==='rounded-square' ? r*.35 : 0);return;}const count={triangle:3,diamond:4,hexagon:6}[kind];if(!count){ctx.arc(x,y,r,0,Math.PI*2);return;}for(let i=0;i<count;i++){const a=-Math.PI/2+i*Math.PI*2/count;i ? ctx.lineTo(x+r*Math.cos(a),y+r*Math.sin(a)) : ctx.moveTo(x+r*Math.cos(a),y+r*Math.sin(a));}ctx.closePath();}
  function position(canvas,row){const graph=canvas.graph;
    if(row.waitingInputSlot!==undefined)return graph.getNodeById(row.nodeId)?.getConnectionPos(true,row.waitingInputSlot) || null;
    if(row.stationary){const node=graph.getNodeById(row.nodeId);if(!node)return null;const offer=node._flowRuntime?.offers.find(o=>o.entity.instanceId===row.entityId);return node.outputs?.length ? node.getConnectionPos(false,offer?.slot || 0) : [node.pos[0]+node.size[0]/2,node.pos[1]];}
    if(row.waitingOutputSlot!==undefined){const node=graph.getNodeById(row.nodeId);return node?.getConnectionPos(false,row.waitingOutputSlot) || null;}
    return linkPosition(canvas,row.linkId,row.progress);
  }
  function linkPosition(canvas,linkId,progress){
    const graph=canvas.graph,link=graph.links[linkId];if(!link)return null;const from=graph.getNodeById(link.origin_id),to=graph.getNodeById(link.target_id);if(!from || !to)return null;const a=from.getConnectionPos(false,link.origin_slot),b=to.getConnectionPos(true,link.target_slot),outDir=from.outputs[link.origin_slot]?.dir || (from.properties.flipIO ? LiteGraph.LEFT : LiteGraph.RIGHT),inDir=to.inputs[link.target_slot]?.dir || (to.properties.flipIO ? LiteGraph.RIGHT : LiteGraph.LEFT);
    return canvas.computeConnectionPoint ? canvas.computeConnectionPoint(a,b,progress,outDir,inDir) : [a[0]+(b[0]-a[0])*progress,a[1]+(b[1]-a[1])*progress];
  }
  function interpolate(a,b,t){
    return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  }
  function displayPoint(canvas,row,point,port,previous,now){
    const linkId=row.stationary || row.waitingInputSlot!==undefined || row.waitingOutputSlot!==undefined ? null : row.linkId;
    const changed=previous && (previous.linkId!==linkId || previous.nodeId!==row.nodeId ||
      previous.waitingInputSlot!==row.waitingInputSlot || previous.waitingOutputSlot!==row.waitingOutputSlot ||
      row.progress<previous.progress);
    let handoff=previous?.handoff;
    let mergingInputSlot=row.mergingInputSlot;
    if(mergingInputSlot===undefined && previous?.nodeId===row.nodeId && previous.linkId===linkId &&
      row.progress>=previous.progress && row.progress<1)mergingInputSlot=previous.mergingInputSlot;
    if(changed){
      const nextLink=canvas.graph.links[linkId];
      const switchesInput=previous.nodeId===row.nodeId && previous.linkId!==linkId &&
        nextLink?.target_id===row.nodeId && nextLink.origin_id!==row.nodeId;
      if(switchesInput){
        // A Join keeps one entity ID, but its next visual can follow a different arriving copy.
        handoff=null;
        if(row.progress<1 && previous.waitingInputSlot!==nextLink.target_slot)mergingInputSlot ??= previous.waitingInputSlot;
      }else{
        const entrance=nextLink?.origin_id===previous.nodeId ? linkPosition(canvas,linkId,0) : null;
        const startsAtEntrance=entrance && Math.hypot(entrance[0]-previous.point[0],entrance[1]-previous.point[1])<0.01;
        handoff={from:previous.point,entrance,startsAtEntrance,port:previous.port || handoff?.port,at:now};
      }
    }
    if(handoff){
      const t=Math.min(1,(now-handoff.at)/handoffMs);
      if(t>=1)handoff=null;
      else if(!handoff.entrance)point=interpolate(handoff.from,point,t);
      else if(handoff.startsAtEntrance)point=linkPosition(canvas,linkId,row.progress*t) || point;
      else if(t<2/3)point=interpolate(handoff.from,handoff.entrance,t*1.5);
      else point=linkPosition(canvas,linkId,row.progress*(t*3-2)) || point;
    }
    const display=previous || {};
    display.point=point;
    display.port=port;
    display.handoff=handoff;
    display.nodeId=row.nodeId;
    display.linkId=linkId;
    display.progress=row.progress;
    display.waitingInputSlot=row.waitingInputSlot;
    display.waitingOutputSlot=row.waitingOutputSlot;
    display.mergingInputSlot=mergingInputSlot;
    return display;
  }
  function nearPort(point,port,radius){
    return port && Math.hypot(point[0]-port[0],point[1]-port[1])<=radius;
  }
  function drawMarker(ctx,row,point,portNode,{radius,scale,registry,store},inputStatus){
    const [x,y]=point,type=registry.get(row.entity.typeId),appearance=type?.appearance || {},color=colors[appearance.colorTheme] || '#63666a';
    shape(ctx,x,y,radius,appearance.shape);ctx.fillStyle='#ffffff';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle=color;ctx.stroke();
    if(scale < .72)return;
    const children=store.childrenOf(row.entity);
    for(let i=0;i<Math.min(children.length,4);i++){
      const childType=registry.get(children[i].typeId),cx=x+(i%2-.5)*9,cy=y+(Math.floor(i/2)-.5)*9;
      shape(ctx,cx,cy,3,childType?.appearance?.shape);ctx.fillStyle=colors[childType?.appearance?.colorTheme] || color;ctx.fill();
    }
    if(children.length>4){ctx.fillStyle=color;ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.fillText('+'+(children.length-4),x,y+5);}
    if(!inputStatus && !row.waiting && (row.progress < .12 || row.progress > .88))return;
    ctx.font='600 11px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    const name=String(row.entity.id || type?.name || 'Entity');
    const label=inputStatus ? name+' · '+(root.App.i18n?.t(inputStatus) || inputStatus) : name;
    const width=Math.min(180,ctx.measureText(label).width)+(inputStatus ? 12 : 18),height=inputStatus ? 15 : 19;
    const top=inputStatus ? y-height/2 : y+radius+5;
    // A left-side port sits next to the equipment's state text.
    const left=portNode && x<portNode.pos[0]+portNode.size[0]/2;
    let labelCenter=x;
    if(inputStatus)labelCenter+=(left ? -1 : 1)*(width/2+radius+4);
    else if(left)labelCenter=Math.min(x,portNode.pos[0]+6-width/2);
    ctx.beginPath();ctx.roundRect(labelCenter-width/2,top,width,height,9);ctx.fillStyle='rgba(15,23,42,.88)';ctx.fill();ctx.fillStyle='#f8fafc';ctx.fillText(label,labelCenter,top+height/2,180);
  }
  function draw(canvas,ctx,foreground){
    const time=Number(root.simNow?.()) || 0,now=performance.now();
    const rows=sample(canvas.graph,time,true),registry=root.App.entityModelForGraph(canvas.graph),store=root.App.runtimeInstancesForGraph(canvas.graph);animator.animations=rows;
    const last=canvasMotion.get(canvas);
    const running=root.isSimRunning?.();
    const previous=running && last?.graph===canvas.graph && time>=last.time && now-last.now<=250 ? last.works : null;
    const works=running && rows.length ? new Map() : null;
    let moving=false;
    let mergeMarkers;
    const scale=canvas.ds?.scale || 1;
    const radius=Math.min(root.NODES_CONFIG?.animations?.radius || 22.5,14);
    const style={radius,scale,registry,store};
    if(foreground){
      foreground.items.length=0;
      foreground.style=style;
    }
    ctx.save();for(const row of rows){
      let point=position(canvas,row);if(!point)continue;
      const atInput=row.waitingInputSlot!==undefined;
      const parked=atInput || row.stationary || row.waitingOutputSlot!==undefined;
      const arrived=!parked && row.waiting && row.progress===1 ? canvas.graph.links[row.linkId] : null;
      const node=parked || arrived ? canvas.graph.getNodeById(arrived?.target_id ?? row.nodeId) : null;
      const port=atInput || arrived || node?.outputs?.length ? point : null;
      if(node && !port)point=[point[0],point[1]+node.size[1]+radius+5];
      let departingPort=null;
      let mergingInputSlot=row.mergingInputSlot;
      if(works){
        const display=displayPoint(canvas,row,point,port,previous?.get(row.entityId),now);
        works.set(row.entityId,display);
        moving ||= !!display.handoff;
        point=display.point;
        departingPort=display.handoff?.port;
        mergingInputSlot=display.mergingInputSlot;
      }
      const atPort=nearPort(point,port,radius);
      const portNode=atPort ? node : null;
      const inputStatus=atPort && atInput ? 'Waiting to merge' : undefined;
      if(foreground && (row.waiting || atPort || nearPort(point,departingPort,radius))){
        foreground.items.push({row,point,portNode,inputStatus});
      }else drawMarker(ctx,row,point,portNode,style,inputStatus);
      if(mergingInputSlot!==undefined){
        const portNode=canvas.graph.getNodeById(row.nodeId);
        const input=portNode.getConnectionPos(true,mergingInputSlot);
        (mergeMarkers ||= []).push({row,point:input,portNode,inputStatus:'Merging'});
      }
    }
    if(mergeMarkers){
      if(foreground)foreground.items.push(...mergeMarkers);
      else for(const {row,point,portNode,inputStatus} of mergeMarkers)drawMarker(ctx,row,point,portNode,style,inputStatus);
    }
    ctx.restore();
    if(works)canvasMotion.set(canvas,{graph:canvas.graph,works,time,now});
    else canvasMotion.delete(canvas);
    return moving;
  }
  const animator={animations:[],sample,position,draw,clear(){this.animations=[];canvasMotion=new WeakMap();}};root.WorkLinkAnimator=animator;
  root.installWorkLinkAnimationLayer=canvas=>{
    if(canvas.__flowAnimationInstalled)return;
    canvas.__flowAnimationInstalled=true;
    const drawConnections=canvas.drawConnections,drawBackCanvas=canvas.drawBackCanvas,drawForeground=canvas.onDrawForeground;
    const foreground={items:[],style:null};
    let moving=false;
    canvas.drawBackCanvas=function(){
      moving=false;
      foreground.items.length=0;
      drawBackCanvas.call(this);
      // Continue within LiteGraph's existing render loop when the model clock stays on the same tick.
      if(moving)this.dirty_bgcanvas=true;
    };
    // Work follows wires behind equipment and is visible in front at a waiting port.
    canvas.drawConnections=function(ctx){
      drawConnections.call(this,ctx);
      moving=draw(this,ctx,foreground);
    };
    canvas.onDrawForeground=function(ctx,area){
      drawForeground?.call(this,ctx,area);
      if(!foreground.items.length)return;
      ctx.save();
      for(const {row,point,portNode,inputStatus} of foreground.items)drawMarker(ctx,row,point,portNode,foreground.style,inputStatus);
      ctx.restore();
    };
  };
})(window);
