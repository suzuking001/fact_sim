# FactSim 3D Factory World

左メニューの **Graph** と **3D** タブでキャンバスを切り替えます。スマートフォンでは下部の **メニュー** からタブを選び、**キャンバス** で表示に戻ります。Simulation Coreの状態・Entity ID・進捗を読み取り、独立した工場配置と搬送経路に表示します。Equipmentは多関節ロボット、Transport RouteはAGVを既定のアニメーションにします。GLB AnimationGroupの制御やConveyor / Machine専用アニメーションは今後の拡張対象です。

## 操作

1. **Graph** でノードを追加して接続します。配置を確定する前に3Dへ切り替えると、追加はキャンセルされます。
2. **3D** で設備をクリックするか、左メニューの **設備** から名前とノード番号で選びます。選択はGraphと同期します。
3. **アニメーション** から **多関節ロボット**、**AGV**、**ワークのみ**、**なし** を選ぶと、表示にすぐ反映されます。搬送は選んだ設備の前工程から始まります。
4. **設備を移動** を押して設備を左ドラッグします。回転ボタンで向きを変え、**位置と角度** で水平位置（X・Z）、高さ、角度を指定できます。**移動を終了** で通常のカメラ操作に戻ります。
5. **表示設定** でラベルと接続線の表示を切り替えます。

シミュレーション中も設備の選択、カメラ操作、表示設定ができます。配置とアニメーションを変えるには停止します。配置とアニメーションの履歴はGraphの履歴と独立しています。ボタンまたはCtrl / Cmd＋Zで取り消し、Ctrl / Cmd＋YまたはCtrl / Cmd＋Shift＋Zでやり直せます。

- 左ドラッグで平行移動、中ボタンドラッグで回転、ホイールでズームします。配置編集中の平行移動はShift＋中ボタンドラッグです。Escでドラッグを取り消せます。
- 選択した設備を支点に回転・ズームします。空いている場所を左クリックすると選択が解除されます。
- Graphと3Dのキャンバスでは **F** で選択対象にフォーカスし、**H** で全体を表示します。3DではWASDで地面に沿って移動し、Shift＋WASDで高速移動します。

## 標準アニメーション

Machine / Equipment / Generic / Robot / Robot Cell / Welding / Inspection / Pressは6関節のロボットが既定です。旧プロジェクトの空のanimationも移行します。登録GLBが読み込まれた設備では、そのモデルを表示します。

Processは前工程からの受け取り開始から後工程待ちまでです。Workは前工程の中心から経由点を通って設備中心に到着し、後工程が受け取れるまでその位置で待ちます。ロボットは取り込み、加工、払い出しの順で動き、届く範囲ではハンドがWorkを保持します。Recoveryは受け渡し成立後に始まり、空のハンドが前工程側へ戻ります。復帰の信号はWorkを生成しません。

AGV / Carrier / ConveyorのProcessでは、経路の長さに沿ってWorkを運び、発車時に加速して到着時に減速します。搬送方法がAGVなら、車体は床面を移動し、荷台がWorkの高さに追従します。Recoveryでは同じ経路を空荷で戻ります。AGVとCarrierの停車位置は床面の色で表示します。

**ワークのみ** では車両を表示せずにワークを搬送します。設備ごとの選択は`objects.animation.type`に保存します。旧形式のAGV等では`none`がロボットなしの搬送を表すため、その場合は従来の`routes.transport`を参照し、明示的な **なし** は`static`として保存します。FASTESTでは描画を停止し、再開時に最新状態へ同期します。

## 受け渡しと経路

すべての入出力は上面から見て設備中心の1点に揃います。既存のファイルでは共通の受け渡し高さまたは出力ポートの高さを引き継ぎ、Y方向の倍率を適用します。保存済みのポート別の水平オフセットは適用しません。

経路は送出設備の中心から受入設備の中心までです。中間点はワールド座標で保存され、設備を移動しても位置を保ちます。描画の合間に工程が切り替わった場合も、経由点と設備中心を通るよう補間します。

## 保存と互換性

既存FactSim Project形式を保ち、LiteGraphの`extra.factory3d`に保存します。

