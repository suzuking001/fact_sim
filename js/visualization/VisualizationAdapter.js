// The only visualization layer that reads LiteGraph / Flow runtime objects.
// Snapshots contain plain data; renderers never receive a graph, cell, or entity.
(function(root){
  'use strict';
  const App = root.App = root.App || {};
  function timerProgress(cell,time){
    const duration = cell.until - cell.startedAt;
    return duration > 0 ? Math.max(0,Math.min(1,(time - cell.startedAt) / duration)) : 1;
  }
  class VisualizationAdapter {
    getStateColor(state){
      return root._getNodeStatePalette(state).accent;
    }
    getSelection(){
      return Object.values(App.canvas?.selected_nodes || {}).map(node => node.id);
    }
    selectNode(id, additive = false, { ensureTimelineVisible = true } = {}){
      const node = App.graph?.getNodeById(id);
      if(!node || !App.canvas) return false;
      App.canvas.selected_group = null;
      App.canvas.selectNodes([node], additive);
      App.canvas.setDirty(true, true);
      App.timelineChart?.selectNodeFromGraph?.(node, { ensureVisible:ensureTimelineVisible, draw:true });
      App.nodePropsPanel?.selectNodeFromGraph?.(node, { ensureVisible:true, syncTimeline:false });
      App.selectionInspector?.setNode?.(node);
      return true;
    }
    getSimulationTimeMs(){ return Number(root.simNow?.()) || 0; }
    getLogicalState(){
      const graph = App.graph;
      const timeMs = this.getSimulationTimeMs();
      const workTypes = App.entityModelForGraph(graph);
      const instances = App.runtimeInstancesForGraph(graph);
      const recoveries = [], activeProcesses = new Map(), returning = new Set(), arrivals = new Map();
      const nodes = (graph?._nodes || []).map(node => {
        const state = String(node._state ?? node._stateName ?? 'IDLE').toUpperCase();
        // Most return timers run on a feedback signal without a visible entity.
        const runtime = node._flowRuntime;
        const cells = [...(runtime?.signals || []), ...(runtime?.cells || [])];
        for(const cell of cells){
          if(cell.entity) arrivals.set(cell.entity.instanceId,cell.incomingLink);
          const timed = cell.startedAt != null && cell.until > cell.startedAt;
          if(!timed && !cell.visualEntity) continue;
          const item = node.properties?.flow?.nodes?.find(item => item.id === cell.nodeId);
          if(timed && item?.kind === 'process' && cell.entity){
            activeProcesses.set(cell.entity.instanceId,cell);
          }
          // After returning, the same feedback token waits at Join for the next work.
          const ready = item?.kind === 'join' && state === 'IDLE' && cell.visualEntity != null &&
            node.properties.flow.nodes.some(step => step.kind === 'recovery' && step.config.seconds > 0);
          if(!ready && !(timed && item?.kind === 'recovery')) continue;
          if(cell.entity) returning.add(cell.entity.instanceId);
          const entity = cell.visualEntity || cell.entity;
          const entityId = entity?.instanceId;
          const process = runtime.visuals?.findLast(row => row.kind === 'process' && !row.signal &&
            (entityId == null || row.entityId === entityId));
          recoveries.push({ nodeId:node.id, id:node.id + ':' + cell.id, ready,
            connectionId:cell.incomingLink ?? process?.linkId, outgoingConnectionId:cell.visualLink,
            workId:entityId == null ? null : String(entityId), animation3d:workTypes?.get(entity?.typeId)?.appearance.animation3d,
            progress:ready ? 1 : timerProgress(cell,timeMs) });
        }
        return { id:node.id, name:String(node.title || node.type || node.id),
          state, color:this.getStateColor(state) };
      });
      const connections = Object.values(graph?.links || {}).filter(Boolean).flatMap(link => {
        const from = graph.getNodeById(link.origin_id), to = graph.getNodeById(link.target_id);
        if(!from || !to) return [];
        const output = from.outputs?.[link.origin_slot], input = to.inputs?.[link.target_slot];
        // Older saved routes can retain a string tag after both ports became entity ports.
        const entityRoute = output?.type === 'entity' && input?.type === 'entity';
        return [{ id:link.id, from:from.id, to:to.id, kind:entityRoute ? 'entity' : String(link.type || 'entity'),
          fromSlot:link.origin_slot, toSlot:link.target_slot,
          fromPortId:output?.portId, toPortId:input?.portId }];
      });
      const links = new Map(connections.map(link => [String(link.id), link]));
      // Work rows come from the shared sampler, not from the 2D canvas animator.
      const works = (root.WorkSampling?.sample(graph, timeMs) || []).map(row => {
        const link = links.get(String(row.linkId));
        const node = graph.getNodeById(row.nodeId);
        // Initial inventory and internally created work may have no link visual.
        const local = row.stationary && activeProcesses.get(row.entityId);
        const recovering = row.kind === 'recovery' || returning.has(row.entityId);
        const offer = node?._flowRuntime?.offers?.find(offer => offer.entity.instanceId === row.entityId);
        const waitingOutput = row.waitingOutputSlot !== undefined || !!offer;
        const processing = !row.signal && !recovering && (row.kind === 'process' || local) && !waitingOutput;
        const held = row.stationary || waitingOutput || !link || recovering;
        // Aim at the routed output during the stroke. A held offer is authoritative.
        const cell = processing && node?.outputs?.length > 1 && activeProcesses.get(row.entityId);
        const plannedSlot = cell ? App.FlowRuntime.previewOutputSlot(node,cell) : undefined;
        const slot = row.waitingOutputSlot ?? offer?.slot ?? plannedSlot ?? 0;
        const entityType = workTypes?.get(row.entity?.typeId);
        const type = entityType?.name || row.entity?.type || row.entity?.typeId;
        const animation3d = entityType?.appearance.animation3d;
        const children = animation3d === 'worker' ? instances.childrenOf(row.entity) : undefined;
        const contents = children?.map(child => String(child.instanceId));
        const contentColors = children?.length ? Object.fromEntries(children.flatMap(child => {
          const color = workTypes.get(child.typeId)?.appearance.color3d;
          return color ? [[child.instanceId,color]] : [];
        })) : undefined;
        return { id:String(row.entityId), name:String(row.entity?.id || row.entityId), type,
          animation3d, modelColor:entityType?.appearance.color3d, contents, contentColors, nodeId:row.nodeId,
          from:held ? row.nodeId : link.from, to:held ? row.nodeId : link.to,
          connectionId:held ? null : row.linkId, incomingLink:arrivals.get(row.entityId) ?? row.linkId,
          slot, portId:node?.outputs?.[slot]?.portId,
          progress:held ? 1 : Math.max(0, Math.min(1, Number(row.progress) || 0)),
          operation:local ? 'process' : String(row.kind || 'held'),
          operationId:local ? row.nodeId + ':' + local.id + ':' + local.startedAt : String(row.id || row.entityId),
          operationProgress:local ? timerProgress(local,timeMs) : Math.max(0, Math.min(1, Number(row.progress) || 0)),
          processing:!!processing, signal:!!row.signal,
          stationary:!!held, waiting:!!row.waiting, waitingOutput };
      });
      return { schemaVersion:1, time:timeMs / 1000, running:!!root.isSimRunning?.(),
        fastest:!!root.isFastestMode?.(), selectedNodeIds:this.getSelection(), nodes, connections, works, recoveries };
    }
    getVisualizationState(){ return App.spatialBinding.bind(this.getLogicalState()); }
  }
  App.VisualizationAdapter = VisualizationAdapter;
  App.visualization = new VisualizationAdapter();
  App.getVisualizationState = () => App.visualization.getVisualizationState();
})(window);
