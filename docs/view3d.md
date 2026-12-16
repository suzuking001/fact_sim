# FactSim 3D Factory World

左メニューの **Graph** と **3D** タブでキャンバスを切り替えます。スマートフォンでは下部の **メニュー** からタブを選び、**キャンバス** で表示に戻ります。Simulation Coreの状態・Entity ID・進捗を読み取り、独立した工場配置と搬送経路に表示します。Equipmentは多関節ロボット、Transport RouteはAGVを既定のアニメーションにします。GLB AnimationGroupの制御やConveyor / Machine専用アニメーションは今後の拡張対象です。

## 操作

- 左メニューの **3D → レイアウトを編集** で配置ツールを開きます。シミュレーション中は設備の選択とカメラ操作ができます。配置編集は停止中に使えます。
- 編集中は左クリックで選択、左ドラッグで地面上を移動します。Move / Rotate / ScaleでBabylon Gizmoを切り替えます。数値入力ではXYZの位置・角度・倍率をまとめて適用できます。
- 中ボタンを押してドラッグすると回転します。Shift＋中ボタン、または中＋右ボタンを押してドラッグするとパンします。ホイールでズームします。操作ガイドは左メニューの **3D → マウス操作** にあります。
- 設備を選ぶと、その設備を支点に回転します。支点は画面上の位置を保ちます。空いている場所を左クリックすると選択を解除し、画面中央を支点に戻します。
- WASDは地面に沿った移動、Shift＋WASDは高速移動です。
- Q / E：選択物をY軸回転。Esc：ドラッグ・配置・経路点追加をキャンセル。
- グリッドはオフ / 0.1 / 0.25 / 0.5 / 1 m、角度はスナップなし / 15 / 30 / 45 / 90°。
- Ctrl / Cmd+D：関連付けを持たない設備コピー。Delete：3D設備または選択経路点だけを削除。Graph Nodeは残ります。
- Ctrl / Cmd+Z、Ctrl / Cmd+Y（またはShift+Z）：3D配置のUndo / Redo。移動・回転・倍率・作成・削除・複製・モデル変更・Binding・Port・Routeを独立して履歴管理します。
- Graphと3Dのキャンバスでは、**F** で選択中のノードや設備にフォーカスし、**H** で全体を表示します。キーの案内は画面下部に表示されます。
- ラベルと接続の表示は左メニューで切り替えます。ノードに関連付けられた設備はグラフと選択を同期します。閲覧中はCtrl / Cmdクリックで追加選択できます。

Equipment Libraryでカテゴリから設備やWall / Fence / Table / Columnを選び、**Place on ground → 地面をクリック**で配置します。半透明のプレビューがスナップ位置に追従します。配置物は`nodeId:null`の装飾で、Bind to nodeから既存Nodeに関連付けられます。同じNodeに複数の設備はBindingせず、再Binding時には以前の設備を装飾に戻します。Existing node → Create / select 3D objectは既存の関連設備を選択し、削除済みなら再作成します。

## 標準アニメーション

Machine / Equipment / Generic / Robot / Robot Cell / Welding / Inspection / Pressは、6関節のprimitiveロボットを既定表示します。旧Projectの空のanimationも移行します。Source / Sink / Bufferや建築物は対象外です。EDITのEquipment animationでMulti-joint robot / Noneを選べます。登録GLBが読み込まれた設備では、そのモデルを表示します。

標準工程では、受け取ったWorkを1個ずつ処理します。Workは実際の処理進捗に同期してInput → 加工位置 → Outputへ移り、届く位置ではロボットのToolにAttachします。ロボットの状態はLOAD / PROCESS / UNLOADです。搬送中のWorkはAGVが保持し、受入設備のロボットはWorkが設備に入ってから動きます。停止中やIDLEでは動作をループしません。台座の表示灯は設備状態の共有パレットを使います。Recoveryの完了信号は3DのWorkとして表示しません。

