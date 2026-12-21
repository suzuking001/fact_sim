// Run with FactSim's built local MCP runtime. No inference, downloads or API credentials.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { FactSimRuntime } from '../../mcp/dist/fact-sim-runtime.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const runtime = new FactSimRuntime({repoRoot: root, preferredPort:0});
const ids = process.argv.slice(2).filter(arg=>/^\d+$/.test(arg)).map(Number);
const phase = process.argv.includes('--measure-before') ? 'baseline' : 'screenshots';
const target = process.env.FACTSIM_UX_REPORT_DIR || path.join(root,'artifacts/auto-ux');
await mkdir(path.join(target,phase),{recursive:true});
await mkdir(path.join(target,'test-results'),{recursive:true});
const errors = [], external = [];
try {
  const page = await runtime.ensureReady();
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().route('**/*', route=>{
    const url=new URL(route.request().url());
    if(['127.0.0.1','localhost'].includes(url.hostname) || ['blob:','data:'].includes(url.protocol)) return route.continue();
    external.push(url.origin);return route.abort();
  });
  const input=page.locator('#aiChatInput'), click=selector=>page.locator(selector).click();
  const settings=()=>click('#aiSettingsToggle');
  const idle=()=>page.waitForFunction(()=>!App.AI.agent.running);
  const draft=()=>input.inputValue();
  const run = async (id,fn)=>{
    if(ids.length && !ids.includes(id)) return;
    await page.evaluate(()=>localStorage.removeItem('factsim-ai-settings'));
    await runtime.reloadPage();await runtime.loadExample('simple');await runtime.stopSimulation();
    await page.setViewportSize({width:1280,height:850});
    await page.evaluate(()=>{
      App.setSidebarHidden(false,{persist:false});
      document.body.classList.add('landing-hidden','timeline-hidden');
      window.calls=0;
      App.AI.OpenAICompatibleProvider.prototype.chat=async function(messages) {
        calls++;
        return {message:{role:'assistant',content:'Local response',toolCalls:[]}};
      };
      const initialize=App.AI.OpenAICompatibleProvider.prototype.initialize;
      App.AI.OpenAICompatibleProvider.prototype.initialize=async function(config){
        await initialize.call(this,config);this.supportsStreaming=false;
      };
    });
    await page.selectOption('#workspaceLanguageSelect', id%2 ? 'ja' : 'en');
    await click('#workspaceTabAI');
    await settings();
    await page.selectOption('#aiProviderSelect','openai-compatible');
    await page.fill('#aiApiBaseUrl','http://127.0.0.1:9000/v1');
    await page.fill('#aiApiModel','local-A');
    await click('#aiConnectBtn');
    await page.waitForFunction(()=>App.AI.agent.provider?.status==='ready');
    await settings();
    await click('#aiClearBtn');
    const t=performance.now();
    const result=await fn();
    const ms=Math.round(performance.now()-t);
    await page.locator('#sidebar').screenshot({path:path.join(target,phase,id+'.png')});
    const record={id,phase,ms,...result,errors,external};
    console.log(JSON.stringify(record));
    await writeFile(path.join(target,'test-results',id+'-'+phase+'.json'),JSON.stringify(record,null,2));
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    if(phase!=='baseline'){
      assert.equal(result.passed,true,'AI '+id);
      if(id===15){
        await input.press('Shift+Enter');
        assert.equal(await page.evaluate(()=>window.calls),0);
        await input.press('Enter');await idle();
        assert.equal(await page.evaluate(()=>window.calls),1);
      }
      if(id===19){
        const details=page.locator('.aiMessage-tool details').nth(1);
        assert.match(await details.innerText(),/サイクルタイム.*1 → 5 s/);
        await details.locator('summary').click();
        const data=JSON.parse((await details.locator('pre').innerText()).split('\n').slice(1).join('\n'));
        assert.equal(data.previousValue,1);
        assert.equal(data.newValue,5);
      }
      if(id===20){
        // A provider can ignore abort for both a stream and an in-flight tool.
        for(const source of ['stream','tool']){
          await page.evaluate(source=>{
            const agent=App.AI.agent;
            window.finish=null;
            const wait=()=>new Promise(resolve=>{window.finish=resolve;});
            agent.provider.supportsStreaming=source==='stream';
            agent.provider.streamChat=async function*(){
              yield {type:'delta',delta:'Partial'};
              await wait();
              yield {type:'delta',delta:'Late token'};
            };
            agent.provider.chat=async()=>({message:{role:'assistant',content:'',toolCalls:[
              {id:'late',name:'get_model_summary',arguments:{}}
            ]}});
            if(source==='tool'){
              const execute=agent.registry.execute.bind(agent.registry);
              agent.registry.execute=async(...args)=>{
                const result=await execute(...args);
                await wait();
                return result;
              };
            }
          },source);
          await input.fill('Test delayed '+source);
          await click('#aiSendBtn');
          await page.waitForFunction(()=>window.finish);
          await click('#aiClearBtn');
          await page.evaluate(()=>window.finish());await idle();
          assert.equal(await page.locator('.aiMessage').count(),0);
          assert.equal(await page.evaluate(()=>App.AI.agent.messages.length),0);
        }
      }
      if(id===16){
        await click('#aiConnectBtn');
        await page.waitForFunction(()=>App.AI.agent.provider.modelId==='local-B');
        await settings();
        await click('#aiSendBtn');await idle();
        assert.equal(await page.evaluate(()=>window.calls),1);
        await settings();
        await page.fill('#aiApiBaseUrl','http://127.0.0.1:9001/v1');
        await settings();
        await input.fill('Second request');await input.press('Enter');
        assert.equal(await page.evaluate(()=>window.calls),1);
        assert.equal(await draft(),'Second request');
      }
    }
  };
  await run(15,async()=>{
    await input.fill('設備を追加');
    await input.dispatchEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true});
    await idle();
    const calls=await page.evaluate(()=>window.calls);
    return {calls,passed:calls===0 && await draft()==='設備を追加'};
  });
  await run(16,async()=>{
    await settings();
    await page.fill('#aiApiModel','local-B');
    await settings();
    await input.fill('Explain the model');
    await click('#aiSendBtn');await idle();
    const calls=await page.evaluate(()=>window.calls);
    return {calls,passed:calls===0 && await draft()==='Explain the model'};
  });
  await run(17,async()=>{
    await settings();
    await click('#aiAdvancedSettings summary');
    await page.fill('#aiMaxToolIterations','-1');
    await settings();
    await input.fill('モデルを確認');
    await click('#aiSendBtn');await idle();
    const focus=await page.evaluate(()=>document.activeElement.id);
    const visible=await page.locator('#aiMaxToolIterations').isVisible();
    return {focus,visible,passed:focus==='aiMaxToolIterations' && visible && await draft()==='モデルを確認'};
  });
  await run(18,async()=>{
    await page.evaluate(()=>{App.AI.agent.provider.chat=async()=>{throw new Error('Invalid endpoint. '+ 'Try again after correcting the address. '.repeat(40));};});
    await input.fill('Explain the model');
    await click('#aiSendBtn');await idle();
    const state=await page.evaluate(()=>document.querySelector('#aiProviderStatus').dataset.state);
    const count=await page.locator('.aiMessage-error').count();
    return {state,count,passed:state==='error' && count===1};
  });
  await run(19,async()=>{
    await settings();
    await page.selectOption('#aiConfirmationPolicy','allow-safe');
    await settings();
    await page.evaluate(()=>{
      App.AI.agent.provider.chat=async(messages)=>{
        if(messages.at(-1).role==='user'){
          return {message:{role:'assistant',content:'',toolCalls:[
            {id:'buffer',name:'add_node',arguments:{kind:'buffer',name:'仕掛品'}},
            {id:'edit',name:'set_node_parameter',arguments:{nodeId:String(App.graph._nodes[1].id),parameter:'cycleTime',value:5}},
            {id:'summary',name:'get_model_summary',arguments:{}}
          ]}};
        }
        const data=JSON.parse(messages.at(-1).content);
        return {message:{role:'assistant',content:data.nodeCount+'設備、接続'+data.edgeCount+'本です。',toolCalls:[]}};
      };
    });
    await input.fill('仕掛品バッファを作り、最初の設備を5秒に変更。設備と接続の数を説明して。');
    await click('#aiSendBtn');await idle();
    const result=await page.evaluate(()=>{
      const host=document.getElementById('aiChatMessages');
      const tools=App.AI.agent.messages.filter(row=>row.role==='tool').map(row=>JSON.parse(row.content));
      return {overflow:host.scrollHeight-host.clientHeight,details:host.querySelectorAll('details').length,
        writes:tools.map(tool=>tool.success),count:tools.at(-1)?.nodeCount,cycleTime:App.AI.FactSimTools.editableParameters(App.graph._nodes[1]).cycleTime.value};
    });
    return {...result,passed:result.details>=3 && result.writes.length===3 && result.writes.every(Boolean) && result.count===5 && result.cycleTime===5};
  });
  await run(20,async()=>{
    await page.evaluate(()=>{App.AI.agent.provider.chat=()=>new Promise(resolve=>window.finish=()=>resolve({message:{role:'assistant',content:'Late answer',toolCalls:[]}}));});
    await input.fill('Explain this model');
    await click('#aiSendBtn');await page.waitForFunction(()=>window.finish);
    await click('#aiClearBtn');
    await page.evaluate(()=>window.finish());await idle();
    const rows=await page.locator('.aiMessage').count();
    const history=await page.evaluate(()=>App.AI.agent.messages.length);
    return {rows,history,passed:rows===0 && history===0};
  });
} finally { await runtime.close(); }
