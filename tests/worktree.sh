#!/usr/bin/env bash
# 作業中のファイルの引き継ぎ (worktree) と、git の無いフォルダを名前なしで共有する通しテスト
set -euo pipefail
S="$(cd "$(dirname "$0")/../plugins/session-sync/scripts" && pwd)/ccshare.py"
T="$(cd "$(mktemp -d)" && pwd -P)"; trap 'rm -rf "$T"' EXIT
dev() { local n=$1; shift
  CCSHARE_HOME_OVERRIDE="$T/$n/home" CLAUDE_CONFIG_DIR="$T/$n/home/.claude" CCSHARE_DIR="$T/$n/home/.ccshare" \
  GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t CCSHARE_DESKTOP_DIR="$T/no-desktop" "$@"; }
enc() { python3 -c "import re,sys;print(re.sub(r'[^A-Za-z0-9]','-',sys.argv[1]))" "$1"; }
fail() { echo "FAIL: $*"; exit 1; }
json() { python3 -c "import json,sys;s=json.load(sys.stdin);$1" || fail "$2"; }
conv() { # デバイス フォルダ 会話ID
  local d="$T/$1/home/.claude/projects/$(enc "$2")"; mkdir -p "$d"
  echo '{"type":"user","cwd":"'"$2"'","sessionId":"'$3'","message":{"role":"user","content":"task"},"timestamp":"2026-12-01T10:00:00Z"}' >> "$d/$3.jsonl"
}
G() { git -c user.name=t -c user.email=t@t "$@"; }
git init -q --bare "$T/remote.git"
git init -q --bare "$T/app.git"
git init -q "$T/seed" && (cd "$T/seed" && printf 'one\ntwo\n' > a.txt && printf 'keep\n' > b.txt && G add . && G commit -qm i && G push -q "$T/app.git" HEAD:main)
PA="$T/A/home/Git/app"; PB="$T/B/home/Git/app"
git clone -q -b main "$T/app.git" "$PA"; git clone -q -b main "$T/app.git" "$PB"
conv A "$PA" s1
dev A python3 "$S" init --remote "$T/remote.git" --device devA >/dev/null
dev B python3 "$S" init --remote "$T/remote.git" --device devB >/dev/null
(cd "$PA" && dev A python3 "$S" push) >/dev/null
(cd "$PB" && dev B python3 "$S" pull) >/dev/null

# A: コミット前の変更・まだ push していないコミット・新しいファイル・送らないファイル
(cd "$PA" && printf 'local commit\n' > c.txt && G add c.txt && G commit -qm wip)
printf 'one\nTWO\nthree\n' > "$PA/a.txt"; rm "$PA/b.txt"
printf '\x82\xa0\x82\xa2\n' > "$PA/sjis.txt"    # Shift_JIS のファイル (壊さずに渡す)
mkdir -p "$PA/new"; echo fresh > "$PA/new/n.txt"
echo 'SECRET=1' > "$PA/.env"                     # 既定で除外
echo 'token = "ghp_abcdefghijklmnopqrstuvwxyz0123456789"' > "$PA/creds.txt"   # 秘密情報を含む
(cd "$PA" && dev A python3 "$S" push) > "$T/o.txt"
grep -F "worktree send" "$T/o.txt" >/dev/null || { cat "$T/o.txt"; fail "未コミットの変更の案内が無い"; }
(cd "$PA" && dev A python3 "$S" worktree send) > "$T/o.txt"
cat "$T/o.txt"
grep -F "作業中のファイル" "$T/o.txt" >/dev/null || fail "worktree send"
grep -F "creds.txt (GitHub トークン" "$T/o.txt" >/dev/null || fail "秘密情報を含むファイルを送らなかったことが出ない"
git clone -q "$T/remote.git" "$T/check"
W="$T/check/projects/example.com_app/worktree/devA"
test -d "$W" || W="$(ls -d "$T"/check/projects/*/worktree/devA)"
test -f "$W/changes.patch" && test -f "$W/commits.bundle" && test -f "$W/files/new/n.txt" || fail "共有先に作業中のファイルが無い"
test ! -e "$W/files/.env" && test ! -e "$W/files/creds.txt" || fail "送らないはずのファイルを送った"
grep -r "ghp_abcdef" "$T/check" && fail "秘密情報が共有先にある"

# B: 状態を見て、引き継ぐ
(cd "$PB" && dev B python3 "$S" worktree status --json) | json '
r = [x for x in s["snapshots"] if not x["mine"]]
assert len(r) == 1 and r[0]["device"] == "devA" and not r[0]["taken"] and r[0]["commits"] == 1, r
assert sorted(r[0]["changed"]) == ["a.txt", "b.txt", "sjis.txt"] or sorted(r[0]["changed"]) == ["a.txt", "b.txt"], r[0]["changed"]' "worktree status"
(cd "$PB" && dev B python3 "$S" pull) > "$T/o.txt"
grep -F "devA に作業中のファイルがあります" "$T/o.txt" >/dev/null || { cat "$T/o.txt"; fail "pull で作業中のファイルを知らせない"; }
(cd "$PB" && dev B python3 "$S" worktree take) > "$T/o.txt" || { cat "$T/o.txt"; fail "worktree take"; }
cat "$T/o.txt"
test "$(git -C "$PB" rev-parse HEAD)" = "$(git -C "$PA" rev-parse HEAD)" || fail "まだ push していないコミットまで進んでいない"
cmp "$PA/a.txt" "$PB/a.txt" && test ! -e "$PB/b.txt" && cmp "$PA/sjis.txt" "$PB/sjis.txt" && cmp "$PA/new/n.txt" "$PB/new/n.txt" \
  || fail "作業中のファイルが同じにならない"
