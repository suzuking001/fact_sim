// Selection tools (box select) and clipboard handlers

var App = window.App || (window.App = {});

function rectsOverlap(a, b){
  return !(a[0] > b[0] + b[2] ||
           a[0] + a[2] < b[0] ||
           a[1] > b[1] + b[3] ||
           a[1] + a[3] < b[1]);
}

function findNodeAtCanvasPos(c, x, y){
  if(!c) return null;
  try{
    if(typeof c.getNodeOnPos === 'function') return c.getNodeOnPos(x, y);
    if(c.graph && typeof c.graph.getNodeOnPos === 'function') return c.graph.getNodeOnPos(x, y);
  }catch(_e){}
  return null;
}

function clearSelectionRect(c){
  if(!c) return;
  c.dragging_rectangle = null;
  c.__factBoxSelectRect = null;
  c.__boxSelectActive = false;
  c.__rectSelectForce = false;
}

function snapshotSelectionRect(c){
  if(!c || !c.dragging_rectangle || !c.__boxSelectActive) return null;
  const src = c.dragging_rectangle;
  let rect = c.__factBoxSelectRect;
  if(!rect || rect.length !== 4) rect = c.__factBoxSelectRect = new Float32Array(4);
  rect[0] = src[0];
  rect[1] = src[1];
  rect[2] = src[2];
  rect[3] = src[3];
  return rect;
}

function installBoxSelect(c){
  if(!c || c.__boxSelectHooked) return;
  const el = c.canvas;
  if(!el) return;
  let selecting = false;
  const controller = App.resetListenerController('__boxSelectController');
  const opts = App.listenerOptions(true, controller);
  const inputEvents = (typeof App.getCanvasInputEvents === 'function')
    ? App.getCanvasInputEvents()
    : { down:'mousedown', move:'mousemove', up:'mouseup' };

  const getCanvasPos = (e)=>{
    try{
      // graph coordinates (accounts for zoom/pan)
      return c.convertEventToCanvasOffset(e);
    }catch(_e){
      return [e.offsetX || 0, e.offsetY || 0];
    }
  };

  el.addEventListener(inputEvents.down, (e)=>{
    if(e.button !== 0) return;
    const useCtrl = e.ctrlKey || e.metaKey;
    if(!useCtrl) return;
    const p = getCanvasPos(e);
    const node = findNodeAtCanvasPos(c, p[0], p[1]);
    if(node) return;
    selecting = true;
    c.__boxSelectActive = true;
    c.dragging_rectangle = new Float32Array([p[0], p[1], 1, 1]);
    snapshotSelectionRect(c);
    c.setDirty(true, true);
    e.preventDefault();
    e.stopPropagation();
  }, opts);

  el.addEventListener(inputEvents.move, (e)=>{
    if(!selecting || !c.dragging_rectangle) return;
    const p = getCanvasPos(e);
    c.dragging_rectangle[2] = p[0] - c.dragging_rectangle[0];
    c.dragging_rectangle[3] = p[1] - c.dragging_rectangle[1];
    snapshotSelectionRect(c);
    c.setDirty(true);
  }, opts);

  window.addEventListener(inputEvents.up, (e)=>{
    if(!selecting) return;
    selecting = false;
    const rectSource = snapshotSelectionRect(c) || c.dragging_rectangle;
    const rect = rectSource ? [rectSource[0], rectSource[1], rectSource[2], rectSource[3]] : null;
    clearSelectionRect(c);
    if(rect && c.graph){
      const x = rect[2] < 0 ? rect[0] + rect[2] : rect[0];
      const y = rect[3] < 0 ? rect[1] + rect[3] : rect[1];
      const w = Math.abs(rect[2]);
      const h = Math.abs(rect[3]);
      if(w > 10 && h > 10){
        const r = [x, y, w, h];
        const nodes = [];
        const nb = new Float32Array(4);
        for(const n of c.graph._nodes){
          n.getBounding(nb);
          if(rectsOverlap(r, nb)) nodes.push(n);
        }
        c.selectNodes(nodes, false);
      }
    }
    c.setDirty(true, true);
  }, opts);

  window.addEventListener('blur', ()=>{
    selecting = false;
    clearSelectionRect(c);
    try{ c.setDirty(true, true); }catch(_e){}
  }, opts);

  c.__boxSelectHooked = true;
}

function installBoxSelectBuiltinSuppression(c){
  if(!c || c.__boxSelectBuiltinSuppressionHooked) return;
  const prev = c.drawFrontCanvas;
  if(typeof prev !== 'function') return;
  c.drawFrontCanvas = function(){
    let suppressedRect = null;
    try{
      if(this.dragging_rectangle && this.__boxSelectActive){
        snapshotSelectionRect(this);
        suppressedRect = this.dragging_rectangle;
        this.dragging_rectangle = null;
      }else if(this.dragging_rectangle && !this.__boxSelectActive){
        clearSelectionRect(this);
      }else if(!this.__boxSelectActive && this.__factBoxSelectRect){
        this.__factBoxSelectRect = null;
      }
      return prev.apply(this, arguments);
    }finally{
      if(suppressedRect && this.__boxSelectActive){
        this.dragging_rectangle = suppressedRect;
      }
    }
  };
  c.__boxSelectBuiltinSuppressionHooked = true;
}

