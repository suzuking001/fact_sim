import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FactSimRuntime } from '../dist/fact-sim-runtime.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const runtime = new FactSimRuntime({ repoRoot, preferredPort:0 });
const report = { checks:[], pageErrors:[] };
const output = process.env.FACTSIM_I18N_REPORT_DIR || path.join(repoRoot, 'artifacts/i18n');
await fs.mkdir(output, { recursive:true });
await fs.mkdir(path.join(repoRoot, 'tmp'), { recursive:true });
async function check(name, fn){
  await fn(); report.checks.push(name);
}
try {
  const page = await runtime.ensureReady();
  page.on('pageerror', error=>report.pageErrors.push(error.message));
  // Keep the existing Japanese UI checks independent of the machine's browser locale.
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'languages',{ get:()=>['ja-JP','en-US'] });
    Object.defineProperty(navigator,'language',{ get:()=>'ja-JP' });
  });
  await page.evaluate(()=>localStorage.removeItem('fact-sim.language'));
  await runtime.reloadPage();
  await runtime.stopSimulation();
  await check('Japanese default, static text and accessible labels', async ()=>{
    await page.waitForFunction(()=>document.getElementById('btnReset').textContent === 'リセット');
    assert.equal(await page.getAttribute('html', 'lang'), 'ja');
    assert.equal(await page.locator('#landingLanguageSelect').inputValue(), 'ja');
    assert.equal(await page.locator('#aiChatInput').getAttribute('placeholder'), 'モデルについて質問したり、シミュレーションを依頼できます…');
    assert.equal(await page.locator('#btnAbout').getAttribute('aria-label'), 'FACT SIMについて');
    await page.screenshot({ path:path.join(repoRoot, 'tmp/i18n-landing-ja.png') });
  });
  await runtime.loadExample('simple');
  await page.evaluate(()=>{
    document.body.classList.add('landing-hidden');
    document.getElementById('appRoot').setAttribute('aria-hidden', 'false');
  });
  await page.waitForTimeout(300); // example loading schedules a fit after the workspace opens
  await check('Switching preserves graph, names, input and option values', async ()=>{
    await page.evaluate(()=>{
      App.graph._nodes[0].title = 'Start';
      document.getElementById('aiChatInput').value = '日本語の入力 / Start';
      App.__i18nBefore = JSON.stringify(App.serializeGraphData());
      App.__i18nOptionValues = Array.from(document.querySelectorAll('select')).map(el=>[el.id,Array.from(el.options).map(opt=>opt.value)]);
    });
    await page.selectOption('#workspaceLanguageSelect', 'en');
    await page.waitForFunction(()=>document.getElementById('btnReset').textContent === 'Reset');
    assert.equal(await page.getAttribute('html', 'lang'), 'en');
    assert.equal(await page.locator('#landingLanguageSelect').inputValue(), 'en');
    const snapshots = await page.evaluate(()=>({ before:JSON.parse(App.__i18nBefore), after:App.serializeGraphData() }));
    await fs.writeFile(path.join(repoRoot,'tmp/i18n-graph-comparison.json'),JSON.stringify(snapshots,null,2));
    assert.deepEqual(snapshots.after, snapshots.before);
    assert.equal(await page.evaluate(()=>JSON.stringify(Array.from(document.querySelectorAll('select')).map(el=>[el.id,Array.from(el.options).map(opt=>opt.value)])) === JSON.stringify(App.__i18nOptionValues)), true);
    assert.equal(await page.locator('#aiChatInput').inputValue(), '日本語の入力 / Start');
    assert.equal(await page.locator('#aiAttachBtn').textContent(), 'Attach images');
    await page.selectOption('#workspaceLanguageSelect', 'ja');
    await page.waitForFunction(()=>document.getElementById('btnReset').textContent === 'リセット');
    assert.equal(await page.evaluate(()=>JSON.stringify(App.serializeGraphData()) === App.__i18nBefore), true);
  });
  await check('New dialogs, status updates, raw data and reversible translations', async ()=>{
    await page.evaluate(()=>{
      const host = document.createElement('div'); host.id = 'i18nFixture';
      host.innerHTML = '<button>Save</button><span>Start</span><select><option>Free</option></select><pre>Start</pre><div data-i18n-ignore>Start</div>';
      document.body.append(host);
    });
    await page.waitForFunction(()=>document.querySelector('#i18nFixture button').textContent === '保存');
    assert.equal(await page.locator('#i18nFixture option').getAttribute('value'), 'Free');
    assert.equal(await page.locator('#i18nFixture pre').textContent(), 'Start');
    assert.equal(await page.locator('#i18nFixture [data-i18n-ignore]').textContent(), 'Start');
    await page.evaluate(()=>document.querySelector('#i18nFixture span').textContent = 'Stop');
    await page.waitForFunction(()=>document.querySelector('#i18nFixture span').textContent === '停止');
    await page.selectOption('#workspaceLanguageSelect', 'en');
    assert.equal(await page.locator('#i18nFixture span').textContent(), 'Stop');
    await page.evaluate(()=>document.getElementById('i18nFixture').remove());
  });
  await check('English preference persists after runtime reload', async ()=>{
    await runtime.reloadPage();
    await runtime.stopSimulation();
    assert.equal(await page.getAttribute('html', 'lang'), 'en');
    assert.equal(await page.locator('#btnReset').textContent(), 'Reset');
    const landingUrl = new URL(page.url()); landingUrl.searchParams.delete('skipLanding');
    await page.goto(landingUrl.toString(), { waitUntil:'networkidle' });
    await page.selectOption('#landingLanguageSelect', 'ja');
    await page.screenshot({ path:path.join(repoRoot, 'tmp/i18n-landing-ja.png') });
  });
  await page.locator('#landingNewBtn').click();
  await page.waitForFunction(()=>document.body.classList.contains('landing-hidden'));
  await runtime.stopSimulation();
  await runtime.loadExample('simple');
  await page.waitForTimeout(300);
  let detailsPopup;
  await check('Sidebar opens the node list separately and its rows open Flow details', async ()=>{
    await page.evaluate(()=>{
      App.entityModelForGraph(App.graph).list().forEach(type=>{ type.name = 'Save'; });
      App.graph._nodes[0].title = 'Popup test source';
    });
    assert.equal(await page.locator('#btnOpenNodeList').isVisible(),true);
    const listOpened = page.waitForEvent('popup');
    await page.locator('#btnOpenNodeList').click();
    const list = await listOpened;
    await list.waitForFunction(()=>document.title === 'ノード一覧 - FACT_SIM');
    assert.equal(await list.locator('#nodePropsBody > tr').count(), await page.evaluate(()=>App.graph._nodes.length));
    assert.equal(await page.locator('#timelineDock #nodePropsPanel, #timelineDock #selectionInspectorPanel').count(), 0);
    assert.equal(await page.locator('#timelineCanvas').isVisible(), true);
    await list.locator('#nodePropsFilter').fill('Popup test source');
    await list.waitForFunction(()=>document.querySelectorAll('#nodePropsBody .nodePropsInspectBtn').length === 1);
    const detailsOpened = page.context().waitForEvent('page');
    await list.locator('#nodePropsBody .nodePropsInspectBtn').click();
    detailsPopup = await detailsOpened;
    await detailsPopup.waitForFunction(()=>document.querySelector('.entityInspectorTab')?.textContent === 'フロー');
    assert.equal(await detailsPopup.locator('.flowSourceRow select option').first().textContent(),'Save');
    assert.equal(await detailsPopup.locator('.flowSourceRepeat').textContent(),' 生成順序を繰り返す');
    await list.locator('.workspacePopoutActions').getByRole('button',{name:'閉じる'}).click();
    assert.equal(await page.locator('#workspacePopoutPanels #nodePropsPanel').count(), 1);
    assert.equal(await page.locator('#timelineCanvas').isVisible(), true);
    await detailsPopup.screenshot({ path:path.join(repoRoot,'tmp/i18n-workspace-ja.png') });
  });
  await check('Details popout responds to language changes', async ()=>{
    const popup = detailsPopup;
    await popup.waitForFunction(()=>document.querySelector('.workspacePopoutTitle')?.textContent === '詳細');
    assert.equal(await popup.getAttribute('html','lang'),'ja');
    const dialogPromise = popup.waitForEvent('dialog');
    const confirmed = popup.evaluate(()=>confirm('Delete this node?'));
    const dialog = await dialogPromise;
    assert.equal(dialog.message(),'このノードを削除しますか？');
    await dialog.dismiss(); assert.equal(await confirmed,false);
    await page.selectOption('#workspaceLanguageSelect','en');
    await popup.waitForFunction(()=>document.querySelector('.workspacePopoutTitle')?.textContent === 'Details');
    assert.equal(await popup.getAttribute('html','lang'),'en');
    assert.equal(await popup.locator('.flowSourceRow select option').first().textContent(),'Save');
    await popup.close();
    await page.selectOption('#workspaceLanguageSelect','ja');
  });
  await check('Switch while running preserves simulation state', async ()=>{
    await runtime.startSimulation();
    await page.waitForFunction(()=>document.getElementById('btnStart').textContent === '一時停止');
    assert.equal(await page.locator('#btnStart').textContent(),'一時停止');
    const unchanged = await page.evaluate(()=>{
      const before = JSON.stringify(App.serializeGraphData());
      App.i18n.setLanguage('en');
      return isSimRunning() && before === JSON.stringify(App.serializeGraphData());
    });
    assert.equal(unchanged,true);
    assert.equal(await page.locator('#btnStart').textContent(),'Pause');
    await runtime.stopSimulation();
    await page.selectOption('#workspaceLanguageSelect','ja');
  });
  await check('Native confirmation uses current language and keeps its return value', async ()=>{
    const dialogPromise = page.waitForEvent('dialog');
    const resultPromise = page.evaluate(()=>confirm('Delete this node?'));
    const dialog = await dialogPromise;
    assert.equal(dialog.message(),'このノードを削除しますか？');
    await dialog.dismiss();
    assert.equal(await resultPromise,false);
  });
  await check('Language controls fit the sidebar in both languages', async ()=>{
    for(const language of ['en','ja']){
      await page.selectOption('#workspaceLanguageSelect',language);
      assert.equal(await page.locator('#nodeKindPickerLabel').textContent(),language === 'ja' ? 'ノードを選ぶ' : 'Choose a node');
      assert.equal(await page.locator('#btnAddNode').textContent(),language === 'ja' ? 'ノードを配置' : 'Place Node');
      assert.equal(await page.locator('#btnUndo').getAttribute('aria-label'),language === 'ja' ? '元に戻す' : 'Undo');
      assert.equal(await page.locator('#btnRedo').getAttribute('aria-label'),language === 'ja' ? 'やり直す' : 'Redo');
      const headings = await page.locator('#sidebar details.modelMenuGroup > summary h2').allTextContents();
      assert.deepEqual(headings,language === 'ja'
        ? ['ファイル','編集','分析','設定','編集','表示','設定']
        : ['File','Edit','Analysis','Settings','Edit','Display','Settings']);
      assert.equal(await page.evaluate(()=>{
        const control = document.getElementById('workspaceLanguageSelect').getBoundingClientRect();
        const sidebar = document.getElementById('sidebar').getBoundingClientRect();
        const widths = Array.from(document.querySelectorAll('#workspaceTabs button'), tab => tab.getBoundingClientRect().width);
        return control.left >= sidebar.left && control.right <= sidebar.right && Math.max(...widths) - Math.min(...widths) < 1;
      }),true);
    }
    await page.screenshot({ path:path.join(repoRoot,'tmp/i18n-workspace-ja.png') });
  });
  await check('Factory 3D editor labels switch without changing its control values', async ()=>{
    assert.equal(await page.locator('#visualizationTabGraph').textContent(), 'モデル');
    await page.locator('#visualizationTab3D').click();
    await page.waitForFunction(()=>App.view3d.viewer?.active);
    await page.locator('#view3dEquipment').selectOption({index:1});
    await page.locator('#view3dMove').click();
    const summary = page.locator('#factory3dEditor summary');
    assert.equal(await summary.textContent(),'位置と角度');
    await summary.click();
    const animation = page.locator('#view3dAnimation');
    const before = await animation.inputValue();
    assert.equal(await page.locator('#workspace3DMenu').evaluate(panel => panel.scrollWidth <= panel.clientWidth + 1), true);
    assert.equal(await animation.locator('[value="robot"]').textContent(),'多関節ロボット');
    await page.selectOption('#workspaceLanguageSelect','en');
    assert.equal(await page.locator('#visualizationTabGraph').textContent(),'Model');
    assert.equal(await summary.textContent(),'Position and angle');
    assert.equal(await animation.inputValue(),before);
    await page.selectOption('#workspaceLanguageSelect','ja');
    await page.locator('#visualizationTabGraph').click();
  });
  await check('No-storage environments use browser language and can switch', async ()=>{
    const fixture = await page.context().newPage();
    await fixture.setContent('<html><body><button>Start</button></body></html>');
    await fixture.evaluate(()=>{
      Object.defineProperty(navigator,'languages',{ get:()=>['en-GB'] });
      Object.defineProperty(window,'localStorage',{ get:()=>{ throw new Error('Storage unavailable'); } });
    });
    await fixture.addScriptTag({ content:await fs.readFile(path.join(repoRoot,'js/app/i18n-translations.js'),'utf8') });
    await fixture.addScriptTag({ content:await fs.readFile(path.join(repoRoot,'js/app/i18n.js'),'utf8') });
    assert.equal(await fixture.getAttribute('html','lang'),'en');
    assert.equal(await fixture.locator('button').textContent(),'Start');
    await fixture.evaluate(()=>App.i18n.setLanguage('ja'));
    assert.equal(await fixture.locator('button').textContent(),'開始');
    await fixture.close();
  });
  await check('Browser language order, fallback and saved manual overrides', async ()=>{
    const translations = await fs.readFile(path.join(repoRoot,'js/app/i18n-translations.js'),'utf8');
    const localization = await fs.readFile(path.join(repoRoot,'js/app/i18n.js'),'utf8');
    const cases = [
      { languages:['en-US','ja-JP'], expected:'en' },
      { languages:['ja-JP','en-US'], expected:'ja' },
      { languages:['fr-FR','en-GB','ja'], expected:'en' },
      { languages:['de-DE','ja','en'], expected:'ja' },
      { languages:['fr-FR','de-DE'], expected:'ja' },
      { languages:[], browserLanguage:'en-AU', expected:'en' },
      { languages:[], browserLanguage:undefined, expected:'ja' },
      { languages:['EN-us'], expected:'en' },
      { languages:['en-US'], saved:'ja', expected:'ja' },
      { languages:['ja-JP'], saved:'en', expected:'en' },
      { languages:['en-US'], saved:'invalid', expected:'en' }
    ];
    for(const scenario of cases){
      const fixture = await page.context().newPage();
      try {
        await fixture.setContent('<html><body><button>Start</button></body></html>');
        await fixture.evaluate(({ languages,browserLanguage,saved })=>{
          Object.defineProperty(navigator,'languages',{ get:()=>languages });
          Object.defineProperty(navigator,'language',{ get:()=>browserLanguage });
          const values = new Map(saved ? [['fact-sim.language',saved]] : []);
          Object.defineProperty(window,'localStorage',{ value:{
            getItem:key=>values.get(key) ?? null,
            setItem:(key,value)=>values.set(key,value),
            removeItem:key=>values.delete(key)
          } });
        },scenario);
        await fixture.addScriptTag({ content:translations });
        await fixture.addScriptTag({ content:localization });
        assert.equal(await fixture.getAttribute('html','lang'),scenario.expected,JSON.stringify(scenario));
        assert.equal(await fixture.evaluate(()=>localStorage.getItem('fact-sim.language')),scenario.saved ?? null,'Auto selection must not be saved');
        const manual = scenario.expected === 'ja' ? 'en' : 'ja';
        await fixture.evaluate(language=>App.i18n.setLanguage(language),manual);
        assert.equal(await fixture.getAttribute('html','lang'),manual);
        assert.equal(await fixture.evaluate(()=>localStorage.getItem('fact-sim.language')),manual);
        await fixture.evaluate(()=>{
          localStorage.removeItem('fact-sim.language');
          dispatchEvent(new StorageEvent('storage',{ key:'fact-sim.language',newValue:null }));
        });
        const auto = scenario.languages.find(locale=>/^(ja|en)(-|$)/i.test(locale))?.slice(0,2).toLowerCase() ||
          (!scenario.languages.length && scenario.browserLanguage?.slice(0,2)) || 'ja';
        assert.equal(await fixture.getAttribute('html','lang'),auto);
        assert.equal(await fixture.evaluate(()=>localStorage.getItem('fact-sim.language')),null,'Storage synchronization must not save an auto choice');
      } finally { await fixture.close(); }
    }
    report.browserLanguageCases = cases.length;
  });
  // Save untranslated presentation text for localization coverage review.
  const remaining = await page.evaluate(()=>{
    const results = new Set(), walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const node = walker.currentNode, text = node.data.trim().replace(/\s+/g,' ');
      if(/[A-Za-z]{3}/.test(text) && !node.parentElement.closest('script,style,pre,code,[data-i18n-ignore],.aiMessageBody')) results.add(text);
    }
    return [...results].sort();
  });
  await fs.writeFile(path.join(repoRoot,'tmp/i18n-untranslated.json'), JSON.stringify(remaining,null,2));
  assert.deepEqual(report.pageErrors, []);
} finally {
  await fs.writeFile(path.join(output,'verification.json'), JSON.stringify(report,null,2));
  await runtime.close();
}
console.log(`i18n: ${report.checks.length} checks passed; ${report.pageErrors.length} page errors`);
