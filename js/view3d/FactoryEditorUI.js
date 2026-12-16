(function(root){
  'use strict';
  const App = root.App, world = root.FactSim3D;
  const axes = ['x','y','z'];
  class FactoryEditorUI {
    constructor(editor){
      this.editor = editor; this.store = editor.store; this.listeners = new AbortController(); this.formSignature = '';
      this.editButton = document.createElement('button');
      this.editButton.type = 'button';
      this.editButton.className = 'workspaceSectionHeading';
      this.editButton.dataset.worldMode = 'edit';
      this.editButton.dataset.workspaceIcon = 'layout';
      this.editButton.textContent = 'Edit Layout';
      this.editButton.setAttribute('aria-controls', 'factory3dEditor');
      this.panel = document.createElement('aside'); this.panel.id = 'factory3dEditor'; this.panel.hidden = true;
      this.panel.setAttribute('aria-label', 'Factory layout editor');
      const vectors = (prefix, title) => `<fieldset><legend>${title}</legend><div class="factory3d-vector">${axes.map(axis => `<label>${axis.toUpperCase()}<input type="number" step="any" data-vector="${prefix}" data-axis="${axis}" aria-label="${title} ${axis.toUpperCase()}"></label>`).join('')}</div></fieldset>`;
      this.panel.innerHTML = `
        <div class="factory3d-tools factory3d-toolbar"><button type="button" data-tool="move">Move</button><button type="button" data-tool="rotate">Rotate</button><button type="button" data-tool="scale">Scale</button><button type="button" data-action="undo" aria-label="Undo" title="Ctrl+Z">↶</button><button type="button" data-action="redo" aria-label="Redo" title="Ctrl+Y">↷</button></div>
        <div class="factory3d-options"><label>Grid (m)<select data-setting="snap"><option value="0">Off</option><option value="0.1">0.1</option><option value="0.25">0.25</option><option value="0.5">0.5</option><option value="1">1</option></select></label><label>Angle<select data-setting="rotationSnap"><option value="0">Free</option><option>15</option><option>30</option><option>45</option><option>90</option></select></label></div>
        <details open><summary class="workspaceSectionHeading" data-workspace-icon="folder">Equipment Library</summary>
          <label>Equipment<select data-field="library"></select></label><button type="button" data-action="place">Place on ground</button>
          <label>Existing node<select data-field="node"></select></label><button type="button" data-action="from-node">Create / select 3D object</button>
          <p class="factory3d-hint" data-placement-hint hidden>Click the ground to place · Esc to cancel</p>
        </details>
        <details data-object-section open><summary class="workspaceSectionHeading" data-workspace-icon="target">Selected object</summary><p data-selection-label>Select equipment to edit.</p>
          <form data-object-form hidden>
            <label>Name<input data-field="name" maxlength="120"></label>
            <label>Equipment type<select data-field="equipmentType"></select></label>
            <label>Equipment animation<select data-field="animation"><option value="robot">Multi-joint robot</option><option value="none">None</option></select></label>
            <label>Bind to node<select data-field="binding"></select></label>
            <label>Model key<input data-field="model" list="factory3dModels" placeholder="Primitive"><datalist id="factory3dModels"></datalist></label>
            ${vectors('position','Position (m)','0.1')}${vectors('rotation','Rotation (°)','1')}${vectors('scale','Scale','0.1')}
            <button type="submit">Apply transform / binding</button>
          </form>
          <div class="factory3d-tools"><button type="button" data-action="duplicate">Duplicate</button><button type="button" data-action="delete">Delete 3D</button><button type="button" data-action="focus">Focus</button></div>
        </details>
        <details data-port-section><summary class="workspaceSectionHeading" data-workspace-icon="plug">Local ports</summary><form data-port-form>
          <label>Port<select data-field="port"></select></label>${vectors('port','Local position (m)','0.1')}<button type="submit">Apply port</button>
        </form></details>
        <details open><summary class="workspaceSectionHeading" data-workspace-icon="route">Physical route</summary><label>Connection<select data-field="connection"></select></label>
          <label>Transport<select data-field="transport"><option value="agv">AGV</option><option value="direct">Work only</option></select></label>
          <div class="factory3d-tools"><button type="button" data-action="add-point">Add point</button><button type="button" data-action="remove-point">Delete point</button><button type="button" data-action="straight">Straight</button></div>
          <p class="factory3d-hint" data-route-hint hidden>Click the ground to add a waypoint.</p>
          <form data-route-form hidden><label>Waypoint<select data-field="waypoint"></select></label>${vectors('waypoint','World position (m)','0.1')}<button type="submit">Apply point</button></form>
        </details>
        <p class="factory3d-hint">Drag with the left button to move equipment<br>WASD: camera · Shift: faster · Q/E: rotate<br>Ctrl+D: duplicate · Delete: 3D only · F: focus</p>`;
      const host = document.getElementById('factory3dEditorHost');
      host.append(this.editButton, this.panel);
      App.applyWorkspaceIcons?.(host);
      for(const name of ['library','equipmentType']) this.library(this.field(name));
      const options = { signal:this.listeners.signal };
      this.editButton.addEventListener('click', () => editor.setMode(editor.mode === 'edit' ? 'view' : 'edit'), options);
      this.panel.addEventListener('click', event => {
        const tool = event.target.dataset.tool; if(tool) editor.setTool(tool);
        const action = event.target.dataset.action; if(!action || !editor.editable()) return;
        try{ this.action(action); }catch(error){ App.showToast(error.message); }
        editor.sync();
      }, options);
      this.panel.addEventListener('change', event => {
        const target = event.target;
        if(target.dataset.setting) this.store.change(data => { data.settings[target.dataset.setting] = Number(target.value); });
        if(target === this.field('connection')){
          editor.selectedObjectId = null; editor.routes.select(target.value ? Number(target.value) : null); editor.sync();
        }
        if(target === this.field('waypoint')){ editor.routes.selectedPoint = Number(target.value); this.formSignature = ''; editor.sync(); }
        if(target === this.field('port')) this.loadPort();
        if(target === this.field('equipmentType')){
          const object = this.store.object(editor.selectedObjectId);
          if(object && this.field('animation').value === world.defaultEquipmentAnimation(object.equipmentType)) this.field('animation').value = world.defaultEquipmentAnimation(target.value);
        }
        if(target === this.field('transport') && editor.routes.connectionId !== null) this.store.setTransport(editor.routes.connectionId,target.value);
      }, options);
      this.panel.querySelector('[data-object-form]').addEventListener('submit', event => {
        event.preventDefault(); if(!editor.editable()) return;
        const object = this.store.object(editor.selectedObjectId); if(!object) return;
        try{
          const patch = { name:this.field('name').value, equipmentType:this.field('equipmentType').value, model:this.field('model').value.trim(),
            animation:{ ...object.animation, type:this.field('animation').value },
            position:this.readVector('position'), rotation:this.readVector('rotation'), scale:this.readVector('scale') };
          this.store.change(() => {
            Object.assign(object, this.store.normalize({ ...object, ...patch }));
            this.store.bindInternal(object.id, this.field('binding').value ? Number(this.field('binding').value) : null);
          }); editor.select(object.id);
        }catch(error){ App.showToast(error.message); }
      }, options);
      this.panel.querySelector('[data-port-form]').addEventListener('submit', event => {
        event.preventDefault(); const object = this.store.object(editor.selectedObjectId); if(!object || !editor.editable()) return;
        this.store.update(object.id, { ports:{ ...object.ports, [this.field('port').value]:this.readVector('port') } }); editor.sync();
      }, options);
      this.panel.querySelector('[data-route-form]').addEventListener('submit', event => {
        event.preventDefault(); if(editor.editable()) editor.routes.updatePoint(this.readVector('waypoint'));
      }, options);
      this.refresh();
    }
    field(name){ return this.panel.querySelector('[data-field="' + name + '"]'); }
    library(select){
      const groups = new Map();
      for(const [type, [label, category]] of Object.entries(world.equipmentLibrary)){
        if(!groups.has(category)){ const group = document.createElement('optgroup'); group.label = category; select.append(group); groups.set(category, group); }
        groups.get(category).append(new Option(label, type));
      }
    }
    options(select, rows){
      const signature = JSON.stringify(rows); if(select.dataset.signature === signature) return;
      const value = select.value; select.replaceChildren(...rows.map(([value,label]) => new Option(label, String(value))));
      select.dataset.signature = signature; if(rows.some(row => String(row[0]) === value)) select.value = value;
    }
    readVector(name){ return Object.fromEntries(axes.map(axis => [axis, Number(this.panel.querySelector(`[data-vector="${name}"][data-axis="${axis}"]`).value)])); }
    writeVector(name, vector){ axes.forEach(axis => { this.panel.querySelector(`[data-vector="${name}"][data-axis="${axis}"]`).value = Number(vector?.[axis] || 0).toFixed(3).replace(/\.?0+$/, '') || '0'; }); }
    loadPort(){
      const object = this.store.object(this.editor.selectedObjectId), name = this.field('port').value;
      const node = object && object.nodeId !== null ? App.graph.getNodeById(object.nodeId) : null;
      const input = name === 'input' || node?.inputs?.some(port => (port.portId || port.name) === name);
      const port = object?.ports[name] || object?.ports[input ? 'input' : 'output'];
      this.writeVector('port', port || { x:0,y:0,z:0 });
    }
    action(action){
      const editor = this.editor, routes = editor.routes;
      if(action === 'place'){
        if(editor.beginPlacement(this.field('library').value)) this.focusCanvas();
      }
      if(action === 'from-node') editor.select(this.store.createForNode(Number(this.field('node').value)));
      if(action === 'undo') this.store.undo(); if(action === 'redo') this.store.redo();
      if(action === 'duplicate') editor.select(this.store.duplicate(editor.selectedObjectId));
      if(action === 'delete') this.store.remove(editor.selectedObjectId);
      if(action === 'focus') editor.viewer.focus(editor.selectedObjectId);
      if(action === 'add-point'){
        routes.add();
        if(routes.adding) this.focusCanvas();
      }
      if(action === 'remove-point') routes.removeSelectedPoint();
      if(action === 'straight' && routes.connectionId !== null) this.store.setRoute(routes.connectionId, []);
    }
    focusCanvas(){
      if(document.body.classList.contains('mobile-ui')) App.setMobileUiPanel?.('canvas');
      this.editor.viewer.canvas.focus({ preventScroll:true });
    }
    refresh(){
      const editor = this.editor, running = !this.store.canEdit(), object = this.store.object(editor.selectedObjectId);
      this.editButton.disabled = running;
      this.editButton.setAttribute('aria-expanded', String(editor.mode === 'edit'));
      this.panel.hidden = editor.mode !== 'edit'; if(this.panel.hidden) return;
      this.panel.querySelectorAll('[data-tool]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tool === editor.tool)));
      this.panel.querySelector('[data-action="undo"]').disabled = !this.store.undoStack.length;
      this.panel.querySelector('[data-action="redo"]').disabled = !this.store.redoStack.length;
      this.panel.querySelector('[data-placement-hint]').hidden = !editor.placement;
      this.panel.querySelector('[data-route-hint]').hidden = !editor.routes.adding;
      for(const key of ['snap','rotationSnap']) this.panel.querySelector(`[data-setting="${key}"]`).value = String(this.store.getData().settings[key] || 0);
      const nodes = (App.graph?._nodes || []).map(node => [node.id, node.id + ': ' + node.title]);
      this.options(this.field('node'), nodes); this.options(this.field('binding'), [['','Unbound decoration'], ...nodes]);
      const connections = editor.viewer.state?.connections || [];
      this.options(this.field('connection'), [['','Select connection'], ...connections.map(connection => [connection.id, `${connection.id}: ${App.graph.getNodeById(connection.from)?.title} → ${App.graph.getNodeById(connection.to)?.title}`])]);
      this.field('connection').value = editor.routes.connectionId ?? '';
      this.field('transport').disabled = editor.routes.connectionId === null;
      this.field('transport').value = connections.find(connection => String(connection.id) === String(editor.routes.connectionId))?.transport || 'agv';
      this.panel.querySelector('[data-object-form]').hidden = !object;
      this.panel.querySelector('[data-port-section]').hidden = !object;
      this.panel.querySelector('[data-selection-label]').textContent = object ? `${object.id} · ${object.nodeId === null ? 'Decoration' : 'Node ' + object.nodeId}` : 'Select equipment to edit.';
      for(const name of ['duplicate','delete','focus']) this.panel.querySelector(`[data-action="${name}"]`).disabled = !object;
      const points = editor.routes.points(), index = editor.routes.selectedPoint;
      this.options(this.field('waypoint'), points.map((_, index) => [index,'Point ' + (index + 1)]));
      this.field('waypoint').value = String(index);
      this.panel.querySelector('[data-route-form]').hidden = !points.length;
      this.panel.querySelector('[data-action="add-point"]').disabled = editor.routes.connectionId === null;
      this.panel.querySelector('[data-action="straight"]').disabled = editor.routes.connectionId === null;
      this.panel.querySelector('[data-action="remove-point"]').disabled = index < 0;
      // Keep typed values intact while a field is being edited.
      if(this.panel.contains(document.activeElement) && document.activeElement.matches('input')) return;
      const signature = JSON.stringify([object, editor.routes.connectionId, index, points]);
      if(signature === this.formSignature) return;
      this.formSignature = signature;
      if(object){
        for(const name of ['name','equipmentType','model']) this.field(name).value = object[name] || '';
        this.field('binding').value = object.nodeId ?? '';
        this.field('animation').value = object.animation.type;
        for(const name of ['position','rotation','scale']) this.writeVector(name, object[name]);
        const node = object.nodeId === null ? null : App.graph.getNodeById(object.nodeId);
        const ports = [...new Set(['input','output', ...Object.keys(object.ports), ...(node?.inputs || []).map(port => port.portId || port.name), ...(node?.outputs || []).map(port => port.portId || port.name)])].filter(Boolean);
        this.options(this.field('port'), ports.map(name => [name,name])); this.loadPort();
        this.panel.querySelector('#factory3dModels').replaceChildren(...[...world.models.models.keys()].map(key => new Option(key,key)));
      }
      if(points[index]) this.writeVector('waypoint', points[index]);
    }
    dispose(){ this.listeners.abort(); this.panel.remove(); this.editButton.remove(); }
  }
  world.FactoryEditorUI = FactoryEditorUI;
})(window);
