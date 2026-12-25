# FactSim 3D Factory World

左メニューの **Graph** と **3D** タブでキャンバスを切り替えます。スマートフォンでは下部の **メニュー** からタブを選び、**キャンバス** で表示に戻ります。Simulation Coreの状態・Entity ID・進捗を読み取り、独立した工場配置と搬送経路に表示します。Equipmentは多関節ロボット、Transport Routeはワークのみ、Conveyorはコンベヤ、Bufferは待ち行列を既定のアニメーションにします。

## 操作

1. **Graph** でノードを追加して接続します。配置を確定する前に3Dへ切り替えると、追加はキャンセルされます。
2. **3D** で設備をクリックするか、左メニューの **設備** から名前とノード番号で選びます。選択はGraphと同期します。
3. **アニメーション** で設備の動きを選びます。ロボットとコンベヤの主色は設備ごとに **モデル色** で選べます。搬送は選んだ設備の前工程から始まります。
4. 選択した設備本体を左ドラッグすると高さを保って床面に沿って移動します。赤（X）・緑（Y、高さ）・青（Z）の矢印をドラッグするとその軸だけに沿って動きます。初期設定では0.25 m刻みで移動します。**設備を移動** を押すと、**位置と角度** から座標と角度を数値で指定できます。
5. **表示設定** でラベルと接続線の表示を切り替えます。**ラベル** は設備名と、ワークのID・タイプ名を表示します。
6. **床グリッド間隔（m）** で1マスの大きさを変更します。初期値は1 mで、小数も入力できます。設定値は同じブラウザで保持されます。

シミュレーション中も設備の選択、カメラ操作、表示設定ができます。配置とアニメーションを変えるには停止します。配置とアニメーションの履歴はGraphの履歴と独立しています。ボタンまたはCtrl / Cmd＋Zで取り消し、Ctrl / Cmd＋YまたはCtrl / Cmd＋Shift＋Zでやり直せます。

- 背景を左ドラッグしてカメラを平行移動、中ボタンドラッグで回転、ホイールでズームします。配置編集中の平行移動はShift＋中ボタンドラッグです。Escでドラッグを取り消せます。
- 選択した設備を支点に回転・ズームします。空いている場所を左クリックすると選択が解除されます。
- Graphと3Dのキャンバスでは **F** で選択対象にフォーカスし、**H** で全体を表示します。3DではWASDで地面に沿って移動し、Shift＋WASDで高速移動します。

## 標準アニメーション

