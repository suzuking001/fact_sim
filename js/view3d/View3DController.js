// UI / lifecycle boundary. Public methods also support future agent commands.
(function(root){
  'use strict';
  const App = root.App, view3d = root.FactSim3D;
  const gridSpacingKey = 'fact_sim_3d_grid_spacing';
  // The spacing uniform must be positive and representable as a shader float.
  const validGridSpacing = value => Math.fround(value) > 0 && Number.isFinite(Math.fround(value));
  class View3DController {
    constructor(){
      this.panel = document.getElementById('view3dPanel');
      this.canvas = document.getElementById('view3dCanvas');
      this.message = document.getElementById('view3dMessage');
      this.visible = false; this.viewer = null; this.pending = null; this.timer = null;
      this.listeners = new AbortController();
      const options = { signal:this.listeners.signal };
      document.getElementById('view3dLabels').addEventListener('change', event => {
        this.viewer?.labels.setEnabled(event.target.checked);
        this.viewer?.requestRender();
      }, options);
      document.getElementById('view3dConnections').addEventListener('change', event => {
        this.viewer?.connections.setEnabled(event.target.checked);
        this.viewer?.requestRender();
      }, options);
      const gridSpacing = document.getElementById('view3dGridSpacing');
      this.gridSpacing = Number(gridSpacing.defaultValue);
      try {
        const savedSpacing = Number(root.localStorage.getItem(gridSpacingKey));
        if(validGridSpacing(savedSpacing)) this.gridSpacing = savedSpacing;
      } catch(_error) {}
      gridSpacing.value = String(this.gridSpacing);
      gridSpacing.addEventListener('change', () => {
        const meters = gridSpacing.valueAsNumber;
        if(validGridSpacing(meters) && meters !== this.gridSpacing){
          this.gridSpacing = meters;
          this.viewer?.sceneManager.setGridSpacing(meters);
          this.viewer?.requestRender();
          try { root.localStorage.setItem(gridSpacingKey,String(meters)); } catch(_error) {}
        }
        gridSpacing.value = String(this.gridSpacing);
      }, options);
      document.getElementById('view3dRetry').addEventListener('click', () => this.show(), options);
      root.addEventListener('factsim:run-state-changed', () => {
        // Core dispatches this before completing its suppression / clock update.
        queueMicrotask(() => this.syncActivity(true));
      }, options);
      root.addEventListener('factsim:graph-applied', () => {
        App.factoryLayout3D.getData(); this.editor?.suspend();
        if(this.viewer) this.viewer.graphKey = null;
        this.syncActivity(true);
      }, options);
      root.addEventListener('factsim:factory3d-changed', () => this.syncActivity(true), options);
      document.addEventListener('visibilitychange', () => this.syncActivity(true), options);
      root.addEventListener('resize', () => this.resizeLayout(), options);
      root.addEventListener('pagehide', event => { if(event.persisted) this.hide(); else this.dispose(); }, options);
      root.addEventListener('pageshow', event => { if(event.persisted && document.body.classList.contains('view3d-active')) this.show(); }, options);
      this.bodyObserver = new MutationObserver(() => { this.resizeLayout(); this.syncActivity(); });
      this.bodyObserver.observe(document.body, { attributes:true, attributeFilter:['class'] });
      this.layoutObserver = new ResizeObserver(() => this.resizeLayout());
      for(const id of ['sidebar','timelineDock','mobileNav','tabletActionBar']) this.layoutObserver.observe(document.getElementById(id));
      this.resizeLayout();
    }
    resizeLayout(){
      if(this.disposed) return;
      const body = document.body, mobile = body.classList.contains('mobile-ui'), tablet = body.classList.contains('tablet-ui');
      const sidebar = document.getElementById('sidebar'), dock = document.getElementById('timelineDock');
      const nav = document.getElementById(mobile ? 'mobileNav' : 'tabletActionBar');
      // Read the actual dock and nav sizes so the canvas and shortcut hints stay aligned.
      const left = body.classList.contains('sidebar-hidden') || mobile || tablet ? 0 : sidebar.offsetLeft + sidebar.offsetWidth;
      const dockInset = body.classList.contains('timeline-hidden') ? 0 : root.innerHeight - dock.offsetTop;
      const bottom = mobile ? nav.offsetHeight : Math.max(dockInset, tablet ? nav.offsetHeight : 0);
      const rootStyle = this.panel.parentElement.style;
      const bottomInset = bottom + 'px';
      if(rootStyle.getPropertyValue('--workspace-canvas-bottom') !== bottomInset) rootStyle.setProperty('--workspace-canvas-bottom', bottomInset);
      const leftInset = left + 'px';
      if(this.panel.style.left !== leftInset) this.panel.style.left = leftInset;
      this.viewer?.resize();
    }
    shouldPause(){
      return !this.visible || document.hidden || !document.body.classList.contains('landing-hidden') ||
        (root.isSimRunning?.() && root.isFastestMode?.()) || App.isRenderSuppressed?.() ||
        (document.body.classList.contains('mobile-ui') &&
          (!document.body.classList.contains('timeline-hidden') || !document.body.classList.contains('sidebar-hidden')));
    }
    setView(view){
      const is3d = view === '3d';
      document.body.classList.toggle('view3d-active', is3d);
      this.panel.hidden = !is3d;
      document.getElementById('graph').setAttribute('aria-hidden', String(is3d));
      if(is3d){
        // A pending Graph placement already exists in the graph until cancelled.
        App.finishPlacement?.(false);
        this.show();
      }
      else { this.hide(); App.canvas?.setDirty?.(true, true); }
      App.syncMobileUiState?.();
    }
    initialize(){
      if(this.viewer) return Promise.resolve(this.viewer);
      if(this.pending) return this.pending;
      const viewer = new view3d.Viewer3D(this.canvas, {
        getState:() => App.getVisualizationState(), shouldPause:() => this.shouldPause(),
        isRunning:() => root.isSimRunning?.(),
        shouldRenderFrame:() => App.shouldRenderFrame('view3d'),
        onRender:now => App.recordRenderedFrame(now),
        onSelect:(id, additive) => { App.visualization.selectNode(id, additive); this.syncActivity(true); },
        onState:() => this.editor?.sync()
      });
      this.message.hidden = false; this.message.querySelector('p').textContent = 'Loading 3D viewer…';
      document.getElementById('view3dRetry').hidden = true;
      this.pending = viewer.initialize().then(() => {
        if(this.disposed){ viewer.dispose(); return null; }
        this.viewer = viewer; this.message.hidden = true;
        this.editor = new view3d.FactoryEditor3D(viewer, App.factoryLayout3D);
        viewer.labels.setEnabled(document.getElementById('view3dLabels').checked);
        viewer.connections.setEnabled(document.getElementById('view3dConnections').checked);
        viewer.sceneManager.setGridSpacing(this.gridSpacing);
        return viewer;
      }).catch(error => {
        this.editor?.dispose(); this.editor = null; this.viewer = null;
        viewer.dispose();
        if(!this.disposed){
          this.message.hidden = false; this.message.querySelector('p').textContent = '3D Viewer could not be initialized. ' + error.message;
          document.getElementById('view3dRetry').hidden = false;
        }
        return null;
      }).finally(() => { this.pending = null; });
      return this.pending;
    }
    async show(){
      if(this.disposed) return;
      this.visible = true;
      await this.initialize();
      if(!this.visible || this.disposed || !this.viewer) return;
      if(!this.timer) this.timer = setInterval(() => this.syncActivity(), 120);
      this.resizeLayout(); this.syncActivity(true);
    }
    hide(){ this.visible = false; clearInterval(this.timer); this.timer = null; this.editor?.setMode('view'); this.viewer?.stop(); }
    syncActivity(force = false){
      if(!this.visible || !this.viewer || this.disposed) return;
      if(this.shouldPause()){
        this.viewer.stop();
        if(force && !document.hidden){
          if(document.body.classList.contains('mobile-ui') && !root.isSimRunning?.()) this.viewer.update(App.getVisualizationState());
          else this.editor?.sync();
        }
        return;
      }
      if(!force && this.viewer.active && root.isSimRunning?.()) return;
      const graph = App.graph;
      const version = graph?._version;
      const selection = App.visualization.getSelection().join('|');
      const objectId = this.editor?.selectedObjectId;
      if(!force && this.viewer.active && this.graph === graph && this.graphVersion === version &&
        this.selection === selection && this.objectId === objectId &&
        this.viewer.state?.time === App.visualization.getSimulationTimeMs() / 1000) return;
      this.graph = graph;
      this.graphVersion = version;
      this.selection = selection;
      this.objectId = objectId;
      this.viewer.update(App.getVisualizationState());
      this.viewer.start();
    }
    fit(){ this.viewer?.fit(); }
    focusSelected(){
      if(!this.viewer) return;
      const id = this.editor?.selectedObjectId || App.visualization.getSelection()[0];
      if(id === undefined || !this.viewer.focus(id)) App.showToast('Select an object to focus');
    }
    dispose(){
      this.hide(); this.disposed = true; this.listeners.abort(); this.bodyObserver.disconnect(); this.layoutObserver.disconnect(); this.editor?.dispose(); this.viewer?.dispose(); this.viewer = null;
    }
  }
  view3d.View3DController = View3DController;
  App.view3d = new View3DController();
})(window);