function installBoxSelectOverlay(c){
  if(!c || c.__boxSelectOverlayHooked) return;
  installBoxSelectBuiltinSuppression(c);
  const prev = c.onDrawOverlay;
  c.onDrawOverlay = function(ctx){
    try{
      if(typeof prev === 'function') prev.call(this, ctx);
      const rect = this.__factBoxSelectRect || this.dragging_rectangle;
      if(!rect || !this.__boxSelectActive){
        if(rect && !this.__boxSelectActive) clearSelectionRect(this);
        return;
      }
      const x = rect[2] < 0 ? rect[0] + rect[2] : rect[0];
      const y = rect[3] < 0 ? rect[1] + rect[3] : rect[1];
      const w = Math.abs(rect[2]);
      const h = Math.abs(rect[3]);
      if(w < 1 || h < 1) return;
      ctx.save();
      // Draw in graph space, but keep stroke width/dash visible under zoom
      if(this.ds && typeof this.ds.toCanvasContext === 'function'){
        this.ds.toCanvasContext(ctx);
      }
      const scale = (this.ds && this.ds.scale) ? this.ds.scale : 1;
      ctx.lineWidth = 2.5 / scale;
      ctx.strokeStyle = 'rgba(200, 200, 200, 0.95)';
      ctx.setLineDash([6 / scale, 4 / scale]);
      ctx.strokeRect(x + 0.5 / scale, y + 0.5 / scale, w, h);
      ctx.setLineDash([]);
      ctx.restore();
    }catch(_e){}
  };
  c.__boxSelectOverlayHooked = true;
}

function doCopy(){
  if(!App.canvas) return;
  if(App.canvas.selected_nodes && Object.keys(App.canvas.selected_nodes).length){
    App.canvas.copyToClipboard();
    App.showToast('Copied');
  }
}

function doPaste(){
  if(!App.canvas) return;
  if(!App.canvas.__last_mouse){
    const scale = App.canvas.ds.scale || 1;
    const cx = App.canvas.ds.offset[0] + (App.canvas.canvas.width * 0.5 / scale);
    const cy = App.canvas.ds.offset[1] + (App.canvas.canvas.height * 0.5 / scale);
    App.canvas.graph_mouse[0] = cx; App.canvas.graph_mouse[1] = cy;
  }
  App.canvas.pasteFromClipboard(false);
  App.showToast('Pasted');
}

function deleteSelectedNodes(){
  if(!App.graph || !App.canvas) return 0;
  const selected = App.canvas.selected_nodes || {};
  const nodes = Object.values(selected).filter(Boolean);
  if(!nodes.length) return 0;

  const removedNodeIds = new Set();
  let placementRemovedNode = null;
  if(App.placement && App.placement.active && App.placement.item){
    const placementNode = App.placement.item;
    if(nodes.includes(placementNode)){
      placementRemovedNode = placementNode;
      if(typeof App.finishPlacement === 'function'){
        App.finishPlacement(false);
      }else{
        App.placement.active = false;
        App.placement.kind = '';
        App.placement.item = null;
        App.placement.pendingChange = false;
        try{ App.graph.remove(placementNode); }catch(_e){}
      }
    }
  }
  for(const node of nodes){
    if(!node) continue;
    if(typeof node.id !== 'undefined' && node.id !== null) removedNodeIds.add(String(node.id));
    if(node === placementRemovedNode) continue;
    try{
      App.graph.remove(node);
    }catch(_e){}
  }

  const chart = App.timelineChart;
  if(chart && removedNodeIds.size){
    const selectedNodeId = chart.selectedNodeId;
    if(selectedNodeId !== null && removedNodeIds.has(String(selectedNodeId))){
      if(typeof chart.setSelectedNodeId === 'function') chart.setSelectedNodeId(null, { draw: true });
      else{
        try{
          if(typeof chart._setSelectedNodeId === 'function') chart._setSelectedNodeId(null);
          if(typeof chart.draw === 'function') chart.draw();
        }catch(_e){}
      }
    }
  }

  try{
    if(typeof App.canvas.setDirty === 'function') App.canvas.setDirty(true, true);
  }catch(_e){}
  return nodes.length;
}