Machine / Equipment / Generic / Robot / Robot Cell / Welding / Inspection / Pressは6関節のロボットが既定です。旧プロジェクトの空のanimationも移行します。標準ロボットの公称リーチはスケール1で2.655 mです。寸法や鋳物、モーター、配線の形状はFANUC R-2000iC/165Fの公式仕様と写真を参考にしています。[FANUC R-2000iC/165F](https://www.fanuc.eu/eu-en/product/robot/r-2000ic165f)

登録GLBが読み込まれた設備では、そのモデルを表示します。

多関節ロボットは自工程の中心を2/4とし、前工程と後工程の中心に向かってハンドを伸ばします。相手設備の中心まで届かない場合は、腕が届く端を0/4または4/4にします。1/4と3/4は、それぞれ端と自工程の中心の中間です。

| 状態 | ツール先端の動き |
| --- | --- |
| 前工程待ち | 1/4で待機 |
| 処理中 | 0/4でWorkを取得し、2/4を通って3/4へ移動 |
| 後工程待ち | Workを保持して3/4で待機 |
| 復帰中 | 4/4でWorkを置き、空のハンドが2/4を通って1/4へ戻る |

2/4では肘を曲げて腕を引き寄せ、ツール先端を第1軸の中心線上に保ったまま土台を回します。前後の設備に高低差がある場合も、第2軸を無理に開かずに届く位置で受け渡します。

Workの受け渡しはシミュレーションの工程遷移に同期し、3D表示では同じWorkを後工程へ引き継ぎます。

**コンベヤ** は、前工程から設備までの経路にベルトを表示し、`Process` の進捗に合わせてWorkを運びます。直線や折れ曲がった経路に使えます。搬送時間はGraph側で設定します。

**バッファ（待ち行列）** は、設備にあるWorkを枠内に並べ、設備ラベルに総数を表示します。枠が埋まっても総数に含めます。拡大すると、各ワークのIDとタイプを確認できます。受入条件や処理順はGraph側の設定に従います。

**ワークのみ** は、`Process` の進捗に合わせてワークを搬送経路に沿って移動させます。旧プロジェクトの設備AGVとAGV搬送経路は、経由点を引き継いで **ワークのみ** に移行します。設備ごとの選択は`objects.animation.type`に保存します。FASTESTでは描画を停止し、再開時に最新状態へ同期します。

## エンティティのアニメーション

シミュレーションを停止して、3Dの左メニューで **エンティティの種類** を選び、**エンティティのアニメーション** を設定します。選択はタイプごとにプロジェクトへ保存されます。

設備とエンティティには **標準色** と10色のプリセットがあります。エンティティは箱、AGVの車体、作業者のベストに選択色を反映します。作業者が持つ箱にも、中に入っているエンティティタイプの色を使います。

- **ボックス** はワークの標準表示です。ロボットやコンベヤの搬送に使えます。
- **AGV** はエンティティ自体が車両として床面の経路を走ります。
- **歩行する作業者** はヘルメット込みで約1.70 mです。移動方向に身体を向け、腕と脚を動かして床面を歩きます。

AGVと作業者の移動は既存の経路とシミュレーション進捗に従います。

作業者は Palletizing / DePalletizing などで直接内包するワークを箱として持ち、受け取り・受け渡し時に手を伸ばします。初期内容物は最初から手元に表示します。手元には最大4箱を並べ、作業者ラベルの `×N` に直接内包しているワークの総数を表示します。

## ロボットによるワーク加工工程

中央の治具を挟んで、溶接トーチ付きのロボットを2台配置します。前工程待ちはクランプを開き、2台とも治具から離れて待機します。ワークが治具に載るとクランプを閉じ、2台が左右から溶接します。加工後は2台が退避し、クランプが開いた治具上でワークが後工程を待ちます。後工程のロボットは治具からワークを取り出します。

2台の台座は前工程と後工程を結ぶ搬送線に対し、床面で直角に並びます。前後いずれかだけが接続されている場合は、接続された設備と治具の中心を基準にします。トーチは長い曲がりネックを持つCO₂/MAG向けの形状で、フランジから先端まで約0.45 mです。

クランプ・溶接・退避は設備の `Process` の進捗に連動します。動きを表示するには、工程に正の加工時間を設定してください。2台の外装は設備の **モデル色** で変更できます。

## 受け渡しと経路

床の格子はワールド座標のX・Z方向に1 m間隔です。設備のX・Z・高さはメートル単位で指定できます。

搬送経路の基準点は上面から見て設備中心に揃います。既存のファイルでは共通の受け渡し高さまたは出力ポートの高さを引き継ぎ、Y方向の倍率を適用します。ロボットの取得位置と置き位置は、この基準点を腕の可動範囲で調整した位置です。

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

- FactoryLayout3Dは設備配置、Binding、Port / Route、独立したUndo / Redoを管理します。
- VisualizationAdapter：Logical ID・状態・共有パレット・既存Work進捗を読みます。Graph座標はLogical Snapshotに含めません。
- SpatialBinding：設備TransformとLocal Portからworld位置を求め、Logical進捗をPhysical Routeに関連付けます。
- EquipmentAnimationController / RobotAnimator / ConveyorAnimatorは設備の動きとWorkの受け渡しを管理します。AGVAnimatorはAGVエンティティを描画します。NodeRenderer3Dは設備Transformと表示を担当します。
- FactoryEditor3D / TransformGizmo3D / FactoryEditorUI：設備選択、移動・回転、アニメーション設定。編集時にCoreへ変更を加えません。
- Viewer3D：Scene / Camera / Node / Connection / Work / Label / Modelの責務を分離。描画snapshotは最大20回/秒。schemaVersion 2の`nodes`は設備、`logicalNodes`はLogical Node、`works`はworld `position`とLogical進捗です。

Three.js r187をローカル配信し、3Dタブを初めて開くときに読み込みます。WebGL 2を使用します。GLTFLoaderはモデル使用時、DracoとBasis Universalのデコーダは対応する圧縮データがあるときに読み込みます。

シミュレーション停止中は、カメラ、選択、配置、表示設定などが変わったときに描画します。Graph表示中、非表示タブ、FASTESTでは描画を休止し、再開時に最新の状態へ同期します。タブ切替ではSceneを再利用し、Viewerの破棄時に入力リスナー、監視、テクスチャ、ジオメトリ、マテリアル、WebGLリソースを解放します。接続線は一つの描画オブジェクトにまとめ、設備とロボットのジオメトリを共有します。床画像は`SceneManager.setGroundTexture`で設定できます。

## 検証

変更したJSは`node --check`で検証します。`mcp/`では`npm run check`と`npm run build`を実行してから、`npm run test:3d`で3つのブラウザテストを実行します。

- `test-view3d.mjs`は画面切替、選択、GLB、モバイル、描画の休止、読み込みエラーからの復帰を確認します。
- `test-factory-world.mjs`は設備配置、カメラ、編集履歴、経路、Work移動、保存、Reset、実行中の編集制限を確認します。
- `test-equipment-animation.mjs`はロボットの関節、AGV、Workの受け渡し、Simulation Coreとの同期を確認します。

再生成できるテスト結果は`artifacts/view3d/`にまとめ、確認画像は`tmp/`に出力します。Engine Test quickはdt / event / event-fast、全example、strict final parityで確認します。
