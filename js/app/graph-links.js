// Graph link consistency repair helper

var App = window.App || (window.App = {});

App.repairGraphLinks = function(graphLike){
  const graph = graphLike || App.graph;
  if(!graph){
    return {
      nodeCount: 0,
      linkCount: 0,
      repairedInputCount: 0,
      repairedOutputCount: 0,
      droppedDanglingLinks: 0,
      droppedInvalidSlotLinks: 0,
      droppedDuplicateInputLinks: 0
    };
  }

  // Flow boundary nodes are authoritative. Reconcile equipment ports before
  // rebuilding link slot metadata so loaded/legacy graphs cannot retain stale
  // IN/OUT connectors that no longer exist in their Flow definition.
  if(typeof App.syncBasicNodePortsForGraph === 'function'){
    App.syncBasicNodePortsForGraph(graph);
  }

  const nodes = Array.isArray(graph._nodes) ? graph._nodes : [];
  const sourceLinks = (graph.links && typeof graph.links === 'object') ? graph.links : {};

  const nodeById = new Map();
  for(const node of nodes){
    if(node && (typeof node.id === 'string' || typeof node.id === 'number')){
      nodeById.set(String(node.id), node);
    }
  }

  for(const node of nodes){
    if(Array.isArray(node.inputs)){
      for(const input of node.inputs){
        if(input && typeof input === 'object') input.link = null;
      }
    }
    if(Array.isArray(node.outputs)){
      for(const output of node.outputs){
        if(output && typeof output === 'object') output.links = null;
      }
    }
  }

  let repairedInputCount = 0;
  let repairedOutputCount = 0;
  let droppedDanglingLinks = 0;
  let droppedInvalidSlotLinks = 0;
  let droppedDuplicateInputLinks = 0;

  const repairedLinks = {};
  let maxLinkId = 0;

  const entries = Object.entries(sourceLinks);
  for(const [rawKey, rawLink] of entries){
    if(!rawLink || typeof rawLink !== 'object'){
      droppedInvalidSlotLinks += 1;
      continue;
    }

    const link = rawLink;
    let linkId = Number(link.id);
    if(!isFinite(linkId) || linkId <= 0){
      const fromKey = Number(rawKey);
      if(isFinite(fromKey) && fromKey > 0){
        linkId = Math.floor(fromKey);
      }else{
        droppedInvalidSlotLinks += 1;
        continue;
      }
    }else{
      linkId = Math.floor(linkId);
    }

    const originId = link.origin_id;
    const targetId = link.target_id;
    const originSlot = Number(link.origin_slot);
    const targetSlot = Number(link.target_slot);

    if((typeof originId !== 'string' && typeof originId !== 'number') ||
       (typeof targetId !== 'string' && typeof targetId !== 'number') ||
       !isFinite(originSlot) || !isFinite(targetSlot)){
      droppedInvalidSlotLinks += 1;
      continue;
    }

    const originNode = nodeById.get(String(originId));
    const targetNode = nodeById.get(String(targetId));
    if(!originNode || !targetNode){
      droppedDanglingLinks += 1;
      continue;
    }

    const os = Math.floor(originSlot);
    const ts = Math.floor(targetSlot);

    if(!Array.isArray(originNode.outputs) || !Array.isArray(targetNode.inputs) ||
       os < 0 || ts < 0 || os >= originNode.outputs.length || ts >= targetNode.inputs.length){
      droppedInvalidSlotLinks += 1;
      continue;
    }

    const outputPort = originNode.outputs[os];
    const inputPort = targetNode.inputs[ts];
    if(!outputPort || !inputPort || typeof outputPort !== 'object' || typeof inputPort !== 'object'){
      droppedInvalidSlotLinks += 1;
      continue;
    }

    if(inputPort.link !== null && typeof inputPort.link !== 'undefined' && Number(inputPort.link) !== linkId){
      droppedDuplicateInputLinks += 1;
      continue;
    }

    if(!Array.isArray(outputPort.links)) outputPort.links = [];
    if(!outputPort.links.includes(linkId)){
      outputPort.links.push(linkId);
      repairedOutputCount += 1;
    }

    if(inputPort.link === null || typeof inputPort.link === 'undefined'){
      inputPort.link = linkId;
      repairedInputCount += 1;
    }

    link.id = linkId;
    link.origin_slot = os;
    link.target_slot = ts;
    repairedLinks[String(linkId)] = link;
    if(linkId > maxLinkId) maxLinkId = linkId;
  }

  for(const node of nodes){
    if(!Array.isArray(node.outputs)) continue;
    for(const output of node.outputs){
      if(!output || typeof output !== 'object') continue;
      if(Array.isArray(output.links)){
        if(output.links.length === 0){
          output.links = null;
        }else{
          output.links.sort((a,b)=> Number(a) - Number(b));
        }
      }
    }
  }

  graph.links = repairedLinks;
  if(typeof graph.last_link_id === 'number'){
    graph.last_link_id = Math.max(graph.last_link_id, maxLinkId);
  }else{
    graph.last_link_id = maxLinkId;
  }

  return {
    nodeCount: nodes.length,
    linkCount: Object.keys(repairedLinks).length,
    repairedInputCount,
    repairedOutputCount,
    droppedDanglingLinks,
    droppedInvalidSlotLinks,
    droppedDuplicateInputLinks
  };
};

