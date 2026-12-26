// Shared workspace controls, brand icons and contextual help.
(function(){
  'use strict';
  const App = window.App || (window.App = {});
  const paths = {
    example: '<path d="M5 3h10l4 4v14H5zM15 3v5h5M8 12h8M8 16h6"/><circle cx="8" cy="8" r="1.5"/>',
    flow: '<circle cx="4" cy="12" r="2.3"/><path d="M6 12c6 0 7-7 13-8M6 12c6 0 7 7 13 8M12 12c3 0 5-1 8-1"/><circle cx="20" cy="4" r="2"/><circle cx="20" cy="20" r="2"/><circle cx="21" cy="11" r="1.3"/>',
    add: '<circle cx="4" cy="12" r="2.3"/><path d="M6 12c5 0 6-7 12-7M6 12c5 0 6 7 12 7M17 10v6m-3-3h6"/><circle cx="19" cy="5" r="1.8"/><circle cx="19" cy="19" r="1.8"/>',
    group: '<circle cx="4" cy="7" r="2"/><circle cx="4" cy="17" r="2"/><path d="M6 7c4 0 4 5 8 5M6 17c4 0 4-5 8-5M16 6v12m4-12v12"/>',
    syncro: '<path d="M20 11a8 8 0 0 0-14.7-4.4L4 9M4 5v4h4M4 13a8 8 0 0 0 14.7 4.4L20 15M20 19v-4h-4"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><path d="M10.5 12h3"/>',
    image: '<path d="M4 6h16v14H4zM4 16c5 0 5-6 9-6 3 0 4 5 7 5"/><circle cx="8" cy="9" r="1.5"/><circle cx="4" cy="6" r="1.8"/>',
    types: '<circle cx="4" cy="12" r="2"/><path d="M6 12c4 0 4-6 8-6M6 12c4 0 4 6 8 6"/><circle cx="17" cy="6" r="3"/><path d="M14 15h6v6h-6z"/>',
    performance: '<circle cx="4" cy="17" r="2"/><path d="M6 17c6 0 5-10 12-10M10 20v-5m5 5v-8m5 8V4"/><circle cx="19" cy="6" r="2"/>',
    tools: '<circle cx="5" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 5c5 0 5 14 10 14M7 19c5 0 5-14 10-14"/>',
    folder: '<path d="M3 8V5h7l3 3h8v12H3zM4 15c5 0 6-4 11-4"/><circle cx="5" cy="15" r="1.7"/><circle cx="17" cy="11" r="1.7"/>',
    play: '<circle cx="4" cy="12" r="2"/><path d="M6 12h4M11 5l10 7-10 7z"/>',
    stop: '<circle cx="4" cy="12" r="2"/><path d="M6 12h4M11 6h10v12H11z"/>',
    pause: '<circle cx="4" cy="12" r="2"/><path d="M6 12h4M13 6v12m6-12v12"/>',
    reset: '<path d="M6 8a8 8 0 1 1-1 7M3 4v5h6"/><circle cx="5" cy="15" r="1.8"/>',
    newFile: '<path d="M14 3H5v18h14V8zM14 3v5h5M9 14h6m-3-3v6"/>',
    undo: '<path d="M8 5 3 10l5 5M3 10h10a7 7 0 0 1 7 7v1"/>',
    redo: '<path d="m16 5 5 5-5 5m5-5H11a7 7 0 0 0-7 7v1"/>',
    timeline: '<path d="M3 4v16h18M6 7h7v3H6zM10 14h10v3H10z"/>',
    compare: '<path d="M3 20h18M5 16V9h3v7zm6 0V4h3v12zm6 0v-5h3v5z"/>',
    keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.2M10 9h.2M14 9h.2M18 9h.2M6 12h.2M10 12h.2M14 12h.2M18 12h.2M8 15h8"/>',
    save: '<path d="M5 4h14v16H5zM9 4v5h6V4M9 20v-6h6v6"/><circle cx="12" cy="9" r="1.4"/>',
    share: '<circle cx="4" cy="12" r="2.2"/><circle cx="19" cy="5" r="2.2"/><circle cx="19" cy="19" r="2.2"/><path d="M6 12c5 0 6-7 11-7M6 12c5 0 6 7 11 7"/>',
    export: '<path d="M5 5v15h15M10 14c2-5 5-7 10-8M15 5h6v6"/><circle cx="10" cy="14" r="2"/>',
    details: '<path d="M7 5h14M7 12h14M7 19h14"/><circle cx="4" cy="5" r="1.5"/><circle cx="4" cy="12" r="1.5"/><circle cx="4" cy="19" r="1.5"/>',
    cube: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
    bot: '<rect x="4" y="7" width="16" height="13" rx="3"/><path d="M12 7V3M2 12v3m20-3v3m-13 2h6"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/>',
    view: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.3"/>',
    layout: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16m-9 0v10"/>',
    target: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/><circle cx="12" cy="12" r="2.5"/>',
    plug: '<path d="M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-12 0zm6 9v4"/>',
    route: '<path d="M5 7h10a3 3 0 0 1 0 6H9a2 2 0 0 0 0 4h10"/><circle cx="5" cy="7" r="2"/><circle cx="19" cy="17" r="2"/>',
    mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v4"/>',
    server: '<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/><path d="M11 7.5h5m-5 9h5"/><circle cx="7.5" cy="7.5" r="1"/><circle cx="7.5" cy="16.5" r="1"/>',
    settings: '<path d="M4 6h6m4 0h6m-8-2v4M4 12h10m4 0h2m-4-2v4M4 18h3m4 0h9M9 16v4"/>',
    gear: '<path d="M10 3h4l.6 2.4 2 .9 2.2-.9 2 3.5-1.7 1.7v2.8l1.7 1.7-2 3.5-2.2-.9-2 .9L14 21h-4l-.6-2.4-2-.9-2.2.9-2-3.5 1.7-1.7v-2.8L3.2 8.9l2-3.5 2.2.9 2-.9z"/><circle cx="12" cy="12" r="3"/>',
    attach: '<path d="m8 13 6.5-6.5a2 2 0 0 1 2.8 2.8l-8 8a3.5 3.5 0 1 1-5-5l9-9a5 5 0 0 1 7 7l-8 8"/>',
    send: '<path d="m3 4 18 8-18 8 4-8zM7 12h14"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 4v5m4-5v5"/>'
  };
  const panels = {
    controls: ['example', 'Choose a sample model.'],
    sharePanel: ['share', 'Copy a share link or export the model as HTML.'],
    entityTypesPanel: ['types', 'Define the items and resources that move through your model.'],
    groupPanel: ['group', 'Manage stop groups and synchronization groups.'],
    layoutPanel: ['layout', 'Arrange, align and resize nodes.'],
    backgroundPanel: ['image', 'Add a floor plan and align the model over it.'],
    advancedPanel: ['performance', 'Set the simulation engine and rendering frame rate.'],
    shortcutPanel: ['keyboard', 'Find shortcuts for editing and simulation.'],
    developerPanel: ['gear', 'Manage sample files, node definitions and engine tests.']
  };
  App.workspaceIconSvg = function(key){
    const name = panels[key]?.[0] || key;
    return '<svg xmlns="http://www.w3.org/2000/svg" class="workspaceIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (paths[name] || paths.flow) + '</svg>';
  };
  const iconUrl = (name)=> 'url("data:image/svg+xml,' + encodeURIComponent(App.workspaceIconSvg(name).replace(/currentColor/g, '#111').replace(/<circle /g, '<circle fill="#111" ')) + '")';
  function setWorkspaceIcon(element, name){
    element.classList.add('workspaceIconButton');
    element.style.setProperty('--workspace-icon', iconUrl(name));
  }
  App.applyWorkspaceIcons = function(container){
    container.querySelectorAll('[data-workspace-icon]').forEach(element => setWorkspaceIcon(element, element.dataset.workspaceIcon));
  };

  function init(){
    const sidebar = document.getElementById('sidebar');
    if(!sidebar) return;
    const tabs = Array.from(sidebar.querySelectorAll('#workspaceTabs [role="tab"]'));
    const aiButton = document.getElementById('workspaceTabAI');
    const aiPanel = document.getElementById('aiPanel');
    const fileGroup = document.getElementById('modelFileGroup');
    const contextMode = document.getElementById('aiContextMode');
    const contextTarget = document.getElementById('aiContextTarget');
    const nodeSettings = document.getElementById('selectedNodeSettings');
    const nodeName = document.getElementById('selectedNodeName');
    const nodeFields = document.getElementById('selectedNodeFields');
    let mode = 'graph';
    let selectedNode = null;
    let renderedFlow = null;
    let renderedTypes = '';
    const selection = ()=> Object.values(App.canvas?.selected_nodes || {});
    const updateAiContext = ()=>{
      if(aiPanel.hidden) return;
      const nodes = selection();
      const group = App.canvas?.selected_group;
      const t = text => App.i18n?.t(text) || text;
      const context = nodes.length === 1 ? (nodes[0].title || '#' + nodes[0].id)
        : nodes.length > 1 ? t('{count} selected nodes').replace('{count}', nodes.length)
        : group?.title || t('Entire model');
      if(contextTarget.textContent !== context){
        contextTarget.textContent = context;
        contextTarget.title = context;
      }
    };
    function updateNodeSettings(){
      if(mode !== 'graph' || !aiPanel.hidden) return;
      const nodes = selection();
      const node = nodes.length === 1 && nodes[0].graph === App.graph ? nodes[0] : null;
      if(node !== selectedNode){
        selectedNode = node;
        // Preserve the disclosure across undo/reset when the same node is recreated.
        if(!node || nodeName.dataset.nodeId !== String(node.id)) nodeSettings.open = false;
        nodeName.dataset.nodeId = node ? String(node.id) : '';
        nodeSettings.hidden = !node;
        nodeFields.replaceChildren();
      }
      if(!node) return;
      const name = node.title || '#' + node.id;
      if(nodeName.textContent !== name){
        nodeName.textContent = name;
        nodeName.title = name;
      }
      if(!nodeSettings.open) return;
      const flow = node.properties?.flow;
      const types = node.properties?.role === 'source'
        ? JSON.stringify(App.entityModelForGraph(node.graph).list().map(({typeId,name})=>[typeId,name])) : '';
      if(nodeFields.childElementCount && renderedFlow === flow && renderedTypes === types) return;
      if(nodeFields.contains(document.activeElement)) return;
      nodeFields.replaceChildren();
      App.renderBasicNodeSettings?.(node, nodeFields, ()=>{ renderedFlow = node.properties.flow; });
      const details = document.createElement('button');
      details.type = 'button';
      details.textContent = node.type === 'factory/basic' ? 'Flow details…' : 'Details';
      details.onclick = ()=>App.selectionInspector?.openNodeDetails(node, false);
      nodeFields.append(details);
      renderedFlow = flow;
      renderedTypes = types;
    }
    nodeSettings.addEventListener('toggle',updateNodeSettings);
    App.updateWorkspaceContext = ()=>{
      updateAiContext();
      updateNodeSettings();
    };
    window.addEventListener('factsim:languagechange', ()=>{
      updateAiContext();
      if(mode === '3d') App.view3d?.syncActivity(true);
    });
    App.selectWorkspaceTab = function(name){
      const showAi = name === 'ai';
      if(!showAi && !tabs.some(tab => tab.dataset.workspaceTab === name)) return;
      const previousMode = mode;
      if(!showAi) mode = name;
      aiButton.setAttribute('aria-pressed', String(showAi));
      aiPanel.hidden = !showAi;
      fileGroup.hidden = showAi;
      for(const tab of tabs){
        const active = tab.dataset.workspaceTab === mode;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        document.getElementById(tab.getAttribute('aria-controls')).hidden = showAi || !active;
      }
      if(mode !== previousMode){
        const saveHost = document.getElementById(mode === '3d' ? 'view3dDeveloperPanel' : 'modelExampleSaveHost');
        saveHost.append(document.getElementById('exampleSaveControls'));
        App.view3d?.setView(mode);
      }
      if(showAi){
        contextMode.textContent = mode === '3d' ? '3D View' : 'Model';
        updateAiContext();
      }
      else updateNodeSettings();
    };
    aiButton.addEventListener('click', ()=>App.selectWorkspaceTab(aiPanel.hidden ? 'ai' : mode));
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => App.selectWorkspaceTab(tab.dataset.workspaceTab));
      tab.addEventListener('keydown', event => {
        let next;
        switch(event.key){
          case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
          case 'ArrowRight': next = (index + 1) % tabs.length; break;
          case 'Home': next = 0; break;
          case 'End': next = tabs.length - 1; break;
          default: return;
        }
        event.preventDefault();
        const target = tabs[next];
        App.selectWorkspaceTab(target.dataset.workspaceTab);
        target.focus();
      });
    });
    const graphCanvas = document.getElementById('graph');
    const factoryCanvas = document.getElementById('view3dCanvas');
    window.addEventListener('keydown', event => {
      if(event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
      const key = event.key.toLowerCase();
      if(key !== 'f' && key !== 'h') return;
      const focus = key === 'f';
      const body = document.body;
      if(!body.classList.contains('landing-hidden')) return;
      const is3d = body.classList.contains('view3d-active');
      const canvas = is3d ? factoryCanvas : graphCanvas;
      const selectingEquipment = is3d && event.target.id === 'view3dEquipment';
      if(event.target !== canvas && event.target !== body && !selectingEquipment) return;
      event.preventDefault();
      if(is3d){
        if(focus) App.view3d.focusSelected();
        else App.view3d.fit();
      }else if(focus) App.focusGraphSelection();
      else fitToScreen({ silent:true });
    });
    const helpSource = (id, target)=>{
      const source = document.getElementById(id);
      const trigger = document.querySelector(target);
      if(!source || !trigger) return;
      source.classList.add('workspaceHelpSource');
      trigger.dataset.helpSource = id;
      trigger.removeAttribute('title');
    };
    helpSource('exampleIntroHint', '#exampleSelect');
    helpSource('simModeHint', '#simModeSelect');
    helpSource('bgLayoutEmptyState', '#bgLayoutLoadBtn');
    helpSource('overviewQuickTip', '#workspaceHelp');
    sidebar.querySelector('.sidebarMetaFooter')?.classList.add('workspaceHelpSource');
    for(const [id, [, description]] of Object.entries(panels)){
      const header = document.querySelector('#' + id + ' .panelHeader');
      if(!header) continue;
      header.dataset.help = description;
      // Summary values still update in ui.js; expose them in contextual help.
      const meta = header.querySelector('.panelHeaderMeta');
      if(meta) meta.setAttribute('aria-hidden', 'true');
    }
    const buttonIcons = {
      btnStart:'play', btnReset:'reset', btnAddNode:'add', btnAddGroup:'group', btnOpenNodeList:'details',
      btnSave:'save', btnLoad:'folder', btnShareUrl:'share', btnExportHtml:'export',
      bgLayoutLoadBtn:'image', btnBenchmark:'performance', btnEngineTest:'tools'
    };
    for(const [id, name] of Object.entries(buttonIcons)){
      const button = document.getElementById(id);
      if(button) setWorkspaceIcon(button, name);
    }
    App.applyWorkspaceIcons(sidebar);
    document.getElementById('btnStart')?.style.setProperty('--workspace-pause-icon', iconUrl('pause'));
    for(const id of ['btnAddNode', 'btnAddGroup']){
      const button = document.getElementById(id);
      if(button) button.dataset.help = id === 'btnAddGroup'
        ? 'Create a stop group, configure it, then place it on the canvas.'
        : 'Click to begin placing on the canvas. Press Esc to cancel.';
    }

    const tooltip = document.createElement('div');
    tooltip.id = 'workspaceTooltip';
    tooltip.setAttribute('role', 'tooltip');
    tooltip.hidden = true;
    document.body.appendChild(tooltip);
    let active = null;
    let hideTimer = null;
    let pinned = false;
    const getTrigger = (target)=> target instanceof Element ? target.closest('[data-help], [data-help-source]') : null;
    function hide(){
      clearTimeout(hideTimer);
      if(active){
        const ids = (active.getAttribute('aria-describedby') || '').split(/\s+/).filter((id)=>id && id !== tooltip.id);
        if(ids.length) active.setAttribute('aria-describedby', ids.join(' '));
        else active.removeAttribute('aria-describedby');
      }
      active = null;
      pinned = false;
      tooltip.hidden = true;
    }
    function show(trigger){
      clearTimeout(hideTimer);
      if(active !== trigger) hide();
      const source = document.getElementById(trigger.dataset.helpSource || '');
      const summary = trigger.querySelector('.panelHeaderMeta')?.textContent?.trim();
      const description = trigger.classList.contains('is-cancel')
        ? 'Click to cancel placement, or press Esc.' : trigger.dataset.help;
      const text = [description && (App.i18n?.t(description) || description), source?.textContent?.trim(), summary].filter(Boolean).join('\n\n');
      if(!text) return;
      tooltip.textContent = text;
      tooltip.hidden = false;
      active = trigger;
      const ids = new Set((trigger.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
      ids.add(tooltip.id);
      trigger.setAttribute('aria-describedby', [...ids].join(' '));
      const rect = trigger.getBoundingClientRect();
      const width = tooltip.offsetWidth;
      const height = tooltip.offsetHeight;
      const x = rect.right + width + 20 < window.innerWidth ? rect.right + 10 : Math.min(rect.left, window.innerWidth - width - 12);
      const y = rect.right + width + 20 < window.innerWidth ? rect.top : (rect.bottom + height + 20 < window.innerHeight ? rect.bottom + 8 : rect.top - height - 8);
      tooltip.style.left = Math.max(12, x) + 'px';
      tooltip.style.top = Math.max(12, Math.min(y, window.innerHeight - height - 12)) + 'px';
    }
    function scheduleHide(){
      if(!pinned) hideTimer = setTimeout(hide, 180);
    }
    document.addEventListener('pointerover', (event)=>{
      if(event.pointerType === 'touch') return;
      const trigger = getTrigger(event.target);
      if(trigger) show(trigger);
    });
    document.addEventListener('pointerout', (event)=>{
      const trigger = getTrigger(event.target);
      if(trigger && !trigger.contains(event.relatedTarget)) scheduleHide();
    });
    document.addEventListener('focusin', (event)=>{
      const trigger = getTrigger(event.target);
      if(trigger) show(trigger);
      else hide();
    });
    document.addEventListener('focusout', (event)=>{ if(getTrigger(event.target)) scheduleHide(); });
    tooltip.addEventListener('pointerenter', ()=>clearTimeout(hideTimer));
    tooltip.addEventListener('pointerleave', scheduleHide);
    document.addEventListener('keydown', (event)=>{ if(event.key === 'Escape') hide(); });
    document.addEventListener('pointerdown', (event)=>{
      if(active && !active.contains(event.target) && !tooltip.contains(event.target)) hide();
    });
    document.getElementById('workspaceHelp')?.addEventListener('click', (event)=>{
      if(pinned) hide();
      else { show(event.currentTarget); pinned = true; }
    });
    window.addEventListener('resize', hide);
    document.addEventListener('scroll', (event)=>{ if(event.target !== tooltip) hide(); }, true);
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once:true });
  else init();
})();
