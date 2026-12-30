#!/usr/bin/env bash
# 同時作業の警告・本文の検索・分かれたセッションの比較の通しテスト
set -euo pipefail
S="$(cd "$(dirname "$0")/../plugins/session-sync/scripts" && pwd)/ccshare.py"
T="$(cd "$(mktemp -d)" && pwd -P)"; trap 'rm -rf "$T"' EXIT
dev() { local n=$1; shift
  CCSHARE_HOME_OVERRIDE="$T/$n/home" CLAUDE_CONFIG_DIR="$T/$n/home/.claude" CCSHARE_DIR="$T/$n/home/.ccshare" \
  CCSHARE_DESKTOP_DIR="$T/$n/desktop" CCSHARE_TURN_QUIET=0 CCSHARE_TURN_GAP=0 \
  GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t "$@"; }
enc() { python3 -c "import re,sys;print(re.sub(r'[^A-Za-z0-9]','-',sys.argv[1]))" "$1"; }
fail() { echo "FAIL: $*"; exit 1; }
# line <cwd> <sid> <uuid> <role> <text> <time>
line() { echo '{"type":"'"$4"'","uuid":"'"$3"'","cwd":"'"$1"'","sessionId":"'$2'","message":{"role":"'"$4"'","content":"'"$5"'"},"timestamp":"'"$6"'"}'; }
git init -q --bare "$T/remote.git"
git init -q "$T/origin" && (cd "$T/origin" && echo hi > a.txt && git add a.txt && git -c user.name=t -c user.email=t@t commit -qm i)
PA="$T/A/home/Git/app"; git clone -q "$T/origin" "$PA"; git -C "$PA" remote set-url origin git@example.com:me/app.git
PB="$T/B/home/Git/app"; git clone -q "$T/origin" "$PB"; git -C "$PB" remote set-url origin git@example.com:me/app.git
DA="$T/A/home/.claude/projects/$(enc "$PA")"; mkdir -p "$DA"
DB="$T/B/home/.claude/projects/$(enc "$PB")"; mkdir -p "$DB"
W=aaaaaaaa-0000-4000-8000-000000000001
line "$PA" $W u1 user "請求書の締め日を月末に変える" 2026-12-01T10:00:00Z > "$DA/$W.jsonl"
line "$PA" $W u2 assistant "締め日の設定は billing.py にあります" 2026-12-01T10:01:00Z >> "$DA/$W.jsonl"
dev A python3 "$S" init --remote "$T/remote.git" --device winpc >/dev/null
(cd "$PA" && dev A python3 "$S" push) >/dev/null
dev A python3 "$S" auto on >/dev/null
dev B python3 "$S" init --remote "$T/remote.git" --device mac >/dev/null
(cd "$PB" && dev B python3 "$S" link >/dev/null && dev B python3 "$S" pull) >/dev/null
test -f "$DB/$W.jsonl" || fail "B に取り込まれていない"
dev B python3 "$S" auto on >/dev/null

