(function(root){
  'use strict';
  const App=root.App=root.App || {},AI=App.AI=App.AI || {};
  const $=id=>document.getElementById(id);
  const t = label => App.i18n?.t(label) || label;
  const toolLabels = {
    get_model_summary:'Summarize model', get_node:'Read node settings', set_node_parameter:'Change node settings',
    run_simulation:'Run simulation', get_kpis:'Read simulation results', add_node:'Add Node', connect_nodes:'Connect nodes',
    insert_node_on_link:'Insert node on connection', move_node:'Move node', auto_layout:'Auto Layout',
    get_layout_snapshot:'Read layout', get_simulation_report:'Read simulation report', get_nodes:'List nodes',
    profile_simulation:'Measure simulation speed', undo_last_ai_edit:'Undo AI edit', get_node_catalog:'List node types',
    batch_set_node_parameters:'Change node settings', disconnect_nodes:'Disconnect nodes', remove_node:'Remove Node',
    duplicate_node:'Duplicate node', move_nodes:'Move nodes'
  };
  const toolLabel = name => t(toolLabels[name] || name);
  function option(value,label){const el=document.createElement('option');el.value=value;el.textContent=label;return el;}
  function appendMessage(role,text){const host=$('aiChatMessages'),row=document.createElement('div');row.className=`aiMessage aiMessage-${role}`;const label=document.createElement('span');label.className='aiMessageRole';label.textContent=role==='user' ? 'You' : role==='assistant' ? 'AI' : 'FactSim Tool';const body=document.createElement('div');body.className='aiMessageBody';body.textContent=String(text || '');row.append(label,body);host.append(row);host.scrollTop=host.scrollHeight;return body;}
  function setStatus(text,state='idle'){const el=$('aiProviderStatus');el.textContent=text;el.dataset.state=state;}
  async function prepareChatImage(file){
    if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type))throw new Error(t('Attach a PNG, JPEG, WebP or GIF image.'));
    if(file.size>10*1024*1024)throw new Error(t('Each image must be 10 MB or smaller.'));
    const url=URL.createObjectURL(file),picture=new Image();
    try{
      picture.src=url;await picture.decode();
      if(!picture.naturalWidth || !picture.naturalHeight || picture.naturalWidth*picture.naturalHeight>32000000)throw new Error(t('This image resolution is too large.'));
      const ratio=Math.min(1,1600/Math.max(picture.naturalWidth,picture.naturalHeight)),canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(picture.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(picture.naturalHeight*ratio));
      canvas.getContext('2d').drawImage(picture,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL('image/png').split(',')[1];if(data.length>8*1024*1024)throw new Error(t('This image is too large. Choose a smaller image.'));
      return {mimeType:'image/png',data,name:file.name || t('Pasted image'),width:canvas.width,height:canvas.height};
    }catch(error){throw new Error(t('Cannot read image: {error}').replace('{error}',error.message));}finally{URL.revokeObjectURL(url);}
  }
  AI.prepareChatImage=prepareChatImage;
  function imageElement(image){const picture=document.createElement('img');picture.src=`data:${image.mimeType};base64,${image.data}`;picture.alt=image.name || t('Attached images');return picture;}
  function toolSummary(call,result){
    const {name}=call;
    const ja=App.i18n?.language==='ja';
    if(result.success===false)return `${toolLabel(name)} · ${result.error || (ja ? '失敗' : 'Failed')}`;
    if(name==='add_node' || name==='insert_node_on_link')return `${ja ? '追加' : 'Added'} · ${result.node.name} #${result.nodeId}`;
    if(name==='set_node_parameter'){
      const cycle=call.arguments?.parameter==='cycleTime';
      const label=cycle ? (ja ? 'サイクルタイム' : 'Cycle time') : result.parameter;
      return `#${result.nodeId} ${label} · ${result.previousValue} → ${result.newValue}${cycle ? ' s' : ''}`;
    }
    if(name==='get_model_summary')return ja ? `ノード ${result.nodeCount} · 接続 ${result.edgeCount}` : `${result.nodeCount} nodes · ${result.edgeCount} connections`;
    if(name==='get_kpis' || name==='run_simulation'){
      const kpis=result.kpis || result;
      return `${Number(kpis.simTimeSeconds).toFixed(1)} s · ${ja ? '完了数' : 'Completed'} ${kpis.totalCompleted}`;
    }
    if(name==='get_simulation_report' || name==='get_nodes'){
      const info=result.report || result;
      return `${ja ? 'ノード' : 'Nodes'} ${info.nodeCount ?? info.nodes?.length ?? '?'} · ${ja ? '候補' : 'Candidates'} ${info.suspectCount ?? '?'} · ${ja ? 'エラー' : 'Errors'} ${info.issues?.runtimeErrors?.length ?? 0}`;
    }
    if(name==='profile_simulation'){
      const wall=(Number(result.performance?.wallMs || 0)/1000).toFixed(2);
      return `${Number(result.advancedSeconds || 0).toFixed(1)} s · ${ja ? '実時間' : 'Elapsed'} ${wall} s · ${result.stopReason || result.error}`;
    }
    return toolLabel(name);
  }
  function init(){
    const panel=$('aiPanel');if(!panel || panel.dataset.ready)return;panel.dataset.ready='true';
    const settings=$('aiSettings'),settingsToggle=$('aiSettingsToggle');
    const chat=panel.querySelector('.aiChatSection');
    function showSettings(open){
      settings.hidden=!open;
      chat.hidden=open;
      settingsToggle.setAttribute('aria-expanded',String(open));
    }
    settingsToggle.addEventListener('click',()=>showSettings(settings.hidden));
    panel.addEventListener('keydown',event=>{
      if(event.key!=='Escape' || settings.hidden)return;
      event.preventDefault();
      event.stopPropagation();
      showSettings(false);
      settingsToggle.focus();
    });
    let provider=null,streamBody=null,pendingImages=[],loadingImages=0,attachmentEpoch=0,ollamaModelsRequest=0;
    const saved=(()=>{try{const value=JSON.parse(localStorage.getItem('factsim-ai-settings') || '{}');return value && typeof value==='object' ? value : {};}catch(_e){return {};}})();
    let generationSettings=AI.GenerationSettings.normalize(saved.generation);
    let selectedOllamaModel=String(saved.ollamaModel || '').trim();
    const registry=new AI.ToolRegistry({
      policy:tool=>tool.mode===AI.ToolModes.WRITE && $('aiConfirmationPolicy').value==='allow-safe' ? 'allow-safe' : 'ask',
      confirm:(tool,input)=>Promise.resolve(root.confirm(`AI wants to perform:\n\n${tool.name}\n${JSON.stringify(input,null,2)}\n\nExecute this model change?`))
    });
    AI.FactSimTools.register(registry);
    const agent=new AI.FactSimAgent({registry,maxToolIterations:16});AI.toolRegistry=registry;AI.agent=agent;
    const providerSelect=$('aiProviderSelect'),modelSelect=$('aiModelSelect');
    for(const model of AI.WebLLMModelRegistry.list())modelSelect.append(option(model.id,`${model.label} · ${model.category}`));
    providerSelect.value=saved.provider || 'webllm';modelSelect.value=saved.webllmModel || AI.WebLLMModelRegistry.defaultId;$('aiOllamaEndpoint').value=saved.ollamaEndpoint || 'http://localhost:11434';$('aiApiBaseUrl').value=saved.apiBaseUrl || '';$('aiApiModel').value=saved.apiModel || '';$('aiConfirmationPolicy').value=saved.confirmationPolicy || 'ask';
    $('aiOllamaThinking').value=saved.ollamaThinking ? 'on' : 'off';
    function persist(){try{localStorage.setItem('factsim-ai-settings',JSON.stringify({provider:providerSelect.value,webllmModel:modelSelect.value,ollamaEndpoint:$('aiOllamaEndpoint').value,ollamaModel:selectedOllamaModel,ollamaThinking:$('aiOllamaThinking').value==='on',apiBaseUrl:$('aiApiBaseUrl').value,apiModel:$('aiApiModel').value,confirmationPolicy:$('aiConfirmationPolicy').value,generation:generationSettings}));}catch(_e){}}
    function applyGenerationSettings(){
      agent.maxToolIterations=generationSettings.maxToolIterations;agent.generationOptions=AI.GenerationSettings.requestOptions(generationSettings);
      if(provider?.id==='ollama'){provider.requestTimeoutMs=agent.generationOptions.requestTimeoutMs;provider.generationOptions={...agent.generationOptions};}
    }
    function readGenerationSettings(reveal=false){
      const values={},status=$('aiGenerationSettingsStatus');
      for(const field of AI.GenerationSettings.fields){
        const input=$(field.id);
        if(field.provider && field.provider!==providerSelect.value){
          // Hidden controls must neither block this provider nor overwrite saved values.
          values[field.key]=generationSettings[field.key];
          continue;
        }
        if(!input.checkValidity()){
          const range=`${field.min}–${field.max}`;
          status.textContent=App.i18n?.language==='ja'
            ? `${App.i18n.t(field.label)}：${range}の${field.step===1 ? '整数' : '値'}を入力してください。${field.default===null ? '空欄も使用できます。' : ''}`
            : `${App.i18n?.t(field.label) || field.label}: Enter ${field.step===1 ? 'an integer' : 'a value'} in the range ${range}.${field.default===null ? ' You can also leave it blank.' : ''}`;
          status.dataset.state='error';
          input.parentElement.after(status);
          if(reveal){
            showSettings(true);
            $('aiAdvancedSettings').open=true;
            input.focus();
            input.scrollIntoView({block:'center'});
          }
          return false;
        }
        values[field.key]=input.value;
      }
      $('aiResetGenerationSettings').before(status);
      generationSettings=AI.GenerationSettings.normalize(values);applyGenerationSettings();persist();status.textContent='保存しました。次の送信から適用します。';status.dataset.state='ready';return true;
    }
    for(const field of AI.GenerationSettings.fields){
      const label=document.createElement('label'),input=document.createElement('input'),hint=document.createElement('small');
      label.append(document.createTextNode(field.label));input.id=field.id;input.type='number';input.min=field.min;input.max=field.max;input.step=field.step;input.required=field.default!==null;input.value=generationSettings[field.key] ?? '';input.placeholder=field.default===null ? '既定値を使用' : String(field.default);
      hint.id=`${field.id}Hint`;hint.textContent=field.hint;input.setAttribute('aria-describedby',hint.id);label.append(input,hint);$(field.provider ? 'aiOllamaGenerationFields' : 'aiCommonGenerationFields').append(label);input.addEventListener('change',()=>readGenerationSettings());
    }
    $('aiResetGenerationSettings').addEventListener('click',()=>{generationSettings=AI.GenerationSettings.normalize();for(const field of AI.GenerationSettings.fields)$(field.id).value=generationSettings[field.key] ?? '';readGenerationSettings();});
    applyGenerationSettings();
    function syncProviderUi(){const id=providerSelect.value;panel.dataset.provider=id;document.querySelectorAll('[data-ai-provider-fields]').forEach(el=>el.hidden=el.dataset.aiProviderFields!==id);$('aiConnectBtn').textContent=id==='webllm' ? 'Load Model' : id==='ollama' ? 'Test & Use' : 'Use Provider';updateModelInfo();persist();if(id==='ollama')refreshOllamaModels();}
    function updateModelInfo(){if(providerSelect.value!=='webllm'){$('aiModelInfo').textContent=providerSelect.value==='ollama' ? 'Select an installed model, then click Test & Use.' : 'API key stays in this browser tab and is not saved.';return;}const model=AI.WebLLMModelRegistry.get(modelSelect.value);$('aiModelInfo').textContent=model ? `${model.category[0].toUpperCase()+model.category.slice(1)} · ${model.description} Recommended: ${model.recommendedFor.join(' / ')}. Approx. VRAM ${model.estimatedMemoryGB} GB.` : '';}
    function connectionMatches(){
      if(provider.id!==providerSelect.value)return false;
      if(provider.id==='webllm')return provider.modelId===modelSelect.value;
      if(provider.id==='ollama')return provider.modelId===$('aiOllamaModels').value && provider.endpoint===ollamaEndpoint();
      return provider.modelId===$('aiApiModel').value.trim() &&
        provider.baseUrl===$('aiApiBaseUrl').value.trim().replace(/\/+$/,'') && provider.apiKey===$('aiApiKey').value;
    }
    function showConnection(){
      if(provider?.status!=='ready' || agent.running)return;
      if(connectionMatches())setStatus(`${provider.name} · ${provider.modelId}`,'ready');
      else setStatus(App.i18n?.language==='ja' ? '接続設定を変更しました。送信前に再接続してください。' : 'Connection settings changed. Reconnect before sending.','idle');
    }
    for(const field of [providerSelect,modelSelect,$('aiOllamaModels'),$('aiOllamaEndpoint'),$('aiApiBaseUrl'),$('aiApiModel'),$('aiApiKey')]){
      field.addEventListener('input',showConnection);
    }
    async function connect(){
      if(agent.running){setStatus(t('Wait for the current reply or stop it before connecting.'),'error');return;}
      if(!readGenerationSettings(true))return;
      if(providerSelect.value==='ollama' && ($('aiOllamaModels').disabled || !$('aiOllamaModels').value)){setStatus('Get Models and choose an installed Ollama model first.','error');return;}
      $('aiConnectBtn').disabled=true;setStatus('Connecting…','loading');persist();
      try{
        await provider?.dispose?.();const id=providerSelect.value;
        if(id==='webllm'){provider=new AI.WebLLMProvider();await provider.initialize({modelId:modelSelect.value,onProgress:progress=>{const percent=Math.round(progress.progress*100);$('aiLoadProgress').hidden=false;$('aiLoadProgress').value=percent;$('aiLoadProgressText').textContent=`${progress.text} ${percent}%`;setStatus(`Loading ${percent}%`,'loading');}});}
        else if(id==='ollama'){provider=new AI.OllamaProvider();await provider.initialize({endpoint:$('aiOllamaEndpoint').value,modelId:$('aiOllamaModels').value,think:$('aiOllamaThinking').value==='on',requestTimeoutMs:agent.generationOptions.requestTimeoutMs,generationOptions:{...agent.generationOptions}});}
        else{provider=new AI.OpenAICompatibleProvider();await provider.initialize({baseUrl:$('aiApiBaseUrl').value,apiKey:$('aiApiKey').value,modelId:$('aiApiModel').value});}
        agent.setProvider(provider);$('aiLoadProgress').hidden=true;$('aiLoadProgressText').textContent='';showConnection();appendMessage('tool',`${provider.name} is ready with ${provider.modelId}. Layout inspection: ${provider.supportsVision ? 'graph images + geometry' : 'geometry only (no image input)'}.`);
      }catch(error){setStatus(String(error?.message || error),'error');appendMessage('error',error?.message || error);}finally{$('aiConnectBtn').disabled=false;}
    }
    function ollamaEndpoint(){return $('aiOllamaEndpoint').value.trim().replace(/\/+$/,'') || 'http://localhost:11434';}
    async function refreshOllamaModels(){
      const request=++ollamaModelsRequest,temp=new AI.OllamaProvider(),list=$('aiOllamaModels'),button=$('aiOllamaRefresh');temp.endpoint=ollamaEndpoint();
      list.replaceChildren(option('','Reading Ollama models…'));list.disabled=true;button.disabled=true;
      if(providerSelect.value==='ollama')setStatus('Reading Ollama models…','loading');
      try{
        const models=await temp.getModels();
        // Ignore an older response if another refresh or endpoint change overtook it.
        if(request!==ollamaModelsRequest || temp.endpoint!==ollamaEndpoint())return;
        list.replaceChildren();if(!models.length)list.append(option('','No installed models found'));
        for(const model of models)list.append(option(model.id,model.label));list.disabled=!models.length;
        list.value=models.some(model=>model.id===selectedOllamaModel) ? selectedOllamaModel : models[0]?.id || '';
        selectedOllamaModel=list.value;persist();
        if(providerSelect.value==='ollama'){
          if(provider?.status==='ready')showConnection();
          else setStatus(`Found ${models.length} Ollama model(s)`,'idle');
        }
      }catch(error){
        if(request!==ollamaModelsRequest || temp.endpoint!==ollamaEndpoint())return;
        list.replaceChildren(option('','Could not read models · Get Models to retry'));
        if(providerSelect.value==='ollama')setStatus(`Ollama unreachable: ${error.message}`,'error');
      }finally{if(request===ollamaModelsRequest)button.disabled=false;}
    }
    function renderAttachments(){
      const host=$('aiImagePreviews');host.replaceChildren();host.hidden=!pendingImages.length;
      pendingImages.forEach((image,index)=>{
        const tile=document.createElement('figure'),remove=document.createElement('button');tile.append(imageElement(image));
        remove.type='button';remove.textContent='×';remove.setAttribute('aria-label',t('Remove image: {name}').replace('{name}',image.name));remove.disabled=agent.running || loadingImages>0;
        remove.addEventListener('click',()=>{pendingImages.splice(index,1);renderAttachments();});tile.append(remove);host.append(tile);
      });
      $('aiAttachBtn').disabled=agent.running || loadingImages>0 || pendingImages.length>=4;$('aiSendBtn').disabled=agent.running || loadingImages>0;
    }
    async function addImages(files){
      if(agent.running || loadingImages)return;
      const list=Array.from(files);if(!list.length)return;
      const epoch=attachmentEpoch;loadingImages++;renderAttachments();
      try{
        if(pendingImages.length+list.length>4)throw new Error(t('Attach up to four images at a time.'));
        const prepared=[];for(const file of list)prepared.push(await prepareChatImage(file));
        if(epoch!==attachmentEpoch)return;
        pendingImages.push(...prepared);setStatus(t('{count} images attached. Enter a message to send them.').replace('{count}',pendingImages.length),'idle');
      }catch(error){setStatus(error.message,'error');appendMessage('error',error.message);}
      finally{loadingImages--;renderAttachments();}
    }
    async function send(){const input=$('aiChatInput'),text=input.value.trim();if((!text && !pendingImages.length) || agent.running || loadingImages)return;
      if($('aiConnectBtn').disabled)return;
      if(agent.provider?.status!=='ready' || (agent.provider===provider && !connectionMatches())){
        showConnection();
        showSettings(true);
        $('aiConnectBtn').focus();
        return;
      }
      if(!readGenerationSettings(true))return;
      $('aiSendBtn').disabled=true;$('aiStopBtn').disabled=false;try{await agent.send(text,{images:pendingImages});}catch(_e){}finally{renderAttachments();$('aiStopBtn').disabled=true;if(!panel.hidden && !chat.hidden && [input,document.body,$('aiSendBtn')].includes(document.activeElement))input.focus();}}
    agent.addEventListener('user',e=>{
      const body=appendMessage('user',e.detail.content);for(const image of e.detail.images || [])body.append(imageElement(image));
      $('aiChatInput').value='';pendingImages=[];renderAttachments();
    });
    agent.addEventListener('clear',()=>{streamBody=null;attachmentEpoch++;pendingImages=[];renderAttachments();});
    agent.addEventListener('assistant-start',e=>{streamBody=null;setStatus(e.detail.finalTurn ? t('Tool limit reached. Summarizing results…') : t('Generating reply… ({count} tool calls)').replace('{count}',e.detail.toolCalls || 0),'loading');});
    agent.addEventListener('provider-progress',e=>setStatus(t('Waiting for AI reply… {seconds} s elapsed').replace('{seconds}',Number(e.detail.elapsedSeconds || 0).toFixed(0)),'loading'));
    $('aiOllamaThinking').addEventListener('change',()=>{persist();if(provider?.id==='ollama')provider.think=$('aiOllamaThinking').value==='on';});
    agent.addEventListener('assistant-delta',e=>{if(!streamBody)streamBody=appendMessage('assistant','');streamBody.textContent+=e.detail.delta;$('aiChatMessages').scrollTop=$('aiChatMessages').scrollHeight;});
    agent.addEventListener('assistant-final',e=>{if(!streamBody && e.detail.content)streamBody=appendMessage('assistant',e.detail.content);streamBody=null;});
    agent.addEventListener('tool-start',e=>setStatus(`${App.i18n?.language==='ja' ? '実行中' : 'Running'} · ${toolLabel(e.detail.call.name)}`,'loading'));
    agent.addEventListener('tool-progress',e=>setStatus(`${toolLabel(e.detail.call.name)}: ${Number(e.detail.progress.simTimeSeconds || 0).toFixed(1)} s`,'loading'));
    agent.addEventListener('tool-result',e=>{
      const {call,result}=e.detail;
      const body=appendMessage('tool','');
      const details=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent=toolSummary(call,result);
      if(result.success===false)body.dataset.state='error';
      const pre=document.createElement('pre');
      pre.textContent=call.name+'\n'+JSON.stringify(result,null,2);
      details.append(summary,pre);
      body.append(details);
      $('aiChatMessages').scrollTop=$('aiChatMessages').scrollHeight;
    });
    agent.addEventListener('error',e=>{
      const message=e.detail.error?.message || String(e.detail.error);
      appendMessage('error',message);
      const shortError=App.i18n?.language==='ja' ? 'AIの応答に失敗しました。チャットの詳細を確認してください。'
        : 'AI request failed. See the chat for details.';
      setStatus(message.length>100 ? shortError : message,'error');
    });
    agent.addEventListener('idle',e=>{
      const stats=e.detail.stats;
      if(stats?.toolCalls && !e.detail.cleared){
        const ja=App.i18n?.language==='ja';
        const sec=ms=>(ms/1000).toFixed(1)+' s';
        const limit=stats.budgetReached ? (ja ? ' · 調査上限・部分結果' : ' · Tool limit, partial results') : '';
        appendMessage('tool',`${ja ? '合計' : 'Total'} ${sec(stats.wallMs)} · AI ${sec(stats.modelWallMs)} · ${ja ? 'ツール' : 'Tools'} ×${stats.toolCalls} ${sec(stats.toolWallMs)}${limit}`);
      }
      if($('aiProviderStatus').dataset.state!=='error')showConnection();
    });
    providerSelect.addEventListener('change',syncProviderUi);modelSelect.addEventListener('change',()=>{updateModelInfo();persist();});$('aiConfirmationPolicy').addEventListener('change',persist);$('aiConnectBtn').addEventListener('click',connect);$('aiOllamaRefresh').addEventListener('click',refreshOllamaModels);$('aiSendBtn').addEventListener('click',send);$('aiStopBtn').addEventListener('click',()=>agent.stop());$('aiClearBtn').addEventListener('click',()=>{$('aiChatMessages').innerHTML='';agent.clear();pendingImages=[];renderAttachments();});
    $('aiChatInput').addEventListener('keydown',event=>{
      // Some browsers report the final IME key as 229 after compositionend.
      if(event.key!=='Enter' || event.shiftKey || event.isComposing || event.keyCode===229)return;
      event.preventDefault();
      send();
    });
    $('aiOllamaModels').addEventListener('change',()=>{selectedOllamaModel=$('aiOllamaModels').value;persist();});
    $('aiOllamaEndpoint').addEventListener('change',()=>{persist();refreshOllamaModels();});
    $('aiAttachBtn').addEventListener('click',()=>$('aiImageFiles').click());
    $('aiImageFiles').addEventListener('change',event=>{addImages(event.target.files);event.target.value='';});
    $('aiChatInput').addEventListener('paste',event=>{
      const files=Array.from(event.clipboardData?.items || []).filter(item=>item.kind==='file' && item.type.startsWith('image/')).map(item=>item.getAsFile()).filter(Boolean);
      if(files.length){event.preventDefault();const text=event.clipboardData.getData('text/plain');if(text)$('aiChatInput').setRangeText(text,$('aiChatInput').selectionStart,$('aiChatInput').selectionEnd,'end');addImages(files);}
    });
    const composer=$('aiChatInput').closest('.aiComposer');
    composer.addEventListener('dragover',event=>{if(Array.from(event.dataTransfer?.types || []).includes('Files'))event.preventDefault();});
    composer.addEventListener('drop',event=>{if(event.dataTransfer?.files.length){event.preventDefault();addImages(event.dataTransfer.files);}});
    syncProviderUi();const welcome=appendMessage('assistant','Open AI settings to connect a provider and start chatting.');welcome.setAttribute('data-i18n-ui','');
  }
  AI.initUI=init;if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(typeof window==='undefined' ? globalThis : window);
