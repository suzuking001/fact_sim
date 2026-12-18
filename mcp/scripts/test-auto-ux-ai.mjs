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
const target = path.join(root,'artifacts/auto-ux');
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
    await page.selectOption('#aiProviderSelect','openai-compatible');
    await page.fill('#aiApiBaseUrl','http://127.0.0.1:9000/v1');
    await page.fill('#aiApiModel','local-A');
    await click('#aiConnectBtn');
    await page.waitForFunction(()=>App.AI.agent.provider?.status==='ready');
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
      if(id===16){
        await click('#aiConnectBtn');
        await page.waitForFunction(()=>App.AI.agent.provider.modelId==='local-B');
        await click('#aiSendBtn');await idle();
        assert.equal(await page.evaluate(()=>window.calls),1);
        await page.fill('#aiApiBaseUrl','http://127.0.0.1:9001/v1');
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
    await page.fill('#aiApiModel','local-B');
    await input.fill('Explain the model');
    await click('#aiSendBtn');await idle();
    const calls=await page.evaluate(()=>window.calls);
    return {calls,passed:calls===0 && await draft()==='Explain the model'};
  });
  await run(17,async()=>{
    await click('#aiAdvancedSettings summary');
    await page.fill('#aiMaxToolIterations','-1');
    await click('.aiSettings > summary');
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
} finally { await runtime.close(); }
