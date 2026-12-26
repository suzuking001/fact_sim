# 機能別コード案内

該当する行の入口だけ確認し、関連ファイルは必要になった時点で読む。パスはリポジトリ root 基準。実装を移動したら該当行を更新する。

## アプリ

| 機能 | 最初に確認するファイル | 必要時の関連ファイル |
| --- | --- | --- |
| 起動・script 読込順 | `index.html` | `js/app.js`, `js/core.js`, `js/app/state.js`, `js/app/graph-init.js` |
| ダブルクリックでローカル HTTP 起動 | `Start_FactSim.bat` | `scripts/start-factsim.ps1`（Python 3・localhost 限定サーバー・既存サーバー再利用） |
| 全体 UI・画面切替・左メニューのタブ | `js/app/ui.js`, `js/app/workspace-ui.js` | `index.html`（タブとメニュー）、`js/app/landing.js`, `css/design-system.css`, `css/app.css`, `css/workspace.css` |
| 日本語・英語切替（初回はブラウザ設定、未対応時は日本語） | `js/app/i18n.js`, `js/app/i18n-translations.js` | `css/i18n.css`, `index.html`（言語選択）、`docs/i18n.md`, `mcp/scripts/test-i18n.mjs` |
| 3D設備の配置・アニメーション選択・表示設定・Camera・GLB | `js/view3d/View3DController.js`, `js/view3d/FactoryLayout3D.js`, `js/visualization/VisualizationAdapter.js` | `js/view3d/SpatialBinding.js`, `js/view3d/FactoryEditor3D.js`, `js/view3d/TransformGizmo3D.js`, `js/view3d/FactoryEditorUI.js`, `js/view3d/*Renderer3D.js`, `js/view3d/CameraController.js`, `js/view3d/ModelLoader.js`, `js/vendor/three/README.md`, `docs/view3d.md`（検証は`mcp/`で`npm run test:3d`） |
| 3D設備・エンティティのアニメーション | `js/view3d/FactoryEditorUI.js`, `js/view3d/EquipmentAnimationController.js`, `js/view3d/WorkRenderer3D.js` | `js/view3d/RobotAnimator.js`, `js/view3d/WeldingCellAnimator.js`, `js/view3d/AGVAnimator.js`, `js/view3d/ConveyorAnimator.js`, `js/view3d/WorkerAnimator.js`, `js/view3d/WorkerCargo3D.js`, `js/view3d/SpatialBinding.js`, `mcp/scripts/test-equipment-animation.mjs`, `docs/view3d.md` |
| AI Assistant・Provider・Tool・生成設定 | `js/ai/ui/ai-chat-panel.js`, `js/ai/agent/factsim-agent.js` | `js/ai/generation-settings.js`, `js/ai/providers/*`, `js/ai/tools/*`, `js/ai/models/model-registry.js`, `css/ai-assistant.css`, `docs/ai-assistant.md` |
| AI 停滞調査・全体状態・実時間計測 | `js/ai/tools/simulation-diagnostics.js` | `js/ai/agent/system-prompt.js`, `mcp/scripts/test-ai-assistant.mjs`, `mcp/scripts/test-ai-scenarios.mjs`（実Ollama・10質問） |
| AI 取り消し保護・テンプレート検査・追加10指示 | `js/ai/tools/tool-registry.js`, `js/ai/tools/factsim-tools.js` | `mcp/scripts/test-ai-scenarios.mjs --suite=extended`、`docs/ai-assistant.md` |
| AI 一括編集・接続解除・削除再接続・複製・相対移動 | `js/ai/tools/editing-tools.js` | `mcp/scripts/test-ai-scenarios.mjs --suite=editing`（編集指示21–30）、`js/ai/tools/tool-registry.js` |
| 選択・基本設定・詳細とノード一覧の別ウィンドウ | `js/app/workspace-ui.js`, `js/app/entity-ui.js`, `js/app/selection-inspector.js`, `js/app/node-props-panel.js`, `js/app/timeline-init.js` | `js/app/selection.js`, `js/app/details-ui.js`, `css/details.css` |
| Entity・内容物・型 | `js/app/entity-ui.js`, `js/nodes/entity_model.js` | `js/nodes/basic_node.js`, `js/nodes/entity_source.js`, `js/nodes/entity_store.js`, `docs/entity-model-ja.md`, `docs/entity-hierarchy-ja.md` |
| Flow 設定・Add メニュー・配線のドラッグ編集 | `js/app/flow-view.js`, `js/app/flow-model.js` | `js/app/sim.js`（開始後の編集時に実行状態を初期化）、`css/flow-view.css`, `docs/flow-cycle-ja.md`（Join / Fork・接続操作）、`mcp/scripts/test-flow-v2-wiring.cjs` |
| Flow Sensor のノード内グラフ・拡大モーダル・別ウィンドウ表示 | `js/nodes/basic_node.js`, `js/app/sensor-chart-ui.js` | `css/sensor-chart.css`, `js/app/flow-runtime.js` |
| Flow 実行・搬送・Recovery・Fork の複製出力・Joinでの同一Type/ID合流 | `js/app/flow-runtime.js` | `js/nodes/basic_node.js`, `js/app/work-sampling.js`（ワーク行の共有サンプリング）, `js/link-anim.js`, `mcp/scripts/test-flow-v2-runtime.cjs`, `mcp/scripts/test-flow-v2-fanout.cjs`, `mcp/scripts/test-flow-v2-join.cjs` |
| Flow ノード内の状態・条件成立・経過時間 | `js/app/flow-status.js` | `js/app/flow-view.js`, `mcp/scripts/test-flow-v2-status.cjs` |
| ノード定義・追加メニュー | `js/nodes/<対象ノード>.js`, `js/app/node-catalog.js` | `js/app/node-definition-editor.js`, `config/node-definitions.json`, `js/nodes/register.js`, `js/nodes/menu.js`, `js/nodes-config.js`、[設備ノードの状態に関する参考資料](equipment-node-state-reference.csv) |
| リンク・編集履歴・表示位置 | `js/app/graph-links.js`, `js/app/history.js` | `js/app/fit.js`, `js/app/background-layout.js` |
| 保存・読込・example | `js/app/file-io.js`, `js/app/examples.js` | `sample/<対象example>.json`, `sample/<対象example>.js`, `docs/sample-line2-ja.md`（4型の構成・分岐設定） |
| シミュレーション操作・基準 engine | `js/app/sim.js`, `js/app/engine.js` | `js/core.js`（速度変更・時計・実時間倍率）, `js/app/stop-groups.js`。自動最適化では基準 engine を変更しない |
| event-fast | `js/app/engine-fast-runtime.js`, `js/app/engine-fast-mode.js` | `js/app/engine-fast-compiler.js`（Flow 同期メンバー・接続索引の事前計算）, `js/app/engine-fast-kernels.js`（出力参照の再利用）, `js/app/engine-fast-compat.js`, `js/app/flow-runtime.js`（同期表・状態/空き確認・表示履歴・静的経路・数量を展開しない Source 選択） |
| Engine Test・benchmark | `js/app/engine-test.js`, `js/app/benchmark.js` | runtime group 01、`docs/agent-operations.md` の Engine Test 節、`mcp/scripts/test-engine-selection.mjs`（3エンジン登録・旧設定の移行・MCP・全 engine parity）、`mcp/scripts/test-engine-fast-flow.mjs`（Flow 同期・全 engine parity、`--hot-paths` / `--topology` / `--scheduling` で追加高速化も検証）、`mcp/scripts/test-engine-fast-hot-paths.cjs`（境界時刻・履歴の重複/退避/復元）、`mcp/scripts/test-engine-fast-topology.cjs`（配線変更・動的設定・空き確認・復元・Reset）、`mcp/scripts/test-engine-fast-scheduling.cjs`（Source 数量・順序・内容・編集・復元・Reset）、`mcp/scripts/benchmark-engine-fast-flow.mjs`（各5回、追加オプションで方式を比較。`--scheduling` は数量10万の Source も測定） |
| タイミングチャート・設備比較 | `js/app/timeline-init.js`, `js/timeline.js` | `js/app/timeline-comparison.js`、runtime group 01 / 05 の CSV 処理 |