```json
{
  "extra": {
    "factory3d": {
      "schemaVersion": 1,
      "objects": [{
        "id": "node:42", "nodeId": 42, "name": "Robot Cell",
        "equipmentType": "robotCell", "model": "",
        "position": {"x": 10, "y": 0, "z": 5},
        "rotation": {"x": 0, "y": 90, "z": 0},
        "scale": {"x": 1, "y": 1, "z": 1},
        "dimensions": {"x": 3, "y": 1.8, "z": 2},
        "ports": {"input": {"x": -1.2, "y": 0.8, "z": 0}, "output": {"x": 1.2, "y": 0.8, "z": 0}},
        "animation": {"type": "robot"}
      }],
      "routes": [{"connectionId": 25, "transport": "agv", "points": [{"x": 5, "y": 0.8, "z": 8}]}],
      "settings": {"snap": 0.25, "rotationSnap": 15},
      "suppressedNodeIds": [], "nextId": 1
    }
  }
}
```

旧Projectには各Nodeの初回だけGraph矩形中心から配置を生成します（100 graph pixels = 1 m、Graph Y → World Z）。旧`view3d` / `properties.view3d`のheight / rotation / scale / kind / modelも初回に移行します。それ以降の正本はFactoryLayout3Dで、Graph座標やサイズの編集は配置へ影響しません。Graphで削除したノードは3Dの一覧と画面からも消えます。旧プロジェクトの装飾や非表示設定は保持します。Simulation ResetとGraphのUndo / Redoも現在の工場配置を保持します。

Model keyにはModelRegistryで登録したGLB / glTFを指定できます。未知のキー・読込失敗はprimitiveを維持します。モデルはm単位、設備原点・向きに合わせて用意します。GLB自体はProjectに同梱しません。File登録のモデルはページ再読込時に再登録が必要です。

```javascript
FactSim3D.models.register('robot', 'assets/3d/robot.glb');
App.factoryLayout3D.update('node:42', {model:'robot'});
// またはFactSim3D.models.register('local-equipment', selectedGlbFile)
```

## 構成とLifecycle

`Simulation Core → VisualizationAdapter.getLogicalState() → SpatialBinding + FactoryLayout3D → plain VisualizationState → Viewer3D`

- FactoryLayout3D：永続配置、Binding、Port / Route、独立Undo / Redo。BabylonやSimulation Entityを保持しません。
- VisualizationAdapter：Logical ID・状態・共有パレット・既存Work進捗を読みます。Graph座標はLogical Snapshotに含めません。
- SpatialBinding：設備TransformとLocal Portからworld位置を求め、Logical進捗をPhysical Routeに関連付けます。
- EquipmentAnimationController / RobotAnimator / AGVAnimator：モデル、関節、loadAnchor、WorkのAttach / Detachを管理します。NodeRenderer3Dは設備Transformと表示を担当します。
- FactoryEditor3D / FactoryEditorUI：設備選択、移動・回転、アニメーション設定。編集時にCoreへ変更を加えません。
- Viewer3D：Scene / Camera / Node / Connection / Work / Label / Modelの責務を分離。描画snapshotは最大20回/秒。schemaVersion 2の`nodes`は設備、`logicalNodes`はLogical Node、`works`はworld `position`とLogical進捗です。

Babylon.js 9.29.0はローカル固定配信し初回3D表示時に読みます。glTF loaderもモデル使用時だけ読みます。Graph表示・非表示タブ・FASTESTではrender loopを停止し、再開時に最新の状態へ同期します。Sceneは切替時に再利用します。dispose時に入力listener、observer、Gizmo、route handle、timer、mesh、material、engineを解放します。WebGPUはengineFactory、床画像はSceneManager.setGroundTextureが拡張点です。

## 検証

変更したJSの`node --check`、`mcp/`で`npm run check`と`npm run build`後、`node scripts/test-view3d.mjs`と`node scripts/test-factory-world.mjs`を実行します。前者は既存ビュー・選択・GLB・モバイル・負荷停止・エラー回復、後者は独立座標・実マウス編集・カメラ・履歴・回転・既存経路・Work移動・保存・Reset・PLAY保護を実ブラウザで確認します。`node scripts/test-equipment-animation.mjs`は既定設定の移行、ロボットの関節・処理同期・Work追従、AGVの経路・向き・荷台追従、実Core同期、停止・FASTEST・Reset・保存を確認します。結果は`artifacts/view3d/`と`artifacts/factory3d/`、確認画像は`tmp/`です。Engine Test quickはdt / event / event-fast、全example、strict final parityで確認します。
