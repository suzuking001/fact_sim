// Landing page start-workflow controller

(function(){
  const html = document.documentElement;
  const skipLanding = html.classList.contains('skip-landing');
  const body = document.body;
  const landing = document.getElementById('landing');
  const appRoot = document.getElementById('appRoot');
  const progressBar = document.getElementById('landingProgressBar');
  const progressFill = document.getElementById('landingProgressFill');
  const progressValue = document.getElementById('landingProgressValue');
  const progressLabel = document.getElementById('landingProgressLabel');
  const progressHint = document.getElementById('landingProgressHint');
  const progressState = document.getElementById('landingProgressState');
  const actionButtons = Array.from(document.querySelectorAll('[data-landing-action]'));
  const fileInput = document.getElementById('fileInput');

  if(!body || !landing || !appRoot || !progressBar || !progressFill || !progressValue){
    return;
  }

  let ready = false;
  let opening = false;
  let startupFailed = false;
  let pendingFileOpen = false;
  let progress = 0;
  let progressTarget = 8;
  let pollHandle = 0;
  let previewRunning = false;
  let previewPreviousSpeedLevel = null;
  const LANDING_PREVIEW_SPEED_LEVEL = 5; // 8x in core.js SPEED_LEVELS
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function applyLandingPreviewSpeed(){
    const range = document.getElementById('speedRange');
    if(!range) return;
    if(previewPreviousSpeedLevel === null) previewPreviousSpeedLevel = range.value;
    range.value = String(LANDING_PREVIEW_SPEED_LEVEL);
    range.dispatchEvent(new Event('input', { bubbles:true }));
  }

  function restoreSimulationSpeed(){
    if(previewPreviousSpeedLevel === null) return;
    const range = document.getElementById('speedRange');
    const previousLevel = previewPreviousSpeedLevel;
    previewPreviousSpeedLevel = null;
    if(!range) return;
    range.value = previousLevel;
    range.dispatchEvent(new Event('input', { bubbles:true }));
  }

  function setStatus(label, hint, state){
    if(progressLabel && label) progressLabel.textContent = label;
    if(progressHint && hint) progressHint.textContent = hint;
    if(progressState && state) progressState.textContent = state;
  }

  function setProgress(next){
    const value = Math.max(0, Math.min(100, Number(next) || 0));
    progress = value;
    const shown = Math.round(value);
    progressFill.style.width = `${value.toFixed(2)}%`;
    progressValue.textContent = `${shown}%`;
    progressBar.setAttribute('aria-valuenow', String(shown));
  }

  function setActionsEnabled(enabled){
    actionButtons.forEach((button)=>{
      button.disabled = !enabled;
      button.setAttribute('aria-disabled', enabled ? 'false' : 'true');
    });
  }

  function startLandingPreview(){
    if(previewRunning || reduceMotion || body.classList.contains('landing-hidden')) return;
    if(!window.App || !App.graph || !App.canvas) return;
    previewRunning = true;
    body.classList.add('landing-preview-running');

    window.setTimeout(()=>{
      if(body.classList.contains('landing-hidden')) return;
      try{ window.dispatchEvent(new Event('resize')); }catch(_e){}
      try{
        if(typeof window.fitToScreen === 'function') window.fitToScreen({ silent:true });
        const ds = App.canvas && App.canvas.ds;
        if(ds && Array.isArray(ds.offset) && window.innerWidth >= 780){
          const scale = Math.max(.001, Number(ds.scale) || 1);
          ds.offset[0] += Math.min(210, window.innerWidth * .13) / scale;
        }
        if(App.canvas && typeof App.canvas.draw === 'function') App.canvas.draw(true, true);
      }catch(_e){}
      try{
        applyLandingPreviewSpeed();
        if(typeof window.startSimulation === 'function') window.startSimulation();
      }catch(err){
        previewRunning = false;
        body.classList.remove('landing-preview-running');
        restoreSimulationSpeed();
        console.warn('Landing live preview could not be started.', err);
      }
    }, 180);
  }

  function focusEditorChrome(){
    const firstFocus = document.getElementById('sidebarDragRail') || document.getElementById('btnStart');
    if(firstFocus && typeof firstFocus.focus === 'function'){
      try{ firstFocus.focus({ preventScroll:true }); }catch(_e){ firstFocus.focus(); }
    }
  }

  function revealApp(options){
    const opts = options || {};
    restoreSimulationSpeed();
    body.classList.add('landing-hidden');
    body.classList.remove('landing-choice-pending', 'landing-choice-ready', 'landing-preview-running');
    appRoot.setAttribute('aria-hidden', 'false');
    window.requestAnimationFrame(()=>{
      window.requestAnimationFrame(()=>{
        try{ window.dispatchEvent(new Event('resize')); }catch(_e){}
        if(opts.fit && typeof window.fitToScreen === 'function'){
          try{ window.fitToScreen({ silent:true }); }catch(_e){}
        }
        try{
          if(window.App && App.canvas && typeof App.canvas.draw === 'function'){
            App.canvas.draw(true, true);
          }
        }catch(_e){}
        try{
          if(window.App && App.timelineChart && typeof App.timelineChart.resize === 'function'){
            App.timelineChart.resize();
          }
        }catch(_e){}
      });
    });
  }

  if(skipLanding){
    revealApp();
    return;
  }

  appRoot.setAttribute('aria-hidden', 'true');
  body.classList.add('landing-choice-pending');
  setActionsEnabled(false);

  function isWorkspaceReady(){
    if(!window.App || !App.graph || !App.canvas) return false;
    if(typeof window.makeExample !== 'function' || typeof window.initGraph !== 'function') return false;
    if(!fileInput) return false;
    const revision = (typeof App.getGraphApplyRevision === 'function')
      ? App.getGraphApplyRevision()
      : (Number(App._graphApplyRevision) || 0);
    return revision > 0;
  }

  function markReady(){
    if(ready || startupFailed || !isWorkspaceReady()) return false;
    ready = true;
    progressTarget = 100;
    setProgress(100);
    body.classList.add('landing-choice-ready');
    body.classList.remove('landing-choice-pending');
    setStatus(
      'The live sample is ready',
      'Sample Line 2 is running behind this page.',
      'Live demo'
    );
    setActionsEnabled(true);
    startLandingPreview();
    return true;
  }

  function scheduleReadyPoll(){
    if(ready || startupFailed || body.classList.contains('landing-hidden')) return;
    if(markReady()) return;
    pollHandle = window.setTimeout(scheduleReadyPoll, 180);
  }

  function stopCurrentSimulation(){
    previewRunning = false;
    body.classList.remove('landing-preview-running');
    try{
      if(typeof window.stopSimulation === 'function') window.stopSimulation();
    }catch(_e){}
    restoreSimulationSpeed();
  }

  function markStarterGraphApplied(){
    const applyRevision = (typeof App.markGraphApplied === 'function')
      ? App.markGraphApplied()
      : ((App._graphApplyRevision = (Number(App._graphApplyRevision) || 0) + 1));
    try{
      window.dispatchEvent(new CustomEvent('factsim:graph-applied', {
        detail: { source: 'starter', applyRevision }
      }));
    }catch(_e){}
  }

  function createStarterGraph(){
    if(typeof App.bumpGraphLoadRevision === 'function') App.bumpGraphLoadRevision();
    stopCurrentSimulation();
    window.initGraph();

    const nodes = Array.isArray(App.graph && App.graph._nodes) ? App.graph._nodes : [];
    const source = nodes.find(node=>node?.properties?.role === 'source');
    const equipment = nodes.find((node)=> node && node.type === 'factory/basic' && node.properties.role === 'equipment');
    const sink = LiteGraph.createNode('factory/basic');
    if(sink){
      App.applyBasicTemplate?.(sink, 'sink');
    }
    if(!source || !equipment || !sink) throw new Error('Starter graph nodes could not be created');
    // New graphs start with an empty registry. Give this starter line a
    // normal editable recipe before capturing its reset and undo snapshots.
    if(!source.properties.source.entries.length){
      const types = App.entityModelForGraph(App.graph);
      const work = types.list()[0] || types.upsert({ name:'Work' });
      source.properties.source.entries.push({ typeId:work.typeId, count:1 });
    }
    sink.pos = [660, 180];
    if(typeof window.enforceNodeOverlayMinSize === 'function'){
      try{ window.enforceNodeOverlayMinSize(sink); }catch(_e){}
    }
    App.history.lock = true;
    try{
      App.graph.add(sink);
      equipment.connect(0, sink, 0);
    }finally{
      App.history.lock = false;
    }

    const exampleSelect = document.getElementById('exampleSelect');
    if(exampleSelect) exampleSelect.value = '';
    if(typeof window.resetHistory === 'function') window.resetHistory();
    if(typeof window.attachTimeline === 'function') window.attachTimeline();
    try{
      if(App.canvas && typeof App.canvas.deselectAllNodes === 'function') App.canvas.deselectAllNodes();
      if(App.canvas && typeof App.canvas.draw === 'function') App.canvas.draw(true, true);
    }catch(_e){}
    if(typeof App.captureInitialGraphState === 'function') App.captureInitialGraphState();
    markStarterGraphApplied();
  }

  async function openSample(){
    stopCurrentSimulation();
    const loaded = await Promise.resolve(window.makeExample('sample_line2'));
    if(loaded === false) throw new Error('Sample Line2 could not be loaded');
    const exampleSelect = document.getElementById('exampleSelect');
    if(exampleSelect) exampleSelect.value = 'sample_line2';
    revealApp();
    focusEditorChrome();
  }

  function openNewGraph(){
    createStarterGraph();
    revealApp({ fit:true });
    App.focusSidebarPanel?.('addNodePanel');
    focusEditorChrome();
  }

  document.getElementById('btnNewModel')?.addEventListener('click', ()=>{
    if(!window.confirm('Create a new model? Save your current model first if you want to keep it.')) return;
    try{
      App.selectWorkspaceTab?.('graph');
      openNewGraph();
    }catch(error){
      App.showToast?.(error.message);
    }
  });

  function openFilePicker(){
    if(!fileInput) throw new Error('File picker is unavailable');
    pendingFileOpen = true;
    setStatus(
      'Select a JSON file',
      'If you cancel the file picker, you will return to this screen.',
      'Choose File'
    );
    fileInput.click();
  }

  async function runAction(action){
    if(!ready || opening) return;
    pendingFileOpen = false;
    if(action === 'file'){
      try{ openFilePicker(); }catch(err){ handleActionError(err); }
      return;
    }
    opening = true;
    setActionsEnabled(false);
    setStatus(
      action === 'sample' ? 'Loading Sample Line 2...' : 'Creating a new graph...',
      'Preparing the initial workspace.',
      'Preparing'
    );
    try{
      if(action === 'sample') await openSample();
      else if(action === 'new') openNewGraph();
      else throw new Error('Unknown landing action');
    }catch(err){
      handleActionError(err);
    }
  }

  function handleActionError(err){
    console.error(err);
    opening = false;
    pendingFileOpen = false;
    setStatus(
      'Unable to start',
      (err && err.message) ? err.message : 'Please try again.',
      'Error'
    );
    setActionsEnabled(true);
    startLandingPreview();
  }

  function handleStartupError(err){
    if(ready || startupFailed || body.classList.contains('landing-hidden')) return;
    startupFailed = true;
    if(pollHandle) window.clearTimeout(pollHandle);
    setProgress(Math.min(96, Math.max(1, progress)));
    setStatus(
      'Unable to start the simulator',
      (err && err.message) ? err.message : 'Reload the page to retry with the latest application files.',
      'Startup error'
    );
    setActionsEnabled(false);
  }

  window.addEventListener('error', (event)=>{
    const fileName = String(event && event.filename || '');
    if(!event?.error || (fileName && !fileName.startsWith(window.location.origin))) return;
    handleStartupError(event.error);
  });
  window.addEventListener('unhandledrejection', (event)=>{
    const reason = event && event.reason;
    handleStartupError(reason instanceof Error ? reason : new Error(String(reason || 'Application initialization failed.')));
  });

  actionButtons.forEach((button)=>{
    button.addEventListener('click', ()=> runAction(String(button.dataset.landingAction || '')));
  });

  if(fileInput){
    fileInput.addEventListener('change', ()=>{
      if(!pendingFileOpen) return;
      if(!fileInput.files || !fileInput.files.length){
        pendingFileOpen = false;
        setStatus('The live sample is ready', 'Sample Line 2 is running behind this page.', 'Live demo');
        return;
      }
      opening = true;
      setActionsEnabled(false);
      setStatus('Opening JSON file...', 'Validating and loading the graph.', 'Loading');
    }, true);
    fileInput.addEventListener('cancel', ()=>{
      pendingFileOpen = false;
      setStatus('The live sample is ready', 'Sample Line 2 is running behind this page.', 'Live demo');
      setActionsEnabled(true);
    });
  }

  window.addEventListener('factsim:graph-applied', (event)=>{
    const source = String(event && event.detail && event.detail.source || '').toLowerCase();
    if(pendingFileOpen && source === 'file'){
      pendingFileOpen = false;
      revealApp();
      focusEditorChrome();
      return;
    }
    progressTarget = Math.max(progressTarget, 92);
    markReady();
  });

  window.addEventListener('factsim:file-load-failed', (event)=>{
    if(!pendingFileOpen || body.classList.contains('landing-hidden')) return;
    const message = event && event.detail && event.detail.message;
    handleActionError(new Error(message || 'The JSON file could not be loaded.'));
  });

  window.addEventListener('focus', ()=>{
    if(!pendingFileOpen || opening) return;
    window.setTimeout(()=>{
      if(!pendingFileOpen || opening) return;
      if(fileInput && fileInput.files && fileInput.files.length) return;
      pendingFileOpen = false;
      setStatus('The live sample is ready', 'Sample Line 2 is running behind this page.', 'Live demo');
      setActionsEnabled(true);
    }, 220);
  });

  document.addEventListener('readystatechange', ()=>{
    if(document.readyState === 'interactive') progressTarget = Math.max(progressTarget, 56);
    if(document.readyState === 'complete') progressTarget = Math.max(progressTarget, 84);
  });
  window.addEventListener('load', ()=>{
    progressTarget = Math.max(progressTarget, 92);
    markReady();
  });

  function tick(){
    if(ready || startupFailed || body.classList.contains('landing-hidden')) return;
    const gain = reduceMotion ? 0.42 : 0.14;
    const step = Math.max(reduceMotion ? 0.8 : 0.22, (progressTarget - progress) * gain);
    setProgress(Math.min(96, progress + step));
    window.requestAnimationFrame(tick);
  }

  setProgress(0);
  setStatus('Loading the live sample…', 'Preparing the model and simulation engine.', 'Starting');
  window.requestAnimationFrame(tick);
  scheduleReadyPoll();

  window.addEventListener('beforeunload', ()=>{
    if(pollHandle) window.clearTimeout(pollHandle);
  });
})();