// Keep connection confirmation at the canvas entry point. Script and MCP
// edits continue to use the same graph API without opening browser dialogs.
(function(){
  const t = text => App.i18n?.t(text) || text;
  App.confirmConnectionChange = function(oldLinks, newLink, owner = window){
    const message = t('Replace these connections?\n{old}\n\nNew connection\n{new}')
      .replace('{old}', oldLinks.join('\n')).replace('{new}', newLink);
    return owner.confirm(message);
  };

  function linkLabel(from, output, to, input){
    return `${from.title} · ${output.label || output.name} → ${to.title} · ${input.label || input.name}`;
  }

  function candidate(canvas, event, requirePort = false){
    const start = canvas.connecting_node;
    const fromOutput = !!canvas.connecting_output;
    const type = (canvas.connecting_output || canvas.connecting_input).type;
    const target = canvas.graph.getNodeOnPos(event.canvasX,event.canvasY,canvas.visible_nodes);
    if(!target) return null;
    if(target === start) return requirePort ? null : { error:'Connect ports on different nodes.' };
    const direct = fromOutput ? canvas.isOverNodeInput(target,event.canvasX,event.canvasY)
      : canvas.isOverNodeOutput(target,event.canvasX,event.canvasY);
    if(requirePort && direct < 0) return { error:'Connect an output port to a compatible input.' };
    const find = fromOutput ? target.findInputSlotByType : target.findOutputSlotByType;
    const typed = direct >= 0 ? direct : find.call(target,type,false,true);
    const index = typed >= 0 ? typed : find.call(target,0,false,true,true);
    const port = (fromOutput ? target.inputs : target.outputs)?.[index];
    if(!port || !LiteGraph.isValidConnection(port.type,type)) return { error:'Connect an output port to a compatible input.' };
    return fromOutput ? { from:start, output:canvas.connecting_slot, to:target, input:index }
      : { from:target, output:index, to:start, input:canvas.connecting_slot };
  }

  function clear(canvas){
    if(canvas.__factClickConnection){
      const hint = document.getElementById('graphConnectionHint');
      if(hint) hint.hidden = true;
    }
    canvas.connecting_node = canvas.connecting_input = canvas.connecting_output = canvas.connecting_pos = null;
    canvas._highlight_input = canvas._highlight_output = canvas._highlight_input_slot = null;
    canvas.connecting_slot = -1;
    canvas.__factMovedLink = null;
    canvas.__factClickConnection = false;
    canvas.setDirty(true,true);
  }

  const originalMouseUp = LGraphCanvas.prototype.processMouseUp;
  LGraphCanvas.prototype.processMouseUp = function(event){
    if(this !== App.canvas || !this.connecting_node || event.button !== 0 || event.isPrimary === false){
      return originalMouseUp.call(this,event);
    }
    const port = this.connecting_output || this.connecting_input;
    if(port?.type !== 'entity') return originalMouseUp.call(this,event);
    this.adjustMouseEvent(event);
    const moved = this.__factMovedLink;
    const click = this.last_click_position;
    const fromOutput = !!this.connecting_output;
    const start = this.connecting_node;
    const slot = this.connecting_slot;
    const clickConnection = this.__factClickConnection;
    if(start.graph !== this.graph || (fromOutput ? start.outputs : start.inputs)?.[slot] !== port){
      clear(this);
      App.showToast?.('The selected port no longer exists.');
      return originalMouseUp.call(this,event);
    }
    if(!moved && !clickConnection && start.type === 'factory/basic' && click &&
      Math.hypot(event.clientX - click[0],event.clientY - click[1]) < 4){
      clear(this);
      const result = originalMouseUp.call(this,event);
      this.connecting_node = start;
      this.connecting_slot = slot;
      this.connecting_pos = start.getConnectionPos(!fromOutput,slot);
      if(fromOutput) this.connecting_output = port;
      else this.connecting_input = port;
      this.__factClickConnection = true;
      const hint = document.getElementById('graphConnectionHint');
      if(hint){
        hint.hidden = false;
        hint.textContent = fromOutput
          ? 'Choose an input port. Cancel with Esc or choose empty space.'
          : 'Choose an output port. Cancel with Esc or choose empty space.';
      }
      this.setDirty(true,true);
      return result;
    }
    const next = candidate(this,event,clickConnection);
    if(!next && !moved && !clickConnection) return originalMouseUp.call(this,event); // Preserve the drop-on-empty menu.
    try{
      if(!next) App.showToast?.('Connection cancelled');
      else if(next.error) App.showToast?.(next.error);
      else{
        const {from,output,to,input} = next;
        const occupied = this.graph.links[to.inputs[input].link];
        const outgoing = from.type === 'factory/basic' ? from.outputs[output].links || [] : [];
        const same = occupied?.origin_id === from.id && occupied.origin_slot === output;
        const current = Array.from(new Set([moved?.id,occupied?.id,...outgoing]))
          .map(id=>this.graph.links[id]).filter(link=>link && !(same && link===occupied));
        const label = linkLabel(from,from.outputs[output],to,to.inputs[input]);
        const before = current.map(link=> {
          const origin = this.graph.getNodeById(link.origin_id), target = this.graph.getNodeById(link.target_id);
          return linkLabel(origin,origin.outputs[link.origin_slot],target,target.inputs[link.target_slot]);
        });
        if(same && !current.length) App.showToast?.('Already connected');
        else if(!before.length || App.confirmConnectionChange(before,label)){
          const connection = same || from.connect(output,to,input);
          if(connection){
            for(const link of current){
              if(link !== occupied) this.graph.getNodeById(link.target_id).disconnectInput(link.target_slot);
            }
            if(same) this.graph.afterChange();
            window.flushHistory?.();
            App.showToast?.('Connected');
          }else App.showToast?.('The equipment rejected this connection.');
        }else App.showToast?.('Connection cancelled');
      }
    }finally{
      clear(this);
    }
    return originalMouseUp.call(this,event);
  };

  App.installGraphConnectionUi = function(canvas){
    const onMouse = canvas.onMouse;
    canvas.onMouse = function(event){
      if(onMouse?.call(this,event)) return true;
      if(this.__factClickConnection){
        if(event.button === 0 && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) return true;
        clear(this);
      }
      // LiteGraph disconnects a wired input immediately when Shift-drag starts.
      // Keep that link in place until the user accepts a valid replacement.
      if(!event.shiftKey || event.ctrlKey || event.metaKey || event.button !== 0 ||
         !this.allow_interaction || this.read_only || this.live_mode || this.connecting_node) return false;
      const node = this.graph.getNodeOnPos(event.canvasX,event.canvasY,this.visible_nodes,5);
      if(!node || node.flags.collapsed) return false;
      const slot = this.isOverNodeInput(node,event.canvasX,event.canvasY);
      const link = this.graph.links[node.inputs?.[slot]?.link];
      if(!link || node.inputs[slot].type !== 'entity') return false;
      this.connecting_node = this.graph.getNodeById(link.origin_id);
      this.connecting_slot = link.origin_slot;
      this.connecting_output = this.connecting_node.outputs[link.origin_slot];
      this.connecting_pos = this.connecting_node.getConnectionPos(false,link.origin_slot);
      this.__factMovedLink = link;
      this.setDirty(true,true);
      return true;
    };

    const controller = App.resetListenerController('__connectionUiController');
    const opts = App.listenerOptions(true,controller);
    window.addEventListener('keydown',event=>{
      if(event.key==='Escape' && canvas.connecting_node){
        clear(canvas);
        App.showToast?.('Connection cancelled');
      }else if(canvas.__factClickConnection && (event.ctrlKey || event.metaKey) && /^[zy]$/i.test(event.key)){
        clear(canvas);
      }
    },opts);
    canvas.canvas.addEventListener('pointercancel',()=>clear(canvas),opts);
    canvas.canvas.addEventListener('blur',()=>{
      if(canvas.__factClickConnection) clear(canvas);
    },opts);
    window.addEventListener('factsim:graph-applied',()=>clear(canvas),opts);
    window.addEventListener('blur',()=>clear(canvas),opts);
    const foreground = canvas.onDrawForeground;
    canvas.onDrawForeground = function(ctx,area){
      foreground?.call(this,ctx,area);
      const fromOutput = !!this.connecting_output;
      const port = this.connecting_output || this.connecting_input;
      if(port?.type !== 'entity') return;
      const pos = new Float32Array(2),radius=6/Math.max(.35,this.ds.scale);
      ctx.save();
      ctx.strokeStyle = '#175788';
      ctx.lineWidth = 1.5/Math.max(.35,this.ds.scale);
      for(const node of this.visible_nodes){
        if(node === this.connecting_node || node.flags.collapsed) continue;
        const ports = fromOutput ? node.inputs : node.outputs;
        for(let slot=0;slot<(ports?.length || 0);slot++){
          if(!LiteGraph.isValidConnection(port.type,ports[slot].type)) continue;
          node.getConnectionPos(fromOutput,slot,pos);
          ctx.beginPath();
          ctx.arc(pos[0],pos[1],radius,0,Math.PI*2);
          ctx.stroke();
        }
      }
      ctx.restore();
    };
  };
})();