RouteのTransportはAGVが既定です。Workを搬送する間だけAGVを表示します。Workと同じ折れ線上を移動し、向きを経路に合わせ、WorkをloadAnchorにAttachします。車体は床面を走り、リフトがWorkの高さに追従します。AGV / Carrier / Conveyorとして配置した設備の処理時間は搬送進捗として表示します。Multi-joint robotを明示した設備と通常Equipmentでは、処理時間を設備内の加工に使います。旧Projectから配置を初めて生成するときは、Transport Routeなどの搬送ノードをAGVとして配置します。Coreで瞬時に移るWorkは受渡先に即時同期します。

TransportをWork onlyにすると、搬送中のWorkだけを表示します。設定は`objects.animation.type`（robot / none）と`routes.transport`（agv / direct）に保存し、明示したNone / Work onlyを保持します。FASTESTでは描画を停止し、再開時に最新状態へ同期します。ResetではWorkのAttachと車両状態を整理します。

## PortとRoute

Local portsには設備原点からのXYZを保存します。`input` / `output`は既定値、Logical Port ID（例：`input-1` / `output-1`）は特定ポートを上書きします。位置はLocal Scale → Rotation → World Positionの順に変換します。Rotationは度数、BabylonのYaw / Pitch / Rollに対応します。

Physical routeからConnectionを選び、**Add point → 地面をクリック**で中間点を追加します。オレンジの点をドラッグするか、World positionのXYZで編集できます。Delete pointは選択点、Straightは中間点すべてを削除します。地面での追加・ドラッグは高さを保ち、高さは数値入力で調整します。

経路端点は常に送出設備OUTと受入設備INです。中間点はworld座標で保存し、設備を動かしても中間点は動きません。Workは既存`WorkLinkAnimator.sample()`のEntity IDとLogical Connectionの進捗を使い、折れ線の長さに沿って移動します。描画補間も同じ折れ線上で行い、角を直線でショートカットしません。待機Workは関連設備の送出Portを使います。3D設備が削除されたNodeやBindingのないNodeのWorkは3Dから省略され、シミュレーションは従来どおり進みます。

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

旧Projectには各Nodeの初回だけGraph矩形中心から配置を生成します（100 graph pixels = 1 m、Graph Y → World Z）。旧`view3d` / `properties.view3d`のheight / rotation / scale / kind / modelも初回に移行します。それ以降の正本はFactoryLayout3Dで、Graph座標やサイズの編集は配置へ影響しません。削除された3D設備は`suppressedNodeIds`で自動再生成を防ぎます。Simulation ResetとGraphのUndo / Redoも現在の工場配置を保持します。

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
- FactoryEditor3D / FactoryEditorUI / RouteEditor3D：入力、ライブラリ・数値フォーム、経路ハンドル。編集時にCoreへ変更を加えません。
- Viewer3D：Scene / Camera / Node / Connection / Work / Label / Modelの責務を分離。描画snapshotは最大20回/秒。schemaVersion 2の`nodes`は設備、`logicalNodes`はLogical Node、`works`はworld `position`とLogical進捗です。

Babylon.js 9.29.0はローカル固定配信し初回3D表示時に読みます。glTF loaderもモデル使用時だけ読みます。Graph表示・非表示タブ・FASTESTではrender loopを停止し、再開時に最新の状態へ同期します。Sceneは切替時に再利用します。dispose時に入力listener、observer、Gizmo、route handle、timer、mesh、material、engineを解放します。WebGPUはengineFactory、床画像はSceneManager.setGroundTextureが拡張点です。

## 検証

変更したJSの`node --check`、`mcp/`で`npm run check`と`npm run build`後、`node scripts/test-view3d.mjs`と`node scripts/test-factory-world.mjs`を実行します。前者は既存ビュー・選択・GLB・モバイル・負荷停止・エラー回復、後者は独立座標・実マウス編集・カメラ・履歴・Binding・Transform・Port・Route・Work移動・保存・Reset・PLAY保護を実ブラウザで確認します。`node scripts/test-equipment-animation.mjs`は既定設定の移行、ロボットの関節・処理同期・Work追従、AGVの経路・向き・荷台追従、実Core同期、停止・FASTEST・Reset・保存を確認します。結果は`artifacts/view3d/`と`artifacts/factory3d/`、確認画像は`tmp/`です。Engine Test quickはdt / event / event-fast、全example、strict final parityで確認します。