# ---- 同時作業の警告
# A でセッションを開いて答えた: 開いている印が共有先に載る
echo '{"cwd":"'"$PA"'","session_id":"'$W'","source":"resume"}' | dev A python3 "$S" hook start >/dev/null
line "$PA" $W u3 user "A で続けた" 2026-12-01T11:00:00Z >> "$DA/$W.jsonl"
echo '{"cwd":"'"$PA"'","session_id":"'$W'"}' | dev A python3 "$S" hook turn
dev B python3 "$S" active > "$T/act.txt"
grep -F "winpc で開いたまま" "$T/act.txt" >/dev/null || { cat "$T/act.txt"; fail "active に出ない"; }
dev B python3 "$S" active --json --no-fetch | python3 -c "import json,sys;s=json.load(sys.stdin)['sessions'];assert [x['id'] for x in s]==['$W'] and s[0]['device']=='winpc',s" || fail "active --json"
# A 自身には出ない
dev A python3 "$S" active --no-fetch | grep -F "開いているセッションはありません" >/dev/null || fail "自分の印が出る"
# B で同じセッションを開くと、起動時に知らせる (利用者にも Claude にも)
echo '{"cwd":"'"$PB"'","session_id":"'$W'","source":"resume","transcript_path":"'"$DB/$W.jsonl"'"}' | dev B python3 "$S" hook start > "$T/start.json"
python3 - "$T/start.json" <<'PY' || { cat "$T/start.json"; fail "起動時の警告"; }
import json, sys
d = json.loads(open(sys.argv[1]).read().strip().splitlines()[-1])
m = d["systemMessage"]
assert "winpc で開いたまま" in m, m
assert "新しい続き" in m, m   # A で続けた分を、まだ取り込んでいない (開いているので書き換えない)
assert d["hookSpecificOutput"]["hookEventName"] == "SessionStart" and m in d["hookSpecificOutput"]["additionalContext"]
PY
echo '{"cwd":"'"$PB"'","session_id":"'$W'"}' | dev B python3 "$S" hook end >/dev/null
# 取り込んで開くときも知らせる (開くのは止めない)。設定画面用の JSON にも印が付く
cat > "$T/claude" <<'SH'
#!/usr/bin/env bash
echo "Opening session $3 in Claude Desktop"
SH
chmod +x "$T/claude"
dev B env CCSHARE_CLAUDE="$T/claude" python3 "$S" open $W --pull --project example.com/me/app > "$T/o.txt" || { cat "$T/o.txt"; fail "取り込んで開けない"; }
grep -F "注意: 「請求書の締め日を月末に変える」は、winpc で開いたままです" "$T/o.txt" >/dev/null || { cat "$T/o.txt"; fail "open で知らせない"; }
grep -F "Opening session $W" "$T/o.txt" >/dev/null || fail "開いていない"
grep -F "A で続けた" "$DB/$W.jsonl" >/dev/null || fail "--pull で取り込んでいない"
dev B python3 "$S" recent --no-fetch | python3 -c "
import json,sys
d=json.load(sys.stdin); s=d['sessions']
assert s and s[0]['active']['device']=='winpc' and s[0]['active']['ago'], s" || fail "recent の active"
dev B python3 "$S" choices --project example.com/me/app | python3 -c "
import json,sys
d=json.load(sys.stdin); s=[x for x in d['sessions'] if x['id']=='$W']
assert s and s[0]['active']['device']=='winpc', s" || fail "choices の active"
# 依頼を送るとき: B で続けて送ったあと、A で古いまま依頼すると知らせる (同じ続きについては 1 回だけ)
line "$PB" $W m1 user "Mac で続けた" 2026-12-02T09:00:00Z >> "$DB/$W.jsonl"
(cd "$PB" && dev B python3 "$S" push) >/dev/null
echo '{"cwd":"'"$PA"'","session_id":"'$W'","transcript_path":"'"$DA/$W.jsonl"'","prompt":"x"}' | dev A env CCSHARE_PROMPT_FETCH_GAP=0 python3 "$S" hook prompt > "$T/pr.json"
python3 - "$T/pr.json" <<'PY' || { cat "$T/pr.json"; fail "依頼のときに知らせない"; }
import json, sys
d = json.loads(open(sys.argv[1]).read())
assert "mac で、このセッションの新しい続き (2026-12-02 09:00 まで)" in d["systemMessage"], d
assert d["hookSpecificOutput"]["hookEventName"] == "UserPromptSubmit" and "まず利用者に伝えて" in d["hookSpecificOutput"]["additionalContext"]
PY
echo '{"cwd":"'"$PA"'","session_id":"'$W'","transcript_path":"'"$DA/$W.jsonl"'","prompt":"x"}' | dev A env CCSHARE_PROMPT_FETCH_GAP=0 python3 "$S" hook prompt > "$T/pr2.json"
[ ! -s "$T/pr2.json" ] || { cat "$T/pr2.json"; fail "同じ続きで 2 回知らせる"; }
(cd "$PA" && dev A python3 "$S" pull) >/dev/null
echo '{"cwd":"'"$PB"'","session_id":"'$W'"}' | dev B python3 "$S" hook end >/dev/null
# A で閉じると印が消える
echo '{"cwd":"'"$PA"'","session_id":"'$W'"}' | dev A python3 "$S" hook end >/dev/null
dev B python3 "$S" active | grep -F "開いているセッションはありません" >/dev/null || fail "閉じても印が残る"
# 古い印 (閉じ忘れ) は数えない
echo '{"cwd":"'"$PA"'","session_id":"'$W'"}' | dev A python3 "$S" hook start >/dev/null
echo '{"cwd":"'"$PA"'","session_id":"'$W'"}' | dev A python3 "$S" hook turn
sleep 2
dev B env CCSHARE_ACTIVE_HOURS=0.0003 python3 "$S" active | grep -F "開いているセッションはありません" >/dev/null || fail "古い印を数える"
echo '{"cwd":"'"$PA"'","session_id":"'$W'"}' | dev A python3 "$S" hook end >/dev/null

