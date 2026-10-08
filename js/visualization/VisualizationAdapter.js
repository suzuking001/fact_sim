// The only visualization layer that reads LiteGraph / Flow runtime objects.
// Snapshots contain plain data; renderers never receive a graph, cell, or entity.
(function(root){
  'use strict';
  const App = root.App = root.App || {};
  class VisualizationAdapter {
    getStateColor(state){
      return root._getNodeStatePalette(state).accent;
    }
    getSelection(){
      return Object.values(App.canvas?.selected_nodes || {}).map(node => node.id);
    }
    selectNode(id, additive = false){
      const node = App.graph?.getNodeById(id);
      if(!node || !App.canvas) return false;
      App.canvas.selected_group = null;
      App.canvas.selectNodes([node], additive);
      App.canvas.setDirty(true, true);
      App.timelineChart?.selectNodeFromGraph?.(node, { ensureVisible:true, draw:true });
      App.nodePropsPanel?.selectNodeFromGraph?.(node, { ensureVisible:true, syncTimeline:false });
      App.selectionInspector?.setNode?.(node);
      return true;
    }
    getLogicalState(){
      const graph = App.graph;
      const timeMs = Number(root.simNow?.()) || 0;
      const nodes = (graph?._nodes || []).map(node => {
        const state = String(node._state ?? node._stateName ?? 'IDLE').toUpperCase();
        return { id:node.id, name:String(node.title || node.type || node.id),
          state, color:this.getStateColor(state) };
      });
      const connections = Object.values(graph?.links || {}).filter(Boolean).flatMap(link => {
        const from = graph.getNodeById(link.origin_id), to = graph.getNodeById(link.target_id);
        if(!from || !to) return [];
        return [{ id:link.id, from:from.id, to:to.id, kind:String(link.type || 'entity'),
          fromSlot:link.origin_slot, toSlot:link.target_slot,
          fromPortId:from.outputs?.[link.origin_slot]?.portId, toPortId:to.inputs?.[link.target_slot]?.portId }];
      });
      const links = new Map(connections.map(link => [String(link.id), link]));
      const works = (root.WorkLinkAnimator?.sample(graph, timeMs) || []).map(row => {
        const link = links.get(String(row.linkId));
        const node = graph.getNodeById(row.nodeId);
        const processing = !row.signal && ['process','recovery'].includes(row.kind) && row.waitingOutputSlot === undefined;
        const held = row.stationary || row.waitingOutputSlot !== undefined || !link;
        const slot = row.waitingOutputSlot ?? node?._flowRuntime?.offers?.find(offer => offer.entity.instanceId === row.entityId)?.slot ?? 0;
        return { id:String(row.entityId), name:String(row.entity?.id || row.entityId), nodeId:row.nodeId,
          from:held ? row.nodeId : link.from, to:held ? row.nodeId : link.to,
          connectionId:held ? null : row.linkId, slot, portId:node?.outputs?.[slot]?.portId,
          progress:held ? 1 : Math.max(0, Math.min(1, Number(row.progress) || 0)),
          operation:String(row.kind || 'held'), operationId:String(row.id || row.entityId), operationProgress:Math.max(0, Math.min(1, Number(row.progress) || 0)),
          processing:!!processing, signal:!!row.signal,
          stationary:!!held, waiting:!!row.waiting };
      });
      return { schemaVersion:1, time:timeMs / 1000, running:!!root.isSimRunning?.(),
        fastest:!!root.isFastestMode?.(), selectedNodeIds:this.getSelection(), nodes, connections, works };
    }
    getVisualizationState(){ return App.spatialBinding.bind(this.getLogicalState()); }
  }
  App.VisualizationAdapter = VisualizationAdapter;
  App.visualization = new VisualizationAdapter();
  App.getVisualizationState = () => App.visualization.getVisualizationState();
})(window);