test ! -e "$PB/.env" && test ! -e "$PB/creds.txt" || fail "送らないはずのファイルが来た"
test -z "$(git -C "$PB" diff --cached --name-only)" || fail "変更がステージされたまま"
(cd "$PB" && dev B python3 "$S" pull) > "$T/o.txt"
grep -F "作業中のファイルがあります" "$T/o.txt" >/dev/null && fail "引き継いだあとも知らせる"
(cd "$PB" && dev B python3 "$S" worktree take) | grep -F "すでに devA と同じ" >/dev/null || fail "2 回目の take"

# A がさらに進めた: B にも変更があるので、--force なしでは引き継がない
echo 'more' >> "$PA/a.txt"
(cd "$PA" && dev A python3 "$S" worktree send) >/dev/null
echo 'B only' > "$PB/b-own.txt"
OUT=$(cd "$PB" && dev B python3 "$S" worktree take 2>&1) && fail "手元の変更があるのに引き継いだ"
echo "$OUT" | grep -F -- "--force" >/dev/null || fail "--force の案内: $OUT"
(cd "$PB" && dev B python3 "$S" worktree take --force) > "$T/o.txt" || { cat "$T/o.txt"; fail "take --force"; }
cmp "$PA/a.txt" "$PB/a.txt" || fail "--force で引き継げない"
git -C "$PB" stash list | grep -F "session-sync" >/dev/null || fail "手元の変更を退避していない"

# items add worktree: push のたびに送り、変更が無くなれば共有先から消す
dev A python3 "$S" items add worktree >/dev/null
(cd "$PA" && G add -A && G commit -qm done && G push -q origin main)
(cd "$PA" && dev A python3 "$S" push) > "$T/o.txt"
git -C "$T/check" pull -q
test ! -e "$W" || fail "変更が無くなっても共有先に残っている"

# git の無いフォルダ: 名前を付けずに push でき、B の同じ場所のフォルダに自動でつながる。ファイルも引き継げる
NA="$T/A/home/Documents/notes"; NB="$T/B/home/Documents/notes"
mkdir -p "$NA/sub" "$NA/node_modules/x" "$NB"
echo 'memo A' > "$NA/memo.md"; echo deep > "$NA/sub/d.txt"; echo junk > "$NA/node_modules/x/j.js"
echo 'old B' > "$NB/memo.md"
conv A "$NA" n1
(cd "$NA" && dev A python3 "$S" push) > "$T/o.txt"
grep -F "[folder/Documents/notes]" "$T/o.txt" >/dev/null || { cat "$T/o.txt"; fail "git の無いフォルダを push できない"; }
grep -F "作業中のファイル" "$T/o.txt" >/dev/null || { cat "$T/o.txt"; fail "git の無いフォルダのファイルを送らない"; }
(cd "$NB" && dev B python3 "$S" pull) > "$T/o.txt"
grep -F "folder/Documents/notes" "$T/o.txt" >/dev/null || { cat "$T/o.txt"; fail "B の同じ場所のフォルダにつながらない"; }
test -f "$T/B/home/.claude/projects/$(enc "$NB")/n1.jsonl" || fail "git の無いフォルダのセッションが取り込まれない"
(cd "$NB/" && dev B python3 "$S" worktree take) > "$T/o.txt" || { cat "$T/o.txt"; fail "git の無いフォルダの take"; }
grep -F "控えました" "$T/o.txt" >/dev/null || fail "上書きした手元のファイルを控えていない"
cmp "$NA/memo.md" "$NB/memo.md" && cmp "$NA/sub/d.txt" "$NB/sub/d.txt" || fail "git の無いフォルダのファイルが来ない"
test ! -e "$NB/node_modules" || fail "除外するフォルダまで来た"
grep -rF "old B" "$T/B/home/.ccshare/backup-worktree" >/dev/null || fail "控えが無い"

# ホームそのものは作業フォルダにしない
conv A "$T/A/home" h1
(cd "$T/A/home" && dev A python3 "$S" push) | grep -F "ホームフォルダ" >/dev/null || fail "ホームを作業フォルダにした"

# 取り込んで開く (--take-files): まだ無いフォルダに取り込み、ファイルも引き継ぐ
NA2="$T/A/home/work/plain"; mkdir -p "$NA2"; echo 'plain file' > "$NA2/p.txt"; conv A "$NA2" p1
(cd "$NA2" && dev A python3 "$S" push) >/dev/null
cat > "$T/claude" <<'C'
#!/usr/bin/env bash
echo "Opening session $3 in Claude Desktop"
C
chmod +x "$T/claude"
dev B python3 "$S" recent | json 'assert any(w["key"] == "folder/work/plain" for w in s["worktree"]) is False, s["worktree"]' "まだリンクしていないものを worktree に出した"
dev B env CCSHARE_CLAUDE="$T/claude" python3 "$S" open p1 --pull --project folder/work/plain --take-files > "$T/o.txt" || { cat "$T/o.txt"; fail "取り込んで開く"; }
cat "$T/o.txt"
cmp "$NA2/p.txt" "$T/B/home/work/plain/p.txt" || fail "取り込んで開くで、ファイルを引き継がない"
echo "worktree: OK"
