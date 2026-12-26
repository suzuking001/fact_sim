---
name: verify-flow-join
description: Flow の Join の Type・表示 ID 照合、入力の受け入れ、コピー消費、Sink の完了処理を変更したときに使う。2・3 入力の到着順と下流の待機を有界全探索する。
---

# Flow Join の検証

全入力の Type と表示 ID が一致したときだけ合流し、入力1の個体だけを Sink に一度届ける。誤った合流やコピーの二重計上は、仕掛品数や生産実績を狂わせる。

リポジトリ直下で Node.js v24.24.0 を使う。追加のパッケージは不要。

```sh
node .agents/skills/verify-flow-join/check.cjs
```

## 検証範囲

Node.js の assert と既存の Flow ハーネスで実装を直接実行する。各 Source に1個だけ用意し、最初は設備への搬入を止めて表示 ID を設定する。各入力の受け入れ開始と Sink の開放をそれぞれ一度だけ行う。開放後は実装の受け入れ判定に従う。

- 直結の Source → inPort → Join → outPort → Sink。入力は2本または3本。各入力は Type が a・b、表示 ID が 001・002 の直積から独立に選ぶ。
- 入力ごとの搬入許可と Sink 開放の順序を同時刻も含めて全列挙する。時刻は0から始まる連続した整数に限定する。2入力は16通り × 13順序、3入力は64通り × 75順序で計5,008ケース。
- 各時刻でハーネスの at が処理を落ち着かせた後、最後のイベントの次の時刻まで確認する。未成立なら全個体が残る。成立時にコピーを入力数から1を引いた数だけ消費し、下流が閉じていれば入力1を保持する。成立と開放が揃った時刻に入力1だけが完了する。
- 対象外は4入力以上、複数サイクル、内容物、Recovery 信号、正の処理時間、実時間の間隔、他のノード実行順、event-fast 固有の経路と画面表示。これは指定範囲の実装の全探索で、任意サイズの証明は行わない。

## 失敗の読み方

最初の失敗で停止する。`works` と `offers` を入力1から順に組み合わせ、`sinkOpens` と合わせて時刻順に読む。`offers` は上流が提示できる時刻で、設備への受け入れは遅れる場合がある。

例として、時刻0に a / 002 と a / 001 が揃い、Sink も開いている場合、両方とも生存する。ここで `consumed copies` が1なら表示 ID が違うのに合流した。実装の一時コピーで sameWork の ID 比較を外すとこの反例が出る。Type 比較の削除、残す個体の入れ替え、コピーの削除漏れ、merged の加算漏れも検出確認済み。

1. 構成検証や初期化で止まったら、ポート、Source の出力、ハーネスの変更を先に確認する。判定で止まったら該当時刻の cells、offers、merged、instances、Sink の _recv を追う。
2. [合流仕様](../../../docs/flow-cycle-ja.md) と照合する。成立条件や個体の保存に反する場合は反例を報告する。時刻やテスト用の受け入れ制御だけが合わない場合は、接続と実行順を確認してから検証の前提を見直す。
3. 仕様変更時は期待値、列挙数、対象範囲を合わせて更新する。一時コピーで実装の照合条件を壊して失敗を確認し、元の実装で再実行する。

## 実装との対応

最終照合コミットは `714b830dc7984a70c9e94c9756c7e1e6709cae70`。次の差分と check.cjs を照らし合わせる。

```sh
git diff 714b830dc7984a70c9e94c9756c7e1e6709cae70 -- js/app/flow-runtime.js js/app/flow-model.js js/nodes/basic_node.js js/nodes/entity_model.js mcp/scripts/flow-v2-test-harness.cjs
```

- js/app/flow-runtime.js の canAccept、joinSiblingsReady、receive は入力を制御する。sameWork、joinWorkInputs、joinReady、runJoin が照合と消費を、release と execute が下流への引き渡しと完了を担う。
- js/app/flow-model.js の connect、signalLinks、validate と js/nodes/basic_node.js の canAcceptEntityInput が配線と入力判定を決める。js/nodes/entity_model.js の create と destroy が個体の生成・消費を担う。
- mcp/scripts/flow-v2-test-harness.cjs の graph、node、source、at、settle がグラフと時刻ごとの実行順を決める。

変更後のコミットでこれらの対応と検証範囲を再確認し、検証結果を確認した場合だけ、本文と差分コマンドのコミットを更新する。