### 状態の所有者と読み取り先

| データ | 所有者と参照方法 |
| --- | --- |
| モデル、接続、編集履歴 | モデルの正本は `App.graph`。通常の保存は `App.serializeGraphDataForSave`、読み込みは `App.applyGraphData` を使う。非同期読込の順序は `state.js` の `bumpGraphLoadRevision` と `getGraphLoadRevision` が管理する。`history.last` は Undo スタックの末尾から得る。 |
| シミュレーション時刻と実行状態 | `core.js` の `simNow` と `isSimRunning` を参照する。`App.graph.status` は LiteGraph に実行状態を伝える。`sim.js` がエンジンを実行し、時刻が進んだ後のモデル再描画は `graph-init.js` の `App.redrawModelAfterSimulationStep` が行う。 |
| 設備、ワーク、生産実績 | 実行中の工程は `App.FlowRuntime`、ワークのインスタンスは `App.runtimeInstancesForGraph(graph)` が管理する。設備の表示状態と生産実績はシミュレーション結果を参照する。タイミングチャートは結果の記録と表示を担う。 |
| 選択、3D配置と描画 | モデルの選択は LiteGraph のキャンバスが管理する。設備やワークの状態と時刻は `VisualizationAdapter` から3D側へ渡す。`factory3d` は配置・経路形状を保持する。計算に使う工程や接続は `App.graph` が決める。 |
| AI会話とモデル操作 | `js/ai/providers/` が通信を担当する。会話とツール呼び出しは `factsim-agent.js`、モデル操作は `js/ai/tools/` が担当する。MCP は別の入口として `FactSimRuntime` を介し、ブラウザのモデルを操作する。 |

