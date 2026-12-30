#!/usr/bin/env bash
# 長いパスの通しテスト: 作業フォルダの名前が 200 文字を超えると、Claude Code は ~/.claude/projects の
# フォルダ名を 200 文字で切ってハッシュを付ける。取り込んだセッションがその名前のフォルダに入ること、
# 以前の版が切り詰めずに書いたフォルダが移されることを確かめる
set -euo pipefail
S="$(cd "$(dirname "$0")/../plugins/session-sync/scripts" && pwd)/ccshare.py"
T="$(cd "$(mktemp -d)" && pwd -P)"; trap 'rm -rf "$T"' EXIT
dev() { local n=$1; shift
  CCSHARE_HOME_OVERRIDE="$T/$n/home" CLAUDE_CONFIG_DIR="$T/$n/home/.claude" CCSHARE_DIR="$T/$n/home/.ccshare" \
  GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t "$@"; }
enc() { python3 -c "import sys;sys.path.insert(0,sys.argv[1]);import ccshare;print(ccshare.encode_project_dir(sys.argv[2]))" "$(dirname "$S")" "$1"; }
old_enc() { python3 -c "import re,sys;print(re.sub(r'[^A-Za-z0-9]','-',sys.argv[1]))" "$1"; }
fail() { echo "FAIL: $*"; exit 1; }
conv() { # デバイス フォルダ名 cwd 会話ID 内容
  local d="$T/$1/home/.claude/projects/$2"; mkdir -p "$d"
  echo '{"type":"user","cwd":"'"$3"'","sessionId":"'$4'","message":{"role":"user","content":"'"$5"'"},"timestamp":"2026-12-01T10:00:00Z"}' >> "$d/$4.jsonl"
}
export CCSHARE_DESKTOP_DIR="$T/no-desktop"
# 200 文字を少し超える深さにする (以前の版の切り詰めない名前も、macOS のファイル名の上限 255 に収まるように)
DEEP="clients"
for seg in 2026 yamamura-office projects website-renewal apps customer-portal packages shared-components src components forms pickers date-and-time inputs a b c d e f g h i j k l m n o p q r s t u v w x y z; do
  n=$(old_enc "$T/B/home/Git/$DEEP"); [ ${#n} -gt 200 ] && break
  DEEP="$DEEP/$seg"
done
git init -q --bare "$T/remote.git"
git init -q "$T/origin" && (cd "$T/origin" && echo hi > a.txt && git add a.txt && git -c user.name=t -c user.email=t@t commit -qm i)
PA="$T/A/home/Git/$DEEP"; mkdir -p "$(dirname "$PA")"; git clone -q "$T/origin" "$PA"
git -C "$PA" remote set-url origin git@example.com:me/app.git
EA="$(enc "$PA")"
[ ${#EA} -gt 200 ] && [ "$EA" != "$(old_enc "$PA")" ] || fail "テストのパスが短すぎる (${#EA})"
conv A "$EA" "$PA" a1 "from A"
dev A python3 "$S" init --remote "$T/remote.git" --device devA >/dev/null
dev A python3 "$S" apply '{"projects": {"example.com/me/app": "all"}}' >/dev/null

# B: 以前の版が切り詰めない名前のフォルダに取り込んだセッションとメモリが残っている
PB="$T/B/home/Git/$DEEP"; EB="$(enc "$PB")"; OB="$(old_enc "$PB")"
conv B "$OB" "$PB" b0 "old pull"
mkdir -p "$T/B/home/.claude/projects/$OB/memory" && echo "note" > "$T/B/home/.claude/projects/$OB/memory/MEMORY.md"
dev B python3 "$S" init --remote "$T/remote.git" --device devB >/dev/null
dev B python3 "$S" apply '{"pull": [{"key": "example.com/me/app", "root": "'"$PB"'", "all": true}]}' >/dev/null
DB="$T/B/home/.claude/projects/$EB"
test -f "$DB/a1.jsonl" || fail "Claude Code が使う名前のフォルダに取り込まれない: $(ls "$T/B/home/.claude/projects")"
grep -F '"cwd":"'"$PB"'"' "$DB/a1.jsonl" >/dev/null || fail "フォルダのパスが B のものになっていない"
test -f "$DB/b0.jsonl" || fail "以前の版のフォルダのセッションが移されない"
test -f "$DB/memory/MEMORY.md" || fail "以前の版のフォルダのメモリが移されない"
test ! -e "$T/B/home/.claude/projects/$OB" || fail "以前の版のフォルダが残っている"

# B で続けたセッションは A へ戻る (A でも Claude Code の名前のフォルダに入る)
conv B "$EB" "$PB" a1 "continued on B"
(cd "$PB" && dev B python3 "$S" push --no-settings) >/dev/null
(cd "$PA" && dev A python3 "$S" pull --no-settings) >/dev/null
grep -F "continued on B" "$T/A/home/.claude/projects/$EA/a1.jsonl" >/dev/null || fail "B で続けた分が A に届かない"
test -f "$T/A/home/.claude/projects/$EA/b0.jsonl" || fail "B のセッションが A に届かない"
ls "$T/A/home/.claude/projects" | grep -vxF -e "$EA" | grep . && fail "A に別の名前のフォルダができた"
echo "longpath: OK"
