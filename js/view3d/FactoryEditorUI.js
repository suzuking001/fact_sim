(function(root){
  'use strict';
  const world = root.FactSim3D;
  class FactoryEditorUI {
    constructor(editor){
      this.editor = editor;
      const host = document.getElementById('factory3dEditorHost');
      this.equipment = host.querySelector('#view3dEquipment');
      this.animation = host.querySelector('#view3dAnimation');
      this.agvHint = host.querySelector('#view3dAgvHint');
      this.inputHint = host.querySelector('#view3dInputHint');
      this.move = host.querySelector('#view3dMove');
      this.panel = host.querySelector('#factory3dEditor');
      this.history = host.querySelector('#view3dHistory');
      this.runHint = host.querySelector('#view3dRunHint');
      this.coordinates = host.querySelectorAll('[data-coordinate]');
      this.turns = host.querySelectorAll('[data-turn]');
      this.undo = host.querySelector('[data-action="undo"]');
      this.redo = host.querySelector('[data-action="redo"]');
      const options = { signal:editor.listeners.signal };
      const selected = () => editor.store.object(editor.selectedObjectId);
      this.equipment.addEventListener('change', () => {
        editor.select(this.equipment.value);
      }, options);
      this.animation.addEventListener('change', () => {
        const object = selected();
        if(!object || !editor.store.canEdit()) return;
        // Legacy carriers used "none" for the arm while still drawing an AGV.
        const type = this.animation.value === 'none' && world.isLegacyCarrier(object) ? 'static' : this.animation.value;
        editor.store.update(object.id, { animation:{ ...object.animation, type } });
      }, options);
      this.move.addEventListener('click', () => editor.setMode(editor.editable() ? 'view' : 'edit'), options);
      this.undo.addEventListener('click', () => editor.store.undo(), options);
      this.redo.addEventListener('click', () => editor.store.redo(), options);
      for(const button of this.turns){
        button.addEventListener('click', () => {
          const object = selected();
          if(object && editor.editable()) this.rotate(object,object.rotation.y + Number(button.dataset.turn));
        }, options);
      }
      for(const input of this.coordinates){
        input.addEventListener('change', () => {
          const object = selected(), key = input.dataset.coordinate, value = input.valueAsNumber;
          if(!object || !editor.editable() || !Number.isFinite(value)){ this.refresh(); return; }
          if(key === 'angle') this.rotate(object,value);
          else editor.store.update(object.id,{ position:{ ...object.position, [key]:value } });
        }, options);
      }
    }
    rotate(object, y){
      this.editor.store.update(object.id,{ rotation:{ ...object.rotation, y } });
    }
    refresh(){
      const { editor } = this, { store, viewer } = editor;
      const locked = !store.canEdit(), editing = editor.editable();
      if(locked && this.locked && this.selectedId === editor.selectedObjectId && this.layout === store.data) return;
      this.locked = locked;
      this.selectedId = editor.selectedObjectId;
      this.layout = store.data;
      const nodes = viewer.state?.nodes || [];
      const listKey = JSON.stringify(nodes.map(node => [node.id,node.name,node.nodeId]));
      if(listKey !== this.listKey){
        this.listKey = listKey;
        const options = nodes.map(node => {
          const label = node.nodeId == null ? node.name : node.name + '  #' + node.nodeId;
          const option = new Option(label, node.id);
          option.dataset.i18nIgnore = '';
          return option;
        });
        this.equipment.replaceChildren(this.equipment.options[0], ...options);
      }
      const object = store.object(editor.selectedObjectId);
      this.equipment.disabled = !nodes.length;
      this.equipment.value = object?.id || '';
      this.animation.disabled = locked || !object;
      const inbound = object && viewer.state.connections.find(link => String(link.to) === String(object.nodeId));
      this.animation.value = object ? world.animationChoice(object,inbound) : '';
      this.inputHint.hidden = !!inbound || !object || !world.isCarrier(object);
      this.agvHint.hidden = !inbound || this.animation.value !== 'agv';
      this.move.disabled = locked || !nodes.length;
      this.move.setAttribute('aria-expanded',String(editing));
      this.move.firstElementChild.hidden = editing;
      this.move.lastElementChild.hidden = !editing;
      this.panel.hidden = !editing;
      this.runHint.hidden = !locked;
      this.history.hidden = !nodes.length || locked || (!store.undoStack.length && !store.redoStack.length);
      this.undo.disabled = !store.undoStack.length;
      this.redo.disabled = !store.redoStack.length;
      for(const button of this.turns) button.disabled = !object;
      for(const input of this.coordinates){
        const key = input.dataset.coordinate;
        input.disabled = !object;
        if(input === document.activeElement && input.value !== '' && this.coordinateId === object?.id) continue;
        input.value = object ? Number((key === 'angle' ? object.rotation.y : object.position[key]).toFixed(4)) : '';
      }
      this.coordinateId = object?.id;
      document.querySelector('[data-view-pan]').hidden = editing;
      document.querySelector('[data-edit-pan]').hidden = !editing;
    }
  }
  world.FactoryEditorUI = FactoryEditorUI;
})(window);
