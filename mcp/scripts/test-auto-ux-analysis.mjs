import { FactSimRuntime } from '../dist/fact-sim-runtime.js';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const root = 'artifacts/auto-ux/';
const cycle = process.argv[2] || '09';
const metrics = {cycle};
const shot = async locator => {
  await locator.screenshot({path:root+'screenshots/'+cycle+'.png'});
};
const started = performance.now();
const runtime = new FactSimRuntime({ repoRoot:process.cwd(), preferredPort:0 });
const page = await runtime.ensureReady();
const errors=[];
const hook=p=>{p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5000)};
hook(page);
page.context().on('page',hook);
try {
  await runtime.reloadPage();
  await runtime.stopSimulation();
  await runtime.loadExample('sample_line2');
  await runtime.stopSimulation();
  await page.setViewportSize({width:1280,height:800});
  await page.evaluate(()=>{App.i18n.setLanguage('ja'); document.body.classList.add('landing-hidden');App.setSidebarHidden(false,{persist:false});App.setTimelineHidden(false);});
  const listOpen = async()=>{
    if(!await page.locator('#btnOpenNodeList').isVisible()) await page.locator('#addNodePanel .panelHeader').click();
    const opened=page.waitForEvent('popup');
    await page.locator('#btnOpenNodeList').click();
    const list=await opened;
    await list.setViewportSize({width:1050,height:615});
    await list.waitForFunction(()=>document.querySelectorAll('#nodePropsBody .nodePropsTitle').length>2);
    await list.waitForFunction(()=>document.styleSheets.length>1);
    return list;
  };
  if(cycle==='09'){
    const list=await listOpen(), filter=list.locator('#nodePropsFilter');
    const target = await list.locator('.node-id-link').nth(1).textContent();
    const begin=performance.now();
    await filter.fill('#'+target);
    await list.waitForFunction(()=>document.querySelector('#nodePropsSummary').textContent.includes('#'+document.querySelector('#nodePropsFilter').value.slice(1)) || document.querySelectorAll('.node-id-link').length<145);
    metrics.ids=await list.locator('.node-id-link').allTextContents();
    metrics.queryMs=performance.now()-begin;
    await shot(list);
    assert.deepEqual(metrics.ids,[target]);
    await filter.fill('Shuttle Stage');
    await list.waitForFunction(()=>document.querySelectorAll('.node-id-link').length>1);
    await page.selectOption('#workspaceLanguageSelect','en');
    await filter.fill('#'+target);
    await list.waitForFunction(()=>document.querySelectorAll('.node-id-link').length===1);
    assert.equal(await list.locator('.node-id-link').textContent(),target);
  }
  if(cycle==='10'){
    const list=await listOpen(), filter=list.locator('#nodePropsFilter');
    const count=await list.locator('.node-id-link').count();
    await list.locator('.node-id-link').nth(1).click();
    await filter.fill('no_match');
    await list.locator('.nodePropsEmptyHint').waitFor();
    metrics.hint=await list.locator('.nodePropsEmptyHint').textContent();
    metrics.summary=await list.locator('#nodePropsSummary').textContent();
    await shot(list);
    await filter.press('Escape');
    await list.waitForTimeout(150);
    metrics.restored=await list.locator('.node-id-link').count();
    assert.equal(metrics.restored,count);
    assert.match(metrics.hint,/検索/);
    assert.doesNotMatch(metrics.summary,/filter|selected/);
    await filter.fill('no_match');
    await list.locator('.nodePropsEmptyHint').waitFor();
    await page.selectOption('#workspaceLanguageSelect','en');
    await list.getByRole('button',{name:'Clear search'}).click();
    await list.waitForFunction(n=>document.querySelectorAll('.node-id-link').length===n,count);
    assert.equal(await filter.evaluate(el=>el===document.activeElement),true);
  }
  assert.deepEqual(errors,[]);
} finally {
  metrics.elapsedMs=performance.now()-started;
  metrics.errors=errors;
  console.log(JSON.stringify(metrics));
  await runtime.close();
}
