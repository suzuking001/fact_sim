// Presentation-only localization. Graph keys, field values and user content stay unchanged.
(function(root){
  'use strict';
  const App = root.App || (root.App = {});
  const storageKey = 'fact-sim.language';
  function browserLanguage(){
    const preferred = root.navigator?.languages;
    const candidates = preferred?.length ? preferred : [root.navigator?.language];
    for(const locale of candidates){
      const base = String(locale || '').toLowerCase().split(/[-_]/)[0];
      if(base === 'ja' || base === 'en') return base;
    }
    return 'ja';
  }
  function initialLanguage(){
    try {
      const saved = root.localStorage.getItem(storageKey);
      if(saved === 'ja' || saved === 'en') return saved;
    } catch(_e) {}
    return browserLanguage();
  }
  // Automatic choices stay unsaved; only a manual selection overrides browser preferences.
  let language = initialLanguage();
  const entries = [
    ...(root.FactSimTranslations || []),
    ['Invalid equipment or connection data. Check the saved model and try again.', '設備または接続のデータが壊れています。保存したモデルを確認してください。'],
    ['Unsupported file format. Open a Flow v2 file. The current graph has not been changed.', 'Flow v2形式のモデルを開いてください。現在のモデルは変更されていません。'],
    ['Unsupported node format. All equipment must use Flow v2.', 'すべての設備がFlow v2形式のモデルを開いてください。'],
    ['Place the node or press Esc before saving.', '配置を確定するか、Escで取り消してから保存してください。'],
    ['JSON download started', 'JSONのダウンロードを開始しました'],
    ['Check the file location and try again.', 'ファイルの保存場所を確認し、もう一度開いてください。'],
    ['Check that the file contains valid JSON.', 'JSONの形式を確認してください。']
  ];
  const normalize = value=>value.trim().replace(/\s+/g, ' ');
  const japanese = new Map(entries.map(([en, ja])=>[normalize(en), ja]));
  const english = new Map(entries.map(([en, ja])=>[normalize(ja), normalize(en)]));
  const texts = new WeakMap(), attributes = new WeakMap();
  const attributeNames = ['title', 'placeholder', 'aria-label', 'data-help', 'data-details-help', 'label'];
  const excluded = 'script,style,pre,code,textarea,[contenteditable],.license,[data-i18n-ignore],.aiMessageBody:not([data-i18n-ui]),#nodeDetailsTitleId,.nodePropsTitle,.col-connected,.nodePropsPropSummary,.syncroGroupName,.entityTypeSummary strong,.stopGroupSummary strong,.selectionInspectorTitle,.flowNodeTitle,.flowNodeId,.factNodeMenuTitle';
  const documents = new Set();
  const titles = new WeakMap();
  const dialogWindows = new WeakSet();
  const patterns = [
    [/^(\d+) rows$/, n=>`${n}行`, /^(\d+)行$/, n=>`${n} rows`],
    [/^Length: (\d+)$/, n=>`長さ: ${n}`, /^長さ: (\d+)$/, n=>`Length: ${n}`],
    [/^Loading (\d+)%$/, n=>`読み込み中 ${n}%`, /^読み込み中 (\d+)%$/, n=>`Loading ${n}%`],
    [/^Reference stop rate: ([\d.]+)%$/, n=>`参考停止率: ${n}%`, /^参考停止率: ([\d.]+)%$/, n=>`Reference stop rate: ${n}%`],
    [/^Point (\d+)$/, n=>`経由点 ${n}`, /^経由点 (\d+)$/, n=>`Point ${n}`],
    [/^Completed (\d+)$/, n=>`完了数 ${n}`, /^完了数 (\d+)$/, n=>`Completed ${n}`],
    [/^Cycle ([\d.]+) s$/, n=>`サイクル ${n} 秒`, /^サイクル ([\d.]+) 秒$/, n=>`Cycle ${n} s`],
    [/^(.*) Sensor performance$/, name=>`${name} センサーの測定結果`, /^(.*) センサーの測定結果$/, name=>`${name} Sensor performance`],
    [/^Node #(\d+) · live Cycle Time \/ TPH$/, n=>`ノード #${n} · CT / 時間当たり生産量`, /^ノード #(\d+) · CT \/ 時間当たり生産量$/, n=>`Node #${n} · live Cycle Time / TPH`],
    [/^(Timeline|Node list|Details) - FACT_SIM$/, title=>`${t(title)} - FACT_SIM`, /^(タイミングチャート|ノード一覧|詳細) - FACT_SIM$/, title=>`${t(title)} - FACT_SIM`],
    [/^(\d+) groups?$/, n=>`${n}グループ`, /^(\d+)グループ$/, n=>`${n} groups`],
    [/^capacity (\d+)$/, n=>`容量 ${n}`, /^容量 (\d+)$/, n=>`capacity ${n}`],
    [/^(.*) · (Running|Stopped|Ready)$/, (name,state)=>`${t(name)} · ${t(state)}`, /^(.*) · (実行中|停止中|準備完了)$/, (name,state)=>`${t(name)} · ${t(state)}`],
    [/^(.*) · (fast|standard|reasoning)$/, (name,kind)=>`${name} · ${t(kind)}`, /^(.*) · (高速|標準|推論)$/, (name,kind)=>`${name} · ${t(kind)}`],
    [/^(Fast|Standard|Reasoning) · (.*?) Recommended: (.*?)\. Approx\. VRAM ([\d.]+) GB\.$/, (kind,description,uses,memory)=>`${t(kind)} · ${t(description)} 推奨用途: ${uses.split(' / ').map(t).join(' / ')}。推定VRAM ${memory} GB。`, /^(高速|標準|推論) · (.*?) 推奨用途: (.*?)。推定VRAM ([\d.]+) GB。$/, (kind,description,uses,memory)=>`${t(kind)} · ${t(description)} Recommended: ${uses.split(' / ').map(t).join(' / ')}. Approx. VRAM ${memory} GB.`],
    [/^([\d,]+) rows?(.*)$/, (n,suffix)=>`${n}行${suffix}`, /^([\d,]+)行(.*)$/, (n,suffix)=>`${n} rows${suffix}`],
    [/^AI wants to perform:\n\n([\s\S]*)\n\nExecute this model change\?$/, payload=>`AIが次の操作を実行します:\n\n${payload}\n\nこのモデル変更を実行しますか？`, /^AIが次の操作を実行します:\n\n([\s\S]*)\n\nこのモデル変更を実行しますか？$/, payload=>`AI wants to perform:\n\n${payload}\n\nExecute this model change?`],
    [/^Details: (.+)$/, name=>`詳細: ${name}`, /^詳細: (.+)$/, name=>`Details: ${name}`],
    [/^(Node|Group|Stop Group): (.*)$/, (label,name)=>`${t(label)}: ${name}`, /^(ノード|グループ|停止グループ): (.*)$/, (label,name)=>`${t(label)}: ${name}`],
    [/^(.*) is ready\. Press Start to simulate it\.$/, name=>`${name}の準備ができました。「開始」で実行します。`, /^(.*)の準備ができました。「開始」で実行します。$/, name=>`${name} is ready. Press Start to simulate it.`],
    [/^Place (.*) on the canvas\. Right-click or Esc cancels\.$/, name=>`${name}をキャンバスに配置してください。右クリックまたはEscでキャンセル。`, /^(.*)をキャンバスに配置してください。右クリックまたはEscでキャンセル。$/, name=>`Place ${name} on the canvas. Right-click or Esc cancels.`],
    [/^Engine: (.*)$/, name=>`エンジン: ${name}`, /^エンジン: (.*)$/, name=>`Engine: ${name}`],
    [/^Render FPS target: (\d+)$/, n=>`描画FPSの上限: ${n}`, /^描画FPSの上限: (\d+)$/, n=>`Render FPS target: ${n}`],
    [/^Selected (\d+) nodes$/, n=>`${n}ノードを選択しました`, /^(\d+)ノードを選択しました$/, n=>`Selected ${n} nodes`],
    [/^Deleted (\d+) nodes?$/, n=>`${n}ノードを削除しました`, /^(\d+)ノードを削除しました$/, n=>`Deleted ${n} nodes`],
    [/^(.*) placed$/, name=>`${name}を配置しました`, /^(.*)を配置しました$/, name=>`${name} placed`],
    [/^(.*) placement canceled$/, name=>`${name}の配置をキャンセルしました`, /^(.*)の配置をキャンセルしました$/, name=>`${name} placement canceled`],
    [/^Placing (.*)\. Click on the canvas to place it\. Right-click or press Esc to cancel\.$/, name=>`${name}を配置中です。キャンバスをクリックして配置します。右クリックまたはEscでキャンセル。`, /^(.*)を配置中です。キャンバスをクリックして配置します。右クリックまたはEscでキャンセル。$/, name=>`Placing ${name}. Click on the canvas to place it. Right-click or press Esc to cancel.`],
    [/^Overwrite "(.*)" with the current graph\? This updates both the JSON file and the bundled JS fallback\.$/, name=>`現在のグラフで「${name}」を上書きしますか？JSONファイルと同梱JSの両方を更新します。`, /^現在のグラフで「(.*)」を上書きしますか？JSONファイルと同梱JSの両方を更新します。$/, name=>`Overwrite "${name}" with the current graph? This updates both the JSON file and the bundled JS fallback.`],
    [/^Overwrote (.*)$/, name=>`${name}を上書きしました`, /^(.*)を上書きしました$/, name=>`Overwrote ${name}`],
    [/^(.*) help$/, name=>`${t(name)}のヘルプ`, /^(.*)のヘルプ$/, name=>`${t(name)} help`],
    [/^(\d+) nodes? selected\. Open Details to edit them\.$/, n=>`${n}ノードを選択中。「詳細」で編集できます。`, /^(\d+)ノードを選択中。「詳細」で編集できます。$/, n=>`${n} nodes selected. Open Details to edit them.`],
    [/^Start check: no errors\. (.*)$/, hint=>`開始前チェック: エラーなし。${t(hint)}`, /^開始前チェック: エラーなし。(.*)$/, hint=>`Start check: no errors. ${t(hint)}`],
    [/^Start check: (\d+) error\(s\)$/, n=>`開始前チェック: エラー${n}件`, /^開始前チェック: エラー(\d+)件$/, n=>`Start check: ${n} error(s)`],
    [/^Delete stop group "(.*)"\?$/, name=>`停止グループ「${name}」を削除しますか？`, /^停止グループ「(.*)」を削除しますか？$/, name=>`Delete stop group "${name}"?`],
    [/^(.*) is open in a separate window$/, title=>`${t(title)}を別ウィンドウで表示中`, /^(.*)を別ウィンドウで表示中$/, title=>`${t(title)} is open in a separate window`],
    [/^(.*) opened in a separate window$/, title=>`${t(title)}を別ウィンドウで開きました`, /^(.*)を別ウィンドウで開きました$/, title=>`${t(title)} opened in a separate window`],
    [/^(Position \(m\)|Rotation \(°\)|Scale|Local position \(m\)|World position \(m\)) ([XYZ])$/, (label,axis)=>`${t(label)} ${axis}`, /^(位置（m）|回転（°）|拡大率|相対位置（m）|ワールド位置（m）) ([XYZ])$/, (label,axis)=>`${t(label)} ${axis}`]
  ];
  function canonical(value){ return japanese.has(value) ? value : english.get(value) || value; }
  function t(value){
    const source = String(value ?? '');
    const trimmed = source.trim().replace(/\s+/g, ' ');
    const original = canonical(trimmed);
    let translated = language === 'ja' ? japanese.get(original) || original : original;
    if(translated === trimmed && !japanese.has(original) && !english.has(trimmed)){
      for(const [enPattern, jaText, jaPattern, enText] of patterns){
        const match = source.trim().match(language === 'ja' ? enPattern : jaPattern);
        if(match){ translated = (language === 'ja' ? jaText : enText)(...match.slice(1)); break; }
      }
      if(translated === trimmed && source.includes('\n')) return source.split('\n').map(line=>t(line)).join('\n');
    }
    if(translated !== trimmed) return source.replace(source.trim(), translated);
    return source;
  }
  function originalText(element){
    return Array.from(element.childNodes).map(node=>{
      if(node.nodeType === 3) return texts.get(node)?.source ?? node.data;
      return node.nodeType === 1 ? originalText(node) : '';
    }).join('');
  }
  function translateText(node){
    const parent = node.parentElement;
    if(!parent || parent.closest(excluded)) return;
    // Entity names and custom catalog labels are authored data, even when they match UI words.
    if(parent.tagName === 'OPTION' && App.entityModelForGraph?.(App.graph)?.get(parent.value)) return;
    const kind = parent.closest('[data-kind]')?.dataset.kind || (parent.id === 'nodeKindPickerValue' ? document.getElementById('nodeKindSelect')?.value : parent.closest('#nodeKindSelect option')?.value);
    if(kind && App.hasNodeDefinitionOverride?.(kind) && (parent.matches('option,#nodeKindPickerValue,.nodeKindPickerOptionLabel,.factNodeMenuOptionLabel'))) return;
    // An option without value uses its text as its value. Freeze that value before translating.
    if(parent.tagName === 'OPTION' && !parent.hasAttribute('value')) parent.setAttribute('value', parent.textContent);
    let record = texts.get(node);
    if(!record || node.data !== record.rendered) record = { source:node.data, rendered:node.data };
    const next = t(record.source);
    record.rendered = next; texts.set(node, record);
    if(node.data !== next) node.data = next;
  }
  function translateAttributes(element){
    if(element.closest('[data-i18n-ignore]') || element.matches('script,style,pre,code,.syncroGroupName,.stopGroupSummary strong')) return;
    let records = attributes.get(element);
    if(!records){ records = {}; attributes.set(element, records); }
    for(const name of attributeNames){
      if(name === 'label' && !element.matches('optgroup,option')) continue;
      const value = element.getAttribute(name);
      if(value === null) continue;
      let record = records[name];
      if(!record || value !== record.rendered) record = { source:value, rendered:value };
      const next = t(record.source); record.rendered = next; records[name] = record;
      if(value !== next) element.setAttribute(name, next);
    }
  }
  function translate(scope){
    if(scope.nodeType === 3){ translateText(scope); return; }
    if(scope.nodeType !== 1 && scope.nodeType !== 9) return;
    if(scope.nodeType === 1 && scope.closest(excluded)) return;
    if(scope.nodeType === 1) translateAttributes(scope);
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node){
        if(node.nodeType === 1 && node.matches(excluded)){
          if(node.matches('textarea')) translateAttributes(node);
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    while(walker.nextNode()){
      const node = walker.currentNode;
      if(node.nodeType === 3) translateText(node); else translateAttributes(node);
    }
  }
  function sync(){
    document.documentElement.lang = language;
    document.querySelectorAll('[data-language-select]').forEach(select=>{ select.value = language; });
    document.title = t('FACT SIM - Browser-Based Discrete Event Simulation');
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('FACT SIM is a browser-based discrete-event simulator for factories, AGVs, logistics, traffic, and other real-world systems.'));
  }
  function setLanguage(next, { persist = true } = {}){
    if(next !== 'ja' && next !== 'en') return;
    language = next;
    if(persist){ try { root.localStorage.setItem(storageKey, next); } catch(_e) {} }
    for(const doc of documents){ translate(doc.body); doc.documentElement.lang = language; doc.title = t(titles.get(doc)); }
    sync();
    App.canvas?.setDirty?.(true, true);
    App.timelineChart?.draw?.();
    root.dispatchEvent(new CustomEvent('factsim:languagechange', { detail:{ language } }));
  }
  function observeDocument(doc){
    documents.add(doc); titles.set(doc, doc.title); translate(doc.body); doc.documentElement.lang = language; doc.title = t(doc.title);
    installDialogs(doc.defaultView);
    const observer = new MutationObserver(records=>{
      const scopes = new Set();
      for(const record of records){
        if(record.type === 'attributes') translateAttributes(record.target);
        else if(record.type === 'characterData') translateText(record.target);
        else for(const node of record.addedNodes) scopes.add(node);
      }
      scopes.forEach(translate);
    });
    observer.observe(doc.body, { subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:attributeNames });
    return ()=>{ observer.disconnect(); documents.delete(doc); };
  }
  App.i18n = { t, translate, observeDocument, setLanguage, originalText, get language(){ return language; } };
  // Native dialogs have no DOM to translate. Preserve their original behavior and input defaults.
  function installDialogs(win){
    if(!win || dialogWindows.has(win)) return;
    dialogWindows.add(win);
    for(const name of ['alert', 'confirm', 'prompt']){
      const native = win[name]?.bind(win);
      if(native) win[name] = (message, ...args)=>native(t(message), ...args);
    }
  }
  installDialogs(root);
  document.documentElement.lang = language;
  function init(){
    observeDocument(document); sync();
    document.querySelectorAll('[data-language-select]').forEach(select=>{
      select.addEventListener('change', ()=>setLanguage(select.value));
    });
    root.addEventListener('storage', event=>{
      if(event.key === storageKey || event.key === null) setLanguage(initialLanguage(), { persist:false });
    });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once:true }); else init();
})(window);
