#!/usr/bin/env bash
# 取り込んだセッションが元のデバイスの Remote Control に結び付かないことのテスト。
# bridge-session 行 (そのデバイスの Remote Control のセッション) は共有先に送らず、取り込むときにも書かない。
# 以前の版が送った行や、以前の版で取り込んだ手元の行は、取り込み直すときや「デスクトップアプリで開く」で外す。
set -euo pipefail
S="$(cd "$(dirname "$0")/../plugins/session-sync/scripts" && pwd)/ccshare.py"
T="$(cd "$(mktemp -d)" && pwd -P)"; trap 'rm -rf "$T"' EXIT
dev() { local n=$1; shift
  CCSHARE_HOME_OVERRIDE="$T/$n/home" CLAUDE_CONFIG_DIR="$T/$n/home/.claude" CCSHARE_DIR="$T/$n/home/.ccshare" \
  CCSHARE_DESKTOP_DIR="$T/$n/desktop" \
  GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t "$@"; }
enc() { python3 -c "import re,sys;print(re.sub(r'[^A-Za-z0-9]','-',sys.argv[1]))" "$1"; }
fail() { echo "FAIL: $*"; exit 1; }
line() { echo '{"type":"user","cwd":"'"$1"'","sessionId":"'$2'","message":{"role":"user","content":"'"$3"'"},"timestamp":"2026-12-01T10:00:00Z"}'; }
bridge() { echo '{"type":"bridge-session","sessionId":"'$1'","bridgeSessionId":"'$2'","lastSequenceNum":0}'; }
count() { grep -c "$1" "$2" || true; }
git init -q --bare "$T/remote.git"
git init -q "$T/origin" && (cd "$T/origin" && echo hi > a.txt && git add a.txt && git -c user.name=t -c user.email=t@t commit -qm i)
PA="$T/A/home/Git/app"; git clone -q "$T/origin" "$PA"; git -C "$PA" remote set-url origin git@example.com:me/app.git
PB="$T/B/home/Git/app"; git clone -q "$T/origin" "$PB"; git -C "$PB" remote set-url origin git@example.com:me/app.git
DA="$T/A/home/.claude/projects/$(enc "$PA")"; DB="$T/B/home/.claude/projects/$(enc "$PB")"
mkdir -p "$DA" "$T/A/desktop/claude-code-sessions/acc/org" "$T/B/desktop"
# A のデスクトップアプリで始めた s1 (Remote Control につないでいた) と、ターミナルで始めた s2
{ line "$PA" s1 "one"; bridge s1 cse_A1; } > "$DA/s1.jsonl"
echo '{"sessionId": "local_u1", "cliSessionId": "s1"}' > "$T/A/desktop/claude-code-sessions/acc/org/local_u1.json"
line "$PA" s2 "two" > "$DA/s2.jsonl"
dev A python3 "$S" init --remote "$T/remote.git" --device devA >/dev/null
(cd "$PA" && dev A python3 "$S" push) >/dev/null
STA="$T/A/home/.ccshare/store/projects/example.com_me_app/sessions"
[ "$(count bridge-session "$STA/s1.jsonl")" = 0 ] || fail "bridge-session 行が共有先に送られた"
[ "$(count bridge-session "$DA/s1.jsonl")" = 1 ] || fail "A の手元の行が消えた"

# 以前の版が送った共有先 (s2 に A の Remote Control の行がある) を再現する
bridge s2 cse_A2 >> "$STA/s2.jsonl"
dev A git -C "$T/A/home/.ccshare/store" commit -qam "old push"
dev A git -C "$T/A/home/.ccshare/store" push -q

dev B python3 "$S" init --remote "$T/remote.git" --device devB >/dev/null
(cd "$PB" && dev B python3 "$S" pull) >/dev/null
[ -f "$DB/s1.jsonl" ] && [ -f "$DB/s2.jsonl" ] || fail "B に取り込めていない"
[ "$(count bridge-session "$DB/s1.jsonl")" = 0 ] || fail "B に s1 の bridge-session 行が書かれた"
[ "$(count bridge-session "$DB/s2.jsonl")" = 0 ] || fail "以前の版が送った bridge-session 行を B に書いた"

# 以前の版で取り込んだ B の手元のコピー (A の行が残っている) は、次の pull で外す。別セッションにはしない
bridge s2 cse_A2 >> "$DB/s2.jsonl"
(cd "$PB" && dev B python3 "$S" pull) > "$T/out.txt"
[ "$(count bridge-session "$DB/s2.jsonl")" = 0 ] || fail "以前に取り込んだ A の行が外れない"
ls "$DB" | grep -v -E '^s[12]\.jsonl$' && fail "別セッション (競合) として取り込んだ"

# B で続けて、B の Remote Control につないだ行は残る。B から送っても共有先には行が無い
line "$PB" s1 "more from B" >> "$DB/s1.jsonl"; bridge s1 cse_B1 >> "$DB/s1.jsonl"
(cd "$PB" && dev B python3 "$S" push) >/dev/null
[ "$(count cse_B1 "$DB/s1.jsonl")" = 1 ] || fail "B の手元の行が消えた"
STB="$T/B/home/.ccshare/store/projects/example.com_me_app/sessions"
[ "$(count bridge-session "$STB/s1.jsonl")" = 0 ] || fail "B から bridge-session 行が送られた"
[ "$(count bridge-session "$STB/s2.jsonl")" = 0 ] || fail "共有先の古い行が消えていない"

# A で取り込み直す: B の続きが入り、A のアプリのセッション (s1) の A の行は残る
(cd "$PA" && dev A python3 "$S" pull) >/dev/null
grep -F "more from B" "$DA/s1.jsonl" >/dev/null || fail "A に B の続きが入らない"
[ "$(count cse_A1 "$DA/s1.jsonl")" = 1 ] || fail "A の Remote Control の行が消えた"
[ "$(count cse_B1 "$DA/s1.jsonl")" = 0 ] || fail "B の行が A に入った"

# 「デスクトップアプリで開く」: 以前の版で取り込んだコピーに残った A の行を外してから開く
cat > "$T/claude" <<'SH'
#!/usr/bin/env bash
echo "Opening session $3 in Claude Desktop"
SH
chmod +x "$T/claude"
bridge s2 cse_A2 >> "$DB/s2.jsonl"
# 共有先にまだ A の行が残っている状態 (A が古い版のまま) を再現する
bridge s2 cse_A2 >> "$STB/s2.jsonl"
(cd "$PB" && dev B env CCSHARE_CLAUDE="$T/claude" python3 "$S" open s2) > "$T/out.txt"
cat "$T/out.txt"
grep -F "Remote Control への結び付きを外しました" "$T/out.txt" >/dev/null || fail "開くときに外した表示が無い"
[ "$(count bridge-session "$DB/s2.jsonl")" = 0 ] || fail "開く前に A の行を外していない"
echo "bridge: OK"
