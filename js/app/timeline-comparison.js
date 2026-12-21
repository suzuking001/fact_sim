// Read a snapshot of the existing timing records when the comparison opens.
(function(){
  'use strict';
  const App = window.App;
  const t = text => App.i18n?.t(text) || text;

  App.installTimelineComparison = function(chart, panel){
    const dialog = panel?.querySelector('#timelineComparison');
    if(!dialog) return null;
    const tableBody = dialog.querySelector('#timelineComparisonRows');
    const range = dialog.querySelector('#timelineComparisonRange');
    const headers = [...dialog.querySelectorAll('button[data-sort]')];
    const numericColumns = headers.slice(1).map(button=>button.dataset.sort);
    let collation;
    let snapshot;
    let sortKey = 'wait';
    let ascending = false;

    const nameOf = ({node}) => String(node.title || node.id);
    function compareRows(left, right){
      if(sortKey !== 'name'){
        const a = left[sortKey];
        const b = right[sortKey];
        if(a === null && b !== null) return 1;
        if(b === null && a !== null) return -1;
        if(a !== b) return (a - b) * (ascending ? 1 : -1);
      }
      const byName = collation.compare(nameOf(left), nameOf(right));
      return (sortKey === 'name' && !ascending ? -byName : byName)
        || collation.compare(String(left.node.id), String(right.node.id));
    }

    function showEquipment(node){
      if(chart.graph?.getNodeById(node.id) !== node){
        renderSnapshot();
        App.showToast?.('Equipment changed. The comparison has been refreshed.');
        return;
      }
      if(App.placement?.active) App.finishPlacement?.(false);
      if(!App.visualization?.selectNode(node.id)) return;
      dialog.close();
      const body = document.body;
      if(body.classList.contains('mobile-ui')) App.setMobileUiPanel?.('canvas');
      if(body.classList.contains('view3d-active')){
        App.view3d?.syncActivity(true);
        App.view3d?.viewer?.focus(node.id);
      }else{
        App.focusGraphSelection?.();
      }
    }

    function buildRow(row, doc){
      const tr = doc.createElement('tr');
      const name = tr.appendChild(doc.createElement('th'));
      name.scope = 'row';
      const button = name.appendChild(doc.createElement('button'));
      button.type = 'button';
      button.dataset.equipmentId = row.node.id;
      button.title = nameOf(row);
      if(chart.selectedNodeId === row.node.id) button.setAttribute('aria-current','true');
      const label = button.appendChild(doc.createElement('span'));
      label.dataset.i18nIgnore = '';
      label.textContent = nameOf(row);
      const id = button.appendChild(doc.createElement('small'));
      id.textContent = '#' + row.node.id;
      button.addEventListener('click', ()=>showEquipment(row.node));
      for(const key of numericColumns){
        const value = row[key];
        const cell = tr.appendChild(doc.createElement('td'));
        if(key === 'other') cell.dataset.optionalDuration = '';
        cell.textContent = value === null ? '—' : value.toFixed(1) + (key === 'utilization' ? '%' : '');
      }
      return tr;
    }

    function render(){
      const doc = dialog.ownerDocument;
      collation = new Intl.Collator(App.i18n?.language, { numeric:true, sensitivity:'base' });
      const hasOther = snapshot.rows.some(row=>row.other > 0);
      if(!hasOther && sortKey === 'other'){
        sortKey = 'wait';
        ascending = false;
      }
      dialog.classList.toggle('shows-other-duration', hasOther);
      range.textContent = snapshot.start.toFixed(1) + '–' + snapshot.end.toFixed(1) + ' s';
      const fragment = doc.createDocumentFragment();
      const rows = snapshot.rows.slice().sort(compareRows);
      for(const row of rows) fragment.append(buildRow(row, doc));
      if(!rows.length){
        const cell = fragment.appendChild(doc.createElement('tr')).appendChild(doc.createElement('td'));
        cell.colSpan = headers.length - (hasOther ? 0 : 1);
        cell.className = 'timelineComparisonEmpty';
        cell.textContent = 'Run the model to record equipment states.';
      }
      tableBody.replaceChildren(fragment);
      for(const button of headers){
        const th = button.parentElement;
        if(button.dataset.sort === sortKey) th.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
        else th.removeAttribute('aria-sort');
      }
    }

    function renderSnapshot(){
      snapshot = chart.equipmentComparison();
      render();
    }

    for(const button of headers){
      button.addEventListener('click', ()=>{
        const key = button.dataset.sort;
        ascending = key === sortKey ? !ascending : key === 'name';
        sortKey = key;
        render();
      });
    }
    dialog.querySelector('#timelineComparisonRefresh').addEventListener('click', renderSnapshot);
    window.addEventListener('factsim:graph-applied', ()=>{
      if(dialog.open) renderSnapshot();
    });
    return ()=>{
      renderSnapshot();
      try{ dialog.ownerDocument.defaultView.focus(); }catch(_e){}
      if(!dialog.open) dialog.showModal();
    };
  };
})();
