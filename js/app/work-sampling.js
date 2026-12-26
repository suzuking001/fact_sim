// Dimension-agnostic projection of active Flow operations into per-entity work rows.
// Shared by the 2D link animator and the visualization adapter; neither view owns the sampling.
// Entity positions here are a projection of active Flow operations, never a second clock.
(function(root){
  'use strict';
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
  function visualCell(runtime,visual){
    if(visual.signal){
      return runtime.signals?.find(cell=>cell.id===visual.cellId && cell.visualId===visual.id);
    }
    for(const cell of runtime.cells){
      if(cell.id===visual.cellId && cell.entity.instanceId===visual.entityId)return cell;
    }
  }
  function sample(graph,time=Number(root.simNow?.()) || 0,modelView=false){
    const byEntity=new Map();
    for(const node of graph?._nodes || []){
      const r=node._flowRuntime;
      // Completed visuals can outlive their cells. Signals can still be in flight on an empty machine.
      if(!r?.visuals?.length || (!r.cells?.length && !r.signals?.length))continue;
      for(const visual of r.visuals){
        const cell=visualCell(r,visual);
        if(!cell)continue;
        const active=cell.visualId===visual.id && cell.startedAt!==undefined ? cell : null;
        const history=visual.history || [],phases=visual.phaseNodes || [],finished=new Set(history.map(p=>p.nodeId));
        const completed=history.reduce((sum,p)=>sum+Math.max(0,p.until-p.startedAt),0),remaining=phases.filter(id=>!finished.has(id)).reduce((sum,id)=>sum+(node.properties.flow.nodes.find(n=>n.id===id)?.config.seconds || 0)*1000,0),elapsed=active ? Math.max(0,Math.min(active.until-active.startedAt,time-active.startedAt)) : 0,total=completed+remaining;
        const start=history[0]?.startedAt ?? active?.startedAt ?? time,until=active?.until ?? history.at(-1)?.until ?? time;
        const row={...visual,graph,nodeId:node.id,start,until,progress:total>0 ? Math.max(0,Math.min(1,(completed+elapsed)/total)) : 1,waiting:!active || time>=until};
        if(!visual.signal && row.waiting){
          const offer=r.offers?.find(candidate=>candidate.cellId===visual.cellId && candidate.entity.instanceId===visual.entityId);
          if(offer || cell.ready || ['fork','outPort','entityRouter'].includes(node.properties.flow.nodes.find(item=>item.id===cell.nodeId)?.kind)){
            // After a Join the last incoming visual can have an empty history.
            // The held output takes precedence over that wire's stale progress.
            const slot=offer?.slot ?? waitingOutputSlot(node,cell);
            if(slot>=0){
              row.progress=1;
              row.waitingOutputSlot=slot;
            }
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
  root.WorkSampling={sample};
})(window);
