#!/usr/bin/env bash
# 答えるごとに送る自動同期 (Stop フック) と、ほかの PC で最近使ったセッションを「取り込んで開く」通しテスト
set -euo pipefail
S="$(cd "$(dirname "$0")/../plugins/session-sync/scripts" && pwd)/ccshare.py"
T="$(cd "$(mktemp -d)" && pwd -P)"; trap 'rm -rf "$T"' EXIT
dev() { local n=$1; shift
  CCSHARE_HOME_OVERRIDE="$T/$n/home" CLAUDE_CONFIG_DIR="$T/$n/home/.claude" CCSHARE_DIR="$T/$n/home/.ccshare" \
  CCSHARE_DESKTOP_DIR="$T/$n/desktop" CCSHARE_TURN_QUIET=1 CCSHARE_TURN_GAP=2 \
  GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t "$@"; }
enc() { python3 -c "import re,sys;print(re.sub(r'[^A-Za-z0-9]','-',sys.argv[1]))" "$1"; }
fail() { echo "FAIL: $*"; exit 1; }
line() { echo '{"type":"user","cwd":"'"$1"'","sessionId":"'$2'","message":{"role":"user","content":"'"$3"'"},"timestamp":"'"$4"'"}'; }
git init -q --bare "$T/remote.git"
git init -q "$T/origin" && (cd "$T/origin" && echo hi > a.txt && git add a.txt && git -c user.name=t -c user.email=t@t commit -qm i)
PA="$T/A/home/Git/app"; git clone -q "$T/origin" "$PA"; git -C "$PA" remote set-url origin git@example.com:me/app.git
DA="$T/A/home/.claude/projects/$(enc "$PA")"; mkdir -p "$DA"
line "$PA" w1 "Windows で始めた仕事" 2026-12-01T10:00:00Z > "$DA/w1.jsonl"
dev A python3 "$S" init --remote "$T/remote.git" --device winpc >/dev/null
(cd "$PA" && dev A python3 "$S" push) >/dev/null
dev A python3 "$S" auto on | grep -F "答えるたびにも送ります" >/dev/null || fail "auto on の表示"

# A で続けて答えた: Stop フックが送る (続けて 2 回答えても 1 回の処理でまとめる)
line "$PA" w1 "続き 1" 2026-12-01T11:00:00Z >> "$DA/w1.jsonl"
echo '{"cwd":"'"$PA"'","session_id":"w1"}' | dev A python3 "$S" hook turn &
sleep 0.3
line "$PA" w1 "続き 2" 2026-12-01T12:00:00Z >> "$DA/w1.jsonl"
echo '{"cwd":"'"$PA"'","session_id":"w1"}' | dev A python3 "$S" hook turn   # 送っている途中なので、すぐ戻る
wait
git clone -q "$T/remote.git" "$T/check"
grep -F "続き 2" "$T/check/projects/example.com_me_app/sessions/w1.jsonl" >/dev/null || fail "答えるごとに送られていない"
test ! -e "$T/A/home/.ccshare/store.lock" || fail "鍵が残っている"
[ "$(git -C "$T/check" log --oneline | grep -c 'turn push')" -ge 1 ] || fail "turn push のコミットが無い"

# --turns off なら送らない
dev A python3 "$S" auto --turns off >/dev/null
line "$PA" w1 "送らない続き" 2026-12-01T13:00:00Z >> "$DA/w1.jsonl"
echo '{"cwd":"'"$PA"'","session_id":"w1"}' | dev A python3 "$S" hook turn
git -C "$T/check" pull -q
grep -F "送らない続き" "$T/check/projects/example.com_me_app/sessions/w1.jsonl" >/dev/null && fail "--turns off でも送った"

# B (Mac): ほかの PC で最近使ったセッションに A の w1 が並ぶ。取り込んで開く
dev B python3 "$S" init --remote "$T/remote.git" --device mac >/dev/null
dev B python3 "$S" recent > "$T/r.json"
python3 - "$T/r.json" <<'PY' || fail "recent の内容"
import json, sys
s = json.load(open(sys.argv[1]))["sessions"]
assert [x["id"] for x in s] == ["w1"], s
x = s[0]
assert x["device"] == "winpc" and not x["local"] and x["last"].startswith("2026-12-01 12:00") and x["title"], x
assert x["suggest"].endswith("/B/home/Git/app"), x
PY
cat > "$T/claude" <<'SH'
#!/usr/bin/env bash
echo "Opening session $3 in Claude Desktop"
SH
chmod +x "$T/claude"
dev B env CCSHARE_CLAUDE="$T/claude" python3 "$S" open w1 --pull --project example.com/me/app --root "$T/B/home/Git/app" > "$T/out.txt" || { cat "$T/out.txt"; fail "取り込んで開けない"; }
cat "$T/out.txt"
grep -F "Opening session w1 in Claude Desktop" "$T/out.txt" >/dev/null || fail "開いていない"
DB="$T/B/home/.claude/projects/$(enc "$T/B/home/Git/app")"
grep -F "続き 2" "$DB/w1.jsonl" >/dev/null || fail "B に取り込まれていない"
# B から送ったあとは、B の「ほかの PC のセッション」には出ない
line "$T/B/home/Git/app" w1 "Mac で続けた" 2026-12-02T10:00:00Z >> "$DB/w1.jsonl"
(cd "$T/B/home/Git/app" && dev B python3 "$S" push) >/dev/null
dev B python3 "$S" recent --no-fetch | python3 -c "import json,sys;s=json.load(sys.stdin)['sessions'];assert s==[],s" || fail "自分で最後に使ったものが並ぶ"
# 共有先の git pull に失敗しても、設定画面が読む JSON に警告が混ざらない (警告は stderr へ)
STA=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['store'])" "$T/A/home/.ccshare/config.json")
touch "$STA/.git/index.lock"
dev A python3 "$S" choices > "$T/c.json" 2> "$T/c.err" || { cat "$T/c.err"; fail "choices が失敗"; }
python3 -c "import json,sys;json.load(open(sys.argv[1]))" "$T/c.json" || { head -3 "$T/c.json"; fail "choices の JSON に警告が混ざる"; }
grep -F "警告" "$T/c.err" >/dev/null || fail "警告が stderr に出ていない"
rm -f "$STA/.git/index.lock"
# 設定画面はいくつも同時に読む: 同時に動かしても git がぶつからない
for i in 1 2 3 4; do dev A python3 "$S" choices > "$T/p$i.json" 2> "$T/p$i.err" & done; wait
for i in 1 2 3 4; do
  python3 -c "import json,sys;json.load(open(sys.argv[1]))" "$T/p$i.json" || fail "同時に読んだ JSON が壊れる"
  grep -F "警告" "$T/p$i.err" && fail "同時に読むと git が失敗する"
done
test ! -e "$T/A/home/.ccshare/store-git.lock" || fail "git の鍵が残っている"
# A からは、Mac で続けたものとして並び、取り込み済み・新しい続きあり
dev A python3 "$S" recent | python3 -c "import json,sys;s=json.load(sys.stdin)['sessions'];assert s[0]['device']=='mac' and s[0]['local'] and s[0]['behind'],s" || fail "A から見た recent"
echo "turn: OK"