## MCP・自動運用

| 機能 | 入口 | 必要時の関連ファイル |
| --- | --- | --- |
| ツール名・引数・登録 | `mcp/src/server/register-ai-tools.ts` | `mcp/src/server/tool-helpers.ts`, `mcp/src/server/create-mcp-server.ts`, `mcp/src/index.ts` |
| runtime 組立・型 | `mcp/src/fact-sim-runtime.ts` | `mcp/src/runtime/runtime-types.ts`, `mcp/src/runtime/runtime-advanced-types.ts` |
| 夜間最適化 | `mcp/package.json`, `mcp/scripts/auto-improve.mjs` | `automation/jobs/event-fast.optimize.json`, `mcp/scripts/auto-optimize-event-fast.mjs`, `mcp/scripts/auto-patch-event-fast.mjs` |
| 夜間修正・監視 | `mcp/scripts/auto-fix-runner.mjs` | `mcp/scripts/watch-auto-improve-status.mjs`, `mcp/scripts/watch-auto-optimize-status.mjs` |

### 番号付き runtime の対応表

配置は `mcp/src/runtime/runtime-methods-group-NN.ts`。番号は機能単位と完全には一致しないため、目的に合うメソッドを検索して読む。

| NN | 主な役割 | 検索するメソッド例 |
| --- | --- | --- |
| 01 | example 実行・テスト・benchmark・KPI | `loadExample`, `runEngineTests`, `runBenchmark`, `getKpiSummary` |
| 02 | シナリオ比較・モード・乱数・リセット | `runScenarioMatrix`, `listExamples`, `setSimulationMode`, `setRandomSeed`, `clearGraph` |
| 03 | リンク修復・一定時間実行 | `repairGraphLinks`, `runSimulationFor` |
| 04 | ボトルネック・snapshot・graph JSON・概要 | `getBottleneckReport`, `captureSnapshotPng`, `importGraphJson`, `getGraphOverview` |
| 05 | ファイル保存・HTML/CSV export・ノード型 | `saveGraphJson`, `exportEmbeddedHtml`, `saveTimelineCsv`, `describeNodeType` |
| 06 | blueprint・ボトルネック最適化 | `buildGraphFromBlueprint`, `optimizeLineByBottleneck` |
| 07 | 目標・レイアウト制約・実験計画 | `setTaktTargetAndObjective`, `validateLayoutRules`, `runDesignOfExperiments` |
| 08 | ノード追加・ポート種別による接続 | `addNode`, `getNodePorts`, `connectNodesByPortKind` |
| 09 | ノード更新・接続・削除 | `updateNode`, `connectNodes`, `disconnectNodes`, `removeNode` |
| 10 | 候補評価・順位・CSV 解析・終了 | `evaluateCandidateGraph`, `rankCandidateGraphs`, `parseTimelineCsv`, `close` |
| 11 | graph JSON・ポート正規化・最適化補助 | `parseGraphJsonObject`, `selectPortSlot`, `canonicalizeSerializedLinks`, `resolveDoeTargetNodeIds` |
| 12 | 実験組合せ・スコア・引数正規化 | `buildDoeCombinations`, `computeObjectiveScore`, `sanitizeWallMs` |
| 13 | browser/runtime 起動・再読込・パス・配信 | `reloadPage`, `ensureReady`, `initialize`, `ensureStaticServer` |
| 14 | Entity 型・内容物・フロールール・移行 | `listEntityTypes`, `getNodeContents`, `setNodeFlowRules`, `migrateCurrentGraphToBasic` |

## 検索・検証の入口

```powershell
# 名前を探し、ヒットしたファイルの必要範囲だけ読む
rg -n 'runEngineTests' mcp/src/runtime/runtime-methods-group-01.ts
rg -n 'キーワード' js/app -g 'engine-fast*.js'
```

必須検証は root の `AGENTS.md` に従う。MCP の型チェックは `mcp/` で `npm run check`、build は `npm run build`。engine/parity は MCP の `engine_test` で quick を実行する。フローの実行・合流・配線は `mcp/scripts/test-flow-v2-{runtime,join,wiring}.cjs` で確認できる。

モデルの編集・保存・再読込と画面切り替えは `node mcp/scripts/test-model-workflow.mjs` で確認できる。`mcp/` の `npm run test:3d` は、設備・ワークの表示と同一モデルの3D表示有無による固定ステップ実行結果を検証する。AIの模擬接続は `node mcp/scripts/test-ai-assistant.mjs` で確認できる。Edge がない環境では `FACTSIM_AI_TEST_BROWSER` に Chromium の実行ファイルを指定する。

`index.html` は script を直接参照する。ファイル移動時は読込順・export 内の参照・この案内を確認する。通常の修正でフォルダ全体を再編しない。
