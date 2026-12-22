// Timeline chart init and wiring

var App = window.App || (window.App = {});

function initTimeline(){
  const tCanvas = document.getElementById('timelineCanvas');
  const dock = document.getElementById('timelineDock');
  const body = document.getElementById('timelineBody');
  const revealHandle = document.getElementById('timelineRevealHandle');
  if(!tCanvas || !dock || !body || typeof TimelineChart === 'undefined') return;
  const rootBody = document.body;
  App.timelineChart = new TimelineChart(tCanvas);
  window.timelineChart = App.timelineChart;
  if(typeof App.NodePropsPanel === 'function'){
    const root = document.getElementById('nodePropsPanel');
    if(root) App.nodePropsPanel = new App.NodePropsPanel(root);
  }
  if(typeof App.SelectionInspector === 'function'){
    const root = document.getElementById('selectionInspectorPanel');
    if(root) App.selectionInspector = new App.SelectionInspector(root);
  }

  const chartPanel = document.getElementById('timelineChartPanel');
  const chartPopoutBtn = document.getElementById('timelineChartPopoutBtn');
  const openComparison = App.installTimelineComparison?.(App.timelineChart, chartPanel);
  if(openComparison) document.getElementById('timelineCompareBtn')?.addEventListener('click', openComparison);
  const minH = 120;
  const hideSnapH = 72;
  const clamp = (v, min, max)=> Math.max(min, Math.min(max, v));
  const maxH = ()=> Math.max(minH, window.innerHeight - 120);
  const applyHeight = (h)=>{
    const next = clamp(h, minH, maxH());
    document.documentElement.style.setProperty('--timeline-height', `${Math.round(next)}px`);
    App.timelineChart?.resize();
    window.dispatchEvent(new Event('resize'));
  };
  const setTimelineHidden = (hidden, options)=>{
    const opt = options || {};
    const next = !!hidden;
    const prev = rootBody.classList.contains('timeline-hidden');
    if(prev === next) return false;
    rootBody.classList.toggle('timeline-hidden', next);
    try{
      if(App.canvas && typeof App.canvas.setDirty === 'function') App.canvas.setDirty(true, true);
      if(!next) App.timelineChart?.resize();
      window.dispatchEvent(new Event('resize'));
    }catch(_e){}
    if(opt.toast !== false && typeof App.showToast === 'function'){
      App.showToast(next ? 'Bottom panel hidden' : 'Bottom panel shown');
    }
    return true;
  };
  App.setTimelineHidden = setTimelineHidden;
  App.isTimelineHidden = ()=> rootBody.classList.contains('timeline-hidden');
  App.toggleTimelineHidden = ()=> setTimelineHidden(!rootBody.classList.contains('timeline-hidden'));
  // Always show the timeline by default on load.
  rootBody.classList.remove('timeline-hidden');
  App.timelineChart.resize();

  const followBtn = document.getElementById('timelineFollowBtn');
  if(followBtn){
    App.timelineChart.onFollowChange = (v)=>{
      followBtn.textContent = v ? 'Follow: ON' : 'Follow: OFF';
      if(typeof App.syncWorkspacePopouts === 'function') App.syncWorkspacePopouts();
    };
    followBtn.addEventListener('click', ()=>{
      App.timelineChart.setFollow(!App.timelineChart.follow);
      App.timelineChart.draw();
    });
  }
  function exportTimelineCsv(event){
    const doc = event.currentTarget.ownerDocument;
    doc.getElementById('timelineExportStatus')?.remove();
    if(App.timelineChart?.exportCsv?.() !== false) return;
    const message = App.i18n?.language === 'ja'
      ? 'シミュレーションを実行してからCSVを出力してください。'
      : 'Run the simulation before exporting CSV.';
    if(doc === document){
      App.showToast?.(message);
      return;
    }
    // A separate chart window can obscure the main workspace toast.
    const status = doc.createElement('output');
    status.id = 'timelineExportStatus';
    status.className = 'workspacePopoutMeta';
    event.currentTarget.closest('.workspacePopoutHeader').appendChild(status);
    status.textContent = message;
    doc.defaultView.setTimeout(()=>status.remove(), 3500);
  }
  document.getElementById('timelineExportBtn')?.addEventListener('click', exportTimelineCsv);
  const autoOrderBtn = document.getElementById('timelineAutoOrderBtn');
  if(autoOrderBtn){
    autoOrderBtn.addEventListener('click', ()=>{
      if(!App.timelineChart || typeof App.timelineChart.resetTimelineOrderToAuto !== 'function') return;
      const changed = App.timelineChart.resetTimelineOrderToAuto();
      if(typeof App.showToast === 'function'){
        if(changed > 0) App.showToast('Timeline order reset to auto');
        else App.showToast('Timeline already auto order');
      }
    });
  }
  const popoutStates = {};
  const popupConfigs = {
    chart: {
      title: 'Timeline',
      panel: chartPanel,
      metaText: ()=> (document.getElementById('timelineSelection')?.textContent || 'Nothing selected'),
      createActions(doc, close){
        const actions = [];
        if(openComparison) actions.push(makePopupActionButton(doc, 'Compare equipment', openComparison));
        actions.push(makePopupActionButton(doc, 'Reset Rows', ()=>{
          if(App.timelineChart && typeof App.timelineChart.resetTimelineOrderToAuto === 'function'){
            App.timelineChart.resetTimelineOrderToAuto();
            if(typeof App.showToast === 'function') App.showToast('Timeline order reset to auto');
          }
        }));
        actions.push(makePopupActionButton(doc, 'Export CSV', exportTimelineCsv));
        const followAction = makePopupActionButton(doc, App.timelineChart && App.timelineChart.follow ? 'Follow: ON' : 'Follow: OFF', ()=>{
          if(App.timelineChart){
            App.timelineChart.setFollow(!App.timelineChart.follow);
            App.timelineChart.draw();
            if(typeof App.syncWorkspacePopouts === 'function') App.syncWorkspacePopouts();
          }
        });
        actions.push(followAction);
        actions.push(makePopupActionButton(doc, 'Return to Dock', close));
        return { buttons: actions, followButton: followAction };
      },
      onOpen(state){
        if(App.timelineChart){
          if(typeof App.timelineChart.bindInteractionWindow === 'function') App.timelineChart.bindInteractionWindow(state.popup);
          if(typeof App.timelineChart.resize === 'function') App.timelineChart.resize();
        }
      },
      onClose(){
        chartPanel.querySelector('#timelineComparison[open]')?.close();
        if(App.timelineChart){
          if(typeof App.timelineChart.bindInteractionWindow === 'function') App.timelineChart.bindInteractionWindow(window);
          if(typeof App.timelineChart.resize === 'function') App.timelineChart.resize();
        }
      }
    },
    props: {
      title: 'Node list',
      panel: document.getElementById('nodePropsPanel'),
      onOpen: ()=> App.nodePropsPanel?.refresh(),
      createActions(doc, close){
        return {
          buttons: [
            makePopupActionButton(doc, 'Refresh', ()=>{
              if(App.nodePropsPanel && typeof App.nodePropsPanel.refresh === 'function'){
                App.nodePropsPanel.refresh();
                if(typeof App.syncWorkspacePopouts === 'function') App.syncWorkspacePopouts();
              }
            }),
            makePopupActionButton(doc, 'Close', close)
          ]
        };
      }
    },
    inspector: {
      title: 'Details',
      panel: document.getElementById('selectionInspectorPanel'),
      metaText: ()=> App.selectionInspector?.metaText || '',
      createActions(doc, close){
        return {
          buttons: [
            makePopupActionButton(doc, 'Refresh', ()=>{
              if(App.selectionInspector && typeof App.selectionInspector.refresh === 'function'){
                App.selectionInspector.refresh();
                if(typeof App.syncWorkspacePopouts === 'function') App.syncWorkspacePopouts();
              }
            }),
            makePopupActionButton(doc, 'Clear', ()=>{
              if(App.selectionInspector && typeof App.selectionInspector.clear === 'function'){
                App.selectionInspector.clear();
                if(typeof App.syncWorkspacePopouts === 'function') App.syncWorkspacePopouts();
              }
            }),
            makePopupActionButton(doc, 'Close', close)
          ]
        };
      },
      onOpen(state){
        if(!state.transferred) App.selectionInspector?.refresh();
        mountInspectorHeader(state);
      },
      onClose(state){
        restoreInspectorHeader(state);
        App.selectionInspector?.clearContent();
      }
    }
  };

  function makePopupActionButton(doc, label, onClick){
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'timelineBtn';
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  function mountInspectorHeader(state){
    const nameHeader = state.panel.querySelector('#nodeDetailsHeader');
    if(!nameHeader || state.nameHeaderSlot) return;
    const {header, metaEl} = state;
    header.dataset.view = 'inspector';
    const slot = header.ownerDocument.createElement('div');
    slot.className = 'workspacePopoutNameSlot';
    slot.appendChild(nameHeader);
    header.insertBefore(slot, header.querySelector('.workspacePopoutActions'));
    if(metaEl) metaEl.hidden = true;
    state.nameHeaderSlot = slot;
  }

  function restoreInspectorHeader(state){
    const slot = state.nameHeaderSlot;
    if(!slot) return;
    state.panel.insertBefore(slot.firstElementChild, state.panel.querySelector('#selectionInspectorContent'));
    slot.remove();
    state.nameHeaderSlot = null;
  }

  const detailsDialog = document.getElementById('nodeDetailsDialog');
  const detailsPanel = popupConfigs.inspector.panel;
  const inlineDetails = detailsDialog && detailsPanel ? {
    panel:detailsPanel,
    originalParent:detailsPanel.parentNode,
    header:detailsDialog.querySelector('.workspacePopoutHeader'),
    content:detailsDialog.querySelector('.workspacePopoutContent')
  } : null;

  function closeInlineDetails(){
    if(detailsDialog.open) detailsDialog.close();
    if(detailsPanel.parentNode !== inlineDetails.content) return;
    restoreInspectorHeader(inlineDetails);
    inlineDetails.originalParent.appendChild(detailsPanel);
    App.selectionInspector?.clearContent();
  }

  function openInlineDetails(){
    const existing = popoutStates.inspector;
    if(!inlineDetails || (existing?.popup && !existing.popup.closed)) return openPopout('inspector');
    if(existing) closePopout('inspector', { fromPopup:true, suppressClose:true });
    if(detailsDialog.open) return true;
    inlineDetails.content.appendChild(detailsPanel);
    detailsDialog.show();
    App.selectionInspector?.refresh();
    mountInspectorHeader(inlineDetails);
    return true;
  }

  if(inlineDetails){
    const actions = inlineDetails.header.querySelector('.workspacePopoutActions');
    const {buttons} = popupConfigs.inspector.createActions(document, closeInlineDetails);
    const close = buttons.pop();
    close.autofocus = true;
    actions.append(...buttons, makePopupActionButton(document, 'Pop Out', ()=>openPopout('inspector')), close);
    detailsDialog.addEventListener('close', ()=>{
      if(!detailsDialog.open && detailsPanel.parentNode === inlineDetails.content) closeInlineDetails();
    });
    detailsDialog.addEventListener('keydown', event=>{
      event.stopPropagation();
      if(event.key === 'Escape' && !event.defaultPrevented){
        event.preventDefault();
        closeInlineDetails();
      }
    });
  }

  function copyStylesToPopup(doc){
    const sources = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'));
    for(const source of sources){
      try{
        const clone = source.cloneNode(true);
        doc.head.appendChild(clone);
      }catch(_e){}
    }
  }

  function buildTimelinePlaceholder(close){
    const placeholder = document.createElement('div');
    placeholder.className = 'workspacePopoutPlaceholder';
    const card = document.createElement('div');
    card.className = 'workspacePopoutPlaceholderCard';
    const title = document.createElement('div');
    title.className = 'workspacePopoutPlaceholderTitle';
    title.textContent = 'Timeline is open in a separate window';
    const text = document.createElement('div');
    text.className = 'workspacePopoutPlaceholderText';
    text.textContent = 'You can move it to another monitor. Use the button below to return it to the dock.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'timelineBtn';
    btn.textContent = 'Return to Dock';
    btn.addEventListener('click', close);
    card.appendChild(title);
    card.appendChild(text);
    card.appendChild(btn);
    placeholder.appendChild(card);
    return placeholder;
  }

  function ensureSyncTimer(){
    if(App._workspacePopoutSyncTimer) return;
    App._workspacePopoutSyncTimer = window.setInterval(()=>{
      if(typeof App.syncWorkspacePopouts === 'function') App.syncWorkspacePopouts();
    }, 300);
  }

  function clearSyncTimerIfIdle(){
    const hasOpen = Object.values(popoutStates).some((state)=> state && state.popup && !state.popup.closed);
    if(hasOpen) return;
    if(App._workspacePopoutSyncTimer){
      window.clearInterval(App._workspacePopoutSyncTimer);
      App._workspacePopoutSyncTimer = null;
    }
  }

  function syncTimelinePopoutButton(){
    if(!chartPopoutBtn) return;
    const state = popoutStates.chart;
    const opened = !!(state && state.popup && !state.popup.closed);
    chartPopoutBtn.textContent = opened ? 'Return to Dock' : 'Pop Out';
    chartPopoutBtn.classList.toggle('is-active', opened);
  }

  function syncPopouts(){
    Object.keys(popupConfigs).forEach((view)=>{
      const state = popoutStates[view];
      if(!state) return;
      const popup = state.popup;
      if(!popup || popup.closed){
        closePopout(view, { fromPopup: true, suppressClose: true });
        return;
      }
      try{
        if(state.metaEl) state.metaEl.textContent = popupConfigs[view].metaText();
        if(state.followButton && App.timelineChart){
          state.followButton.textContent = App.timelineChart.follow ? 'Follow: ON' : 'Follow: OFF';
        }
      }catch(_e){}
    });
    syncTimelinePopoutButton();
    clearSyncTimerIfIdle();
  }

  function openPopout(view){
    const config = popupConfigs[view];
    if(!config || !config.panel) return false;
    const existing = popoutStates[view];
    if(existing && existing.popup && !existing.popup.closed){
      try{ existing.popup.focus(); }catch(_e){}
      return true;
    }
    if(existing) closePopout(view, { fromPopup:true, suppressClose:true });
    const popup = window.open('', `factsim-workspace-${view}`, 'popup=yes,width=1440,height=860');
    if(!popup){
      if(typeof App.showToast === 'function') App.showToast('Popup window was blocked');
      return false;
    }
    const doc = popup.document;
    doc.open();
    doc.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>FACT_SIM Workspace</title></head><body></body></html>');
    doc.close();
    try{ doc.title = `${config.title} - FACT_SIM`; }catch(_e){}
    copyStylesToPopup(doc);

    const root = doc.createElement('div');
    root.className = 'workspacePopoutRoot';
    const header = doc.createElement('div');
    header.className = 'workspacePopoutHeader';
    const heading = doc.createElement('div');
    heading.className = 'workspacePopoutHeading';
    const eyebrow = doc.createElement('div');
    eyebrow.className = 'workspacePopoutEyebrow';
    eyebrow.textContent = 'Workspace Panel';
    const title = doc.createElement('div');
    title.className = 'workspacePopoutTitle';
    title.textContent = config.title;
    const meta = config.metaText ? doc.createElement('div') : null;
    if(meta){
      meta.className = 'workspacePopoutMeta';
      meta.textContent = config.metaText();
    }
    const actions = doc.createElement('div');
    actions.className = 'workspacePopoutActions';
    heading.appendChild(eyebrow);
    heading.appendChild(title);
    header.appendChild(heading);
    header.appendChild(actions);
    if(meta) header.appendChild(meta);
    root.appendChild(header);
    const content = doc.createElement('div');
    content.className = 'workspacePopoutContent';
    root.appendChild(content);
    doc.body.appendChild(root);

    const close = ()=> closePopout(view);
    const actionBundle = config.createActions ? config.createActions(doc, close) : { buttons: [] };
    const buttons = Array.isArray(actionBundle.buttons) ? actionBundle.buttons : [];
    buttons.forEach((btn)=> actions.appendChild(btn));

    const panel = config.panel;
    const transferred = view === 'inspector' && inlineDetails && panel.parentNode === inlineDetails.content;
    const originalParent = transferred ? inlineDetails.originalParent : panel.parentNode;
    if(transferred) restoreInspectorHeader(inlineDetails);
    const placeholder = view === 'chart' ? buildTimelinePlaceholder(close) : null;
    if(placeholder) originalParent.insertBefore(placeholder, panel);
    content.appendChild(panel);
    if(transferred) detailsDialog.close();

    const state = {
      view,
      popup,
      panel,
      header,
      transferred,
      placeholder,
      originalParent,
      metaEl: meta,
      followButton: actionBundle.followButton || null,
      closing: false,
      resizeHandler: null
    };
    popoutStates[view] = state;

    popup.addEventListener('beforeunload', ()=>{
      if(state.closing) return;
      state.closing = true;
      closePopout(view, { fromPopup: true, suppressClose: true });
    });
    state.resizeHandler = ()=>{
      if(view === 'chart' && App.timelineChart && typeof App.timelineChart.resize === 'function'){
        App.timelineChart.resize();
      }
    };
    popup.addEventListener('resize', state.resizeHandler);

    if(typeof config.onOpen === 'function') config.onOpen(state);
    state.disconnectI18n = App.i18n?.observeDocument(doc);
    ensureSyncTimer();
    syncPopouts();
    if(typeof App.showToast === 'function') App.showToast(`${config.title} opened in a separate window`);
    return true;
  }

  function closePopout(view, options){
    const state = popoutStates[view];
    if(!state) return false;
    state.disconnectI18n?.();
    const opts = options || {};
    state.closing = true;
    try{
      const anchor = state.placeholder?.parentNode === state.originalParent ? state.placeholder : null;
      state.originalParent.insertBefore(state.panel, anchor);
    }catch(_e){}
    try{
      if(state.placeholder && state.placeholder.parentNode) state.placeholder.parentNode.removeChild(state.placeholder);
    }catch(_e){}
    try{
      if(state.popup && state.resizeHandler) state.popup.removeEventListener('resize', state.resizeHandler);
    }catch(_e){}
    if(typeof popupConfigs[view].onClose === 'function') popupConfigs[view].onClose(state);
    if(state.popup && !opts.fromPopup && !opts.suppressClose){
      try{ state.popup.close(); }catch(_e){}
    }
    delete popoutStates[view];
    syncPopouts();
    return true;
  }

  App.openWorkspacePopout = openPopout;
  App.openWorkspaceDetails = openInlineDetails;
  App.closeWorkspacePopout = closePopout;
  App.syncWorkspacePopouts = syncPopouts;

  if(chartPopoutBtn) chartPopoutBtn.addEventListener('click', ()=> (popoutStates.chart ? closePopout('chart') : openPopout('chart')));
  document.getElementById('btnOpenNodeList')?.addEventListener('click', ()=> openPopout('props'));
  syncTimelinePopoutButton();

  const handle = document.getElementById('timelineResizeHandle');
  if(dock && handle){
    let mode = '';
    let startY = 0;
    let startH = 0;
    handle.addEventListener('mousedown', (e)=>{
      mode = 'dock';
      startY = e.clientY;
      startH = dock.getBoundingClientRect().height;
      document.body.style.cursor = 'ns-resize';
      e.preventDefault();
    });
    if(revealHandle){
      revealHandle.addEventListener('mousedown', (e)=>{
        mode = 'reveal';
        document.body.style.cursor = 'ns-resize';
        setTimelineHidden(false, { toast:false });
        const next = window.innerHeight - e.clientY;
        applyHeight(next);
        e.preventDefault();
      });
    }
    window.addEventListener('mousemove', (e)=>{
      if(!mode) return;
      if(mode === 'dock'){
        const dy = startY - e.clientY;
        const desired = startH + dy;
        if(desired <= hideSnapH){
          setTimelineHidden(true, { toast:false });
          return;
        }
        if(rootBody.classList.contains('timeline-hidden')){
          setTimelineHidden(false, { toast:false });
        }
        applyHeight(desired);
        return;
      }
      if(mode === 'reveal'){
        const desired = window.innerHeight - e.clientY;
        if(desired <= hideSnapH){
          setTimelineHidden(true, { toast:false });
          return;
        }
        if(rootBody.classList.contains('timeline-hidden')){
          setTimelineHidden(false, { toast:false });
        }
        applyHeight(desired);
      }
    });
    window.addEventListener('mouseup', ()=>{
      if(!mode) return;
      const wasMode = mode;
      mode = '';
      document.body.style.cursor = '';
      if(typeof App.showToast === 'function'){
        const hidden = rootBody.classList.contains('timeline-hidden');
        if(wasMode === 'dock' || wasMode === 'reveal'){
          App.showToast(hidden ? 'Bottom panel hidden' : 'Bottom panel shown');
        }
      }
    });
  }

  window.addEventListener('resize', ()=>{
    if(rootBody.classList.contains('timeline-hidden')) return;
    App.timelineChart?.resize();
  });
}

function attachTimeline(){
  if(App.timelineChart && App.graph) App.timelineChart.attachGraph(App.graph);
  if(App.nodePropsPanel && App.graph) App.nodePropsPanel.attachGraph(App.graph);
  if(App.selectionInspector && App.graph) App.selectionInspector.attachGraph(App.graph);
  if(App.selectionInspector && App.canvas) App.selectionInspector.attachCanvas(App.canvas);
}