# ---- 本文の検索
dev B python3 "$S" search 締め日 > "$T/s.txt"
cat "$T/s.txt"
grep -F "aaaaaaaa" "$T/s.txt" >/dev/null || fail "本文で見つからない"
grep -F "依頼: 請求書の締め日を月末に変える" "$T/s.txt" >/dev/null || fail "抜き出し"
# すべての語を含むものだけ。大文字小文字は区別しない
dev B python3 "$S" search 締め日 BILLING.PY --local | grep -F "aaaaaaaa" >/dev/null || fail "複数語・大文字小文字"
dev B python3 "$S" search 締め日 存在しない語 | grep -F "見つかりませんでした" >/dev/null || fail "すべての語を含まないものが出る"
# 共有先だけにあるセッション (A の新しいセッション) も探せる。JSON に取り込み先の候補が付く
N=bbbbbbbb-0000-4000-8000-000000000002
line "$PA" $N n1 user "在庫の棚卸しを自動化する" 2026-12-03T10:00:00Z > "$DA/$N.jsonl"
(cd "$PA" && dev A python3 "$S" push) >/dev/null
dev B python3 "$S" search 棚卸し --json | python3 -c "
import json,sys
d=json.load(sys.stdin); s=d['sessions']
assert [x['id'] for x in s]==['$N'] and not s[0]['local'] and s[0]['device']=='winpc' and s[0]['key']=='example.com/me/app', s
assert s[0]['root'], s" || fail "共有先だけのセッションを探せない"
# ツールの入出力は --tools のときだけ
echo '{"type":"assistant","uuid":"t1","cwd":"'"$PB"'","sessionId":"'$W'","message":{"role":"assistant","content":[{"type":"tool_use","id":"x","name":"Bash","input":{"command":"grep CUTOFF_DAY billing.py"}}]},"timestamp":"2026-12-01T12:00:00Z"}' >> "$DB/$W.jsonl"
dev B python3 "$S" search CUTOFF_DAY --local | grep -F "見つかりませんでした" >/dev/null || fail "ツールの入出力を既定で探す"
dev B python3 "$S" search CUTOFF_DAY --local --tools | grep -F "aaaaaaaa" >/dev/null || fail "--tools で探せない"

# ---- 分かれたセッションの比較
# 両方で続けてから同期すると、B に相手側の版が別の ID で入る
line "$PA" $W a1 assistant "A では締め日を 25 日にしました" 2026-12-04T10:00:00Z >> "$DA/$W.jsonl"
(cd "$PA" && dev A python3 "$S" push) >/dev/null
line "$PB" $W b1 user "B では締め日を 20 日にしたい" 2026-12-04T11:00:00Z >> "$DB/$W.jsonl"
(cd "$PB" && dev B python3 "$S" pull) > "$T/p.txt"
grep -F "競合" "$T/p.txt" >/dev/null || { cat "$T/p.txt"; fail "分かれていない"; }
FID=$(ls "$DB" | grep -v "^$W" | grep -v "^$N" | sed 's/\.jsonl$//')
[ -n "$FID" ] || fail "相手側の版が無い"
dev B python3 "$S" compare > "$T/c.txt"
cat "$T/c.txt"
grep -F "2 個の版に分かれています" "$T/c.txt" >/dev/null || fail "まとまりが見つからない"
grep -F "依頼: B では締め日を 20 日にしたい" "$T/c.txt" >/dev/null || fail "B の版の違い"
grep -F "最後の答え: A では締め日を 25 日にしました" "$T/c.txt" >/dev/null || fail "A の版の違い"
grep -F "の別の版 (共有先から取り込んだもの" "$T/c.txt" >/dev/null || fail "出どころ"
dev B python3 "$S" compare ${W:0:8} --json | python3 -c "
import json,sys
g=json.load(sys.stdin)['groups']; assert len(g)==1, g
c=g[0]; assert c['common']==4, c['common']   # u1 u2 u3 m1 まで同じ
assert [s['origin'] for s in c['sessions'] if s['id']=='$W']==['このデバイスで続けた版'], c
" || { dev B python3 "$S" compare ${W:0:8} --json; fail "compare --json"; }
# 分かれた版を B から送ってから、B の版を残す: 相手側の版はごみ箱へ・共有先から外れ、A から送り返されない
(cd "$PB" && dev B python3 "$S" push) >/dev/null
(cd "$PA" && dev A python3 "$S" pull) >/dev/null
test -f "$DA/$FID.jsonl" || fail "A に分かれた版が届いていない"
dev B python3 "$S" compare $W --keep $W > "$T/k.txt" || { cat "$T/k.txt"; fail "--keep が失敗"; }
cat "$T/k.txt"
test ! -e "$DB/$FID.jsonl" || fail "残さない版が残っている"
ls "$T/B/home/.ccshare/trash"/*/*/"$FID.jsonl" >/dev/null || fail "ごみ箱に無い"
git clone -q "$T/remote.git" "$T/check"
test ! -e "$T/check/projects/example.com_me_app/sessions/$FID.jsonl" || fail "共有先から外れていない"
(cd "$PA" && dev A python3 "$S" push) >/dev/null
git -C "$T/check" pull -q
test ! -e "$T/check/projects/example.com_me_app/sessions/$FID.jsonl" || fail "A から送り返された"
dev B python3 "$S" compare | grep -F "分かれたセッションはありません" >/dev/null || fail "比べ終わっても残る"
echo "concurrent: OK"
