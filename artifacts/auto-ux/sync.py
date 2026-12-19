"""Rebuild the local task index from completed cycle records."""
from pathlib import Path
import json, subprocess, datetime, re

root=Path(__file__).resolve().parent
def read(name): return (root/name).read_text()
def save(name,text): (root/name).write_text(text+'\n')
todo=json.loads(read('plan.json'))
more=['ノード番号検索','一覧の検索解除','タイムチャートの行と見出し','狭幅の時間軸','範囲外のパン操作','CSV出力','日本語変換中の誤送信','AI接続先の切り替え','生成設定の入力エラー','AIのエラー状態','ツール結果の横幅','チャット消去後の遅延応答']
records=[];done=[]
for i in range(1,21):
    code=f'{i:02}'
    f=root/'cycles'/f'{code}.md'
    if f.exists():
        txt='## '+f.read_text().strip().lstrip('# ')
        records.append(txt)
        done.append({'id':code,'title':txt.splitlines()[0].strip('# '),'record':str(f.relative_to(root))})
    elif i<=8:
        name,*vals=todo[i-1]
        records.append(f'## {code} {name}\n\n'+'\n'.join('- '+k+'　'+v for k,v in zip(['再現','影響','改善','期待効果','難易度','リスク','優先度','状況'],vals+['検証中'])))
    else:
        records.append(f'## {code} {more[i-9]}\n\n調査中')
if (root/'pending.md').exists():records.append(read('pending.md'))
save('backlog.md','# 改善課題\n\n'+'\n\n'.join(records))
log=subprocess.check_output(['git','log','--reverse','--format=%h %s','47e3fe9..eda795c'],text=True).strip()
save('progress.md',f'# 実施記録\n\n開始 2026-12-18 21:31 JST。利用制限の中断後、2026-12-19 19:40 JST にユーザーの指示で再開。専用ブランチ auto-ux/20261218-night。開始点 47e3fe9。上限20件。現時点で{len(done)}件の記録あり。\n\n未完了の番号と検証内容は backlog.md、各回の詳細は cycles/、テスト記録は test-results/ を参照。初期の変更は baseline/initial-files.sha256 と initial-status.txt で確認。\n\n## コミット順\n\n'+'\n'.join('- '+msg for msg in log.splitlines()))
stats={'start':'2026-12-18T21:31:48+09:00','updated':datetime.datetime.now(datetime.timezone.utc).isoformat(),'cycles':done,'limit':20,'recorded':len(done)}
if (root/'evaluation.json').exists():stats.update(json.loads(read('evaluation.json')))
save('scorecard.json',json.dumps(stats,ensure_ascii=False,indent=2))
