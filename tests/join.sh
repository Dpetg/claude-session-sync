#!/usr/bin/env bash
# 別々の共有先を使っていた 2 台を、片方の共有先にそろえる (setup <URL> --join) 通しテストと、
# 要約用などに自動で作られたセッションを送らない・一覧で印を付けるテスト
set -euo pipefail
S="$(cd "$(dirname "$0")/../plugins/session-sync/scripts" && pwd)/ccshare.py"
T="$(cd "$(mktemp -d)" && pwd -P)"; trap 'rm -rf "$T"' EXIT
export CCSHARE_DESKTOP_DIR="$T/no-desktop"
dev() { local n=$1; shift
  CCSHARE_HOME_OVERRIDE="$T/$n/home" CLAUDE_CONFIG_DIR="$T/$n/home/.claude" CCSHARE_DIR="$T/$n/home/.ccshare" \
  GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t "$@"; }
enc() { python3 -c "import re,sys;print(re.sub(r'[^A-Za-z0-9]','-',sys.argv[1]))" "$1"; }
fail() { echo "FAIL: $*"; exit 1; }
json() { python3 -c "import json,sys;s=json.load(sys.stdin);$1" || fail "$2"; }
conv() { # デバイス フォルダ 会話ID 内容
  local d="$T/$1/home/.claude/projects/$(enc "$2")"; mkdir -p "$d"
  python3 -c 'import json,sys;print(json.dumps({"type":"user","cwd":sys.argv[1],"sessionId":sys.argv[2],"message":{"role":"user","content":sys.argv[3]},"timestamp":"2026-12-01T10:00:00Z"}))' "$2" "$3" "$4" >> "$d/$3.jsonl"
}
sub() { # デバイス フォルダ 会話ID: 別のセッションから subprocess で起動された記録がある
  local d="$T/$1/home/.claude/projects/$(enc "$2")"; mkdir -p "$d"
  echo '{"type":"derived-from","v":1,"sessionId":"'$3'","sessions":[{"type":"claude_code_session","id":"p1","via":"subprocess"}]}' >> "$d/$3.jsonl"
  conv "$1" "$2" "$3" "summarize please"
}
git init -q --bare "$T/server.git"   # Windows が使う自前サーバ
git init -q --bare "$T/github.git"   # Mac が使っていた GitHub
git init -q "$T/origin" && (cd "$T/origin" && echo hi > a.txt && git add a.txt && git -c user.name=t -c user.email=t@t commit -qm i)
PW="$T/W/home/Git/app"; git clone -q "$T/origin" "$PW"; git -C "$PW" remote set-url origin git@example.com:me/app.git
PM="$T/M/home/Git/app"; git clone -q "$T/origin" "$PM"; git -C "$PM" remote set-url origin git@example.com:me/app.git
conv W "$PW" w1 "windows work"
conv W "$PW" w2 "Below is a conversation log from a Claude Code coding session.
Create a summary to help the next session quickly understand the context."
sub W "$PW" w3
conv M "$PM" m1 "mac work"

echo "== 自動で作られたセッションは送らない"
dev W python3 "$S" init --remote "file://$T/server.git" --device win >/dev/null
(cd "$PW" && dev W python3 "$S" push --no-settings) >/dev/null
git --git-dir="$T/server.git" ls-tree -r --name-only HEAD > "$T/w.txt"
grep -q "sessions/w1.jsonl" "$T/w.txt" || fail "人のセッションが送られていない"
! grep -q "sessions/w2.jsonl\|sessions/w3.jsonl" "$T/w.txt" || fail "自動で作られたセッションが送られた"
dev W python3 "$S" choices --project example.com/me/app | json '
a = {r["id"]: r["auto"] for r in s["sessions"]}
assert a == {"w1": False, "w2": True, "w3": True}, a' "一覧の自動の印"
echo "== Mac は別の共有先 (GitHub) を使っている: 取り込みタブで知らせる"
dev M python3 "$S" init --remote "file://$T/github.git" --device mac >/dev/null
(cd "$PM" && dev M python3 "$S" push --no-settings) >/dev/null
dev M python3 "$S" recent | json '
assert s["others"] == [] and s["store"].endswith("github.git"), s' "ほかの PC がいない共有先"
dev W python3 "$S" recent | json 'assert s["others"] == [], s' "Windows からも Mac が見えない (別の共有先)"

echo "== --join なしでは止まり、--join を案内する"
OUT=$(cd "$PM" && dev M python3 "$S" setup "file://$T/server.git" --no-auto 2>&1 || true); echo "$OUT"
echo "$OUT" | grep -q -- "--join" || fail "--join を案内しない"
git -C "$T/M/home/.ccshare/store" config --get remote.origin.url | grep -q github.git || fail "止まったのに共有先が変わった"

echo "== --join で Windows の共有先に合流し、Mac のセッションを送る"
OUT=$(cd "$PM" && dev M python3 "$S" setup "file://$T/server.git" --join --no-auto 2>&1); echo "$OUT"
echo "$OUT" | grep -q "合流しました" || fail "合流しない"
ls -d "$T/M/home/.ccshare"/store-before-join-* >/dev/null || fail "前の共有先の手元コピーを控えていない"
git --git-dir="$T/server.git" ls-tree -r --name-only HEAD | grep -q "sessions/m1.jsonl" || fail "Mac のセッションが合流先に届いていない"
git --git-dir="$T/github.git" ls-tree -r --name-only HEAD | grep -q "sessions/m1.jsonl" || fail "前の共有先の中身が消えた"
DM="$T/M/home/.claude/projects/$(enc "$PM")"
test -f "$DM/w1.jsonl" || fail "Windows のセッションが Mac に取り込まれていない"
test ! -f "$DM/w2.jsonl" || fail "自動で作られたセッションまで取り込まれた"
dev W python3 "$S" recent | json '
assert s["others"] == ["mac"], s["others"]
assert any(r["id"] == "m1" and r["device"] == "mac" for r in s["sessions"]), s["sessions"]' "Windows の取り込み候補に Mac のセッションが出ない"
echo "OK: join"