function installClipboardHandlers(c){
  if(!c || c.__clipboardHooked) return;
  const el = c.canvas;
  if(!el) return;
  const controller = App.resetListenerController('__clipboardController');
  const opts = App.listenerOptions(true, controller);
  const inputEvents = (typeof App.getCanvasInputEvents === 'function')
    ? App.getCanvasInputEvents()
    : { move:'mousemove' };

  const updateMouse = (e)=>{
    try{
      const rect = el.getBoundingClientRect();
      if(e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom){
        return;
      }
      const p = (typeof c.convertEventToCanvasOffset === 'function')
        ? c.convertEventToCanvasOffset(e)
        : c.convertEventToCanvas(e);
      c.graph_mouse[0] = p[0];
      c.graph_mouse[1] = p[1];
      c.__last_mouse = p;
    }catch(_e){}
  };
  el.addEventListener(inputEvents.move, updateMouse, opts);

  const isTextInputTarget = (target)=>{
    if(!target) return false;
    const tag = String(target.localName || '').toLowerCase();
    if(tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if(typeof target.isContentEditable === 'boolean' && target.isContentEditable) return true;
    return false;
  };

  window.addEventListener('keydown', (e)=>{
    if(isTextInputTarget(e.target) || e.target?.closest?.('#nodeDetailsDialog')) return;
    if(document.body.classList.contains('view3d-active')) return;
    if(e.key === 'Delete' || e.code === 'Delete'){
      const removed = deleteSelectedNodes();
      if(removed > 0){
        App.showToast(`${removed} node(s) deleted`);
        e.preventDefault();
      }
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    if(!mod) return;
    if(e.code === 'KeyC'){
      doCopy();
      e.preventDefault();
    }else if(e.code === 'KeyZ'){
      if(e.shiftKey){
        if(redo()) App.showToast('Redo');
      }else{
        if(undo()) App.showToast('Undo');
      }
      e.preventDefault();
    }else if(e.code === 'KeyY'){
      if(redo()) App.showToast('Redo');
      e.preventDefault();
    }else if(e.code === 'KeyV'){
      doPaste();
      e.preventDefault();
    }
  }, opts);

  c.__clipboardHooked = true;
}

function installTimelineNodeSelection(c){
  if(!c || c.__timelineNodeSelectHooked) return;
  const el = c.canvas;
  if(!el) return;
  const controller = App.resetListenerController('__timelineNodeSelectController');
  const opts = App.listenerOptions(true, controller);
  const downEventName = (typeof window !== 'undefined' && typeof window.PointerEvent === 'function') ? 'pointerdown' : 'mousedown';

  const getCanvasPos = (e)=>{
    try{
      if(typeof c.convertEventToCanvasOffset === 'function') return c.convertEventToCanvasOffset(e);
      if(typeof c.convertEventToCanvas === 'function') return c.convertEventToCanvas(e);
    }catch(_e){}
    return [e.offsetX || 0, e.offsetY || 0];
  };

  el.addEventListener(downEventName, (e)=>{
    if(e.button !== 0) return;
    if(e.ctrlKey || e.metaKey) return;
    if(App.placement && App.placement.active) return;
    const chart = App.timelineChart;
    const props = App.nodePropsPanel;
    const inspector = App.selectionInspector;
    const canTimeline = !!(chart && typeof chart.selectNodeFromGraph === 'function');
    const canProps = !!(props && typeof props.selectNodeFromGraph === 'function');
    const canInspectorNode = !!(inspector && typeof inspector.setNode === 'function');
    const canInspectorGroup = !!(inspector && typeof inspector.setGroup === 'function');
    if(!canTimeline && !canProps && !canInspectorNode && !canInspectorGroup) return;
    const p = getCanvasPos(e);
    const node = findNodeAtCanvasPos(c, p[0], p[1]);
    if(node){
      if(c.selected_group){
        c.selected_group = null;
        try{ c.setDirty(true, true); }catch(_e){}
      }
      if(canTimeline){
        chart.selectNodeFromGraph(node, { ensureVisible: true, draw: true });
      }
      if(canProps){
        props.selectNodeFromGraph(node, { ensureVisible: true, syncTimeline: false });
      }
      if(canInspectorNode) inspector.setNode(node);
      return;
    }
    const group = (typeof App.getGroupAtCanvasPos === 'function') ? App.getGroupAtCanvasPos(p[0], p[1]) : null;
    if(group){
      c.selected_group = group;
      try{
        if(typeof c.deselectAllNodes === 'function') c.deselectAllNodes();
        c.setDirty(true, true);
      }catch(_e){}
      if(canInspectorGroup) inspector.setGroup(group);
      return;
    }
    if(c.selected_group){
      c.selected_group = null;
      try{ c.setDirty(true, true); }catch(_e){}
    }
    if(inspector && typeof inspector.clear === 'function' && inspector.target?.kind === 'group'){
      inspector.clear(true);
    }
  }, opts);

  c.__timelineNodeSelectHooked = true;
}

function bindHistoryButtons(){
  syncHistoryButtons();
  const btnUndo = document.getElementById('btnUndo');
  const btnRedo = document.getElementById('btnRedo');
  if(btnUndo && !btnUndo.__historyHooked){
    btnUndo.addEventListener('click', ()=>{
      if(undo()) App.showToast('Undo');
    });
    btnUndo.__historyHooked = true;
  }
  if(btnRedo && !btnRedo.__historyHooked){
    btnRedo.addEventListener('click', ()=>{
      if(redo()) App.showToast('Redo');
    });
    btnRedo.__historyHooked = true;
  }
}

