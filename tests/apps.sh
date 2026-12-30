#!/usr/bin/env bash
# ほかの PC のデスクトップアプリの一覧を、取り込みタブに同じ題名・同じ並びで出す。まだ共有していないものは共有を頼める
set -euo pipefail
S="$(cd "$(dirname "$0")/../plugins/session-sync/scripts" && pwd)/ccshare.py"
T="$(cd "$(mktemp -d)" && pwd -P)"; trap 'rm -rf "$T"' EXIT
dev() { local n=$1; shift
  CCSHARE_HOME_OVERRIDE="$T/$n/home" CLAUDE_CONFIG_DIR="$T/$n/home/.claude" CCSHARE_DIR="$T/$n/home/.ccshare" \
  CCSHARE_DESKTOP_DIR="$T/$n/desktop" \
  GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t "$@"; }
enc() { python3 -c "import re,sys;print(re.sub(r'[^A-Za-z0-9]','-',sys.argv[1]))" "$1"; }
fail() { echo "FAIL: $*"; exit 1; }
line() { echo '{"type":"user","cwd":"'"$1"'","sessionId":"'$2'","message":{"role":"user","content":"'"$3"'"},"timestamp":"'"$4"'"}'; }
rec() { # デスクトップアプリの記録 (A の desktop): ID, cli, フォルダ, 題名, ミリ秒, [isArchived]
  mkdir -p "$T/A/desktop/claude-code-sessions/acc/org"
  echo '{"sessionId":"local_'$1'","cliSessionId":"'$2'","cwd":"'"$3"'","title":"'"$4"'","lastActivityAt":'$5',"isArchived":'${6:-false}'}' \
    > "$T/A/desktop/claude-code-sessions/acc/org/local_$1.json"; }
git init -q --bare "$T/remote.git"
mk() { git init -q "$2" && (cd "$2" && echo hi > a.txt && git add a.txt && git -c user.name=t -c user.email=t@t commit -qm i && git remote add origin "git@example.com:me/$1.git"); }
PA="$T/A/home/Git/app"; PO="$T/A/home/Git/other"; PN="$T/A/home/scratch"
mk app "$PA"; mk other "$PO"; mkdir -p "$PN"
DA="$T/A/home/.claude/projects/$(enc "$PA")"; DO="$T/A/home/.claude/projects/$(enc "$PO")"; mkdir -p "$DA" "$DO"
line "$PA" w1 "共有しているもの" 2026-12-01T10:00:00Z > "$DA/w1.jsonl"
line "$PO" w2 "まだ共有していないもの" 2026-12-02T10:00:00Z > "$DO/w2.jsonl"
DN="$T/A/home/.claude/projects/$(enc "$PN")"; mkdir -p "$DN"; line "$PN" w3 "git の外のもの" 2026-12-03T10:00:00Z > "$DN/w3.jsonl"
echo memo > "$PN/memo.txt"
rec u1 w1 "$PA" "アプリの題名 1" 1764583200000          # 2025-12-01 10:00 UTC
rec u2 w2 "$PO" "アプリの題名 2" 1764669600000          # 2025-12-02 10:00 UTC (新しい)
rec u3 w3 "$PN" "git の外" 1764756000000                # git の無いフォルダは、ホームからの相対位置 (folder/scratch) で出す
rec u4 w4 "$PA" "アーカイブ済み" 1764756000000 true
dev A python3 "$S" init --remote "$T/remote.git" --device winpc >/dev/null
(cd "$PA" && dev A python3 "$S" push) > "$T/p0.txt" 2>&1 || { cat "$T/p0.txt"; fail push; }
cat "$T/p0.txt"
git clone -q "$T/remote.git" "$T/check"
python3 - "$T/check/desktop/winpc.json" <<'PY' || fail "A のアプリの一覧が共有先に無い"
import json, sys
v = json.load(open(sys.argv[1]))
assert [x["title"] for x in v["sessions"]] == ["git の外", "アプリの題名 2", "アプリの題名 1"], v
assert v["sessions"][0]["key"] == "folder/scratch", v
assert v["sessions"][1]["key"] == "example.com/me/other" and v["sessions"][1]["last"] == "2025-12-02 10:00", v
PY
test ! -e "$T/check/projects/example.com_me_other" || fail "共有していない作業フォルダの中身を送った"

# B (Mac): 取り込みタブに Windows のアプリの一覧が、同じ題名・同じ並びで出る
dev B python3 "$S" init --remote "$T/remote.git" --device mac >/dev/null
dev B python3 "$S" recent > "$T/r.json"
python3 - "$T/r.json" <<'PY' || { cat "$T/r.json"; fail "recent の apps"; }
import json, sys
v = json.load(open(sys.argv[1]))
a = v["apps"]
assert [x["device"] for x in a] == ["winpc"], a
s = a[0]["sessions"]
assert [(x["id"], x["title"], x["stored"], x["requested"]) for x in s] == [("w3", "git の外", False, False), ("w2", "アプリの題名 2", False, False), ("w1", "アプリの題名 1", True, False)], s
assert s[0]["key"] == "folder/scratch" and s[0]["suggest"].endswith("/B/home/scratch"), s[0]
assert all(r["id"] != "w1" for r in v["sessions"]), "アプリの一覧にあるものが、下の一覧にも出ている"
PY
# まだ共有していないものの共有を頼む: A が次に同期するときに送る
dev B python3 "$S" request w2 --project example.com/me/other --device winpc | grep -F "共有を頼みました" >/dev/null || fail "request"
dev B python3 "$S" recent --no-fetch | python3 -c "import json,sys;s=json.load(sys.stdin)['apps'][0]['sessions'];assert s[1]['requested'],s" || fail "頼んだ印"
(cd "$PA" && dev A python3 "$S" push) > "$T/a.txt"
grep -F "頼まれたセッションを 1 件共有しました" "$T/a.txt" >/dev/null || { cat "$T/a.txt"; fail "A が頼まれた共有を送らない"; }
dev B python3 "$S" recent | python3 -c "import json,sys;s=json.load(sys.stdin)['apps'][0]['sessions'];assert s[1]['stored'] and not s[1]['requested'],s" || fail "頼んだあと共有先に無い"
# A のそのほかのセッションは、共有していないまま
git -C "$T/check" pull -q
ls "$T/check/projects/example.com_me_other/sessions/" | grep -v '^w2' && fail "頼んでいないものまで送った"
# git の無いフォルダのセッションも頼める: A は folder/scratch として共有して送る
dev B python3 "$S" request w3 --project folder/scratch --device winpc >/dev/null || fail "request (git の外)"
(cd "$PA" && dev A python3 "$S" push) > "$T/a2.txt"
grep -F "頼まれたセッションを 1 件共有しました" "$T/a2.txt" >/dev/null || { cat "$T/a2.txt"; fail "git の外のセッションを頼んでも送らない"; }
git -C "$T/check" pull -q
test -f "$T/check/projects/folder_scratch/sessions/w3.jsonl" || fail "git の外のセッションが共有先に無い"
# 取り込んで開く
cat > "$T/claude" <<'SH'
#!/usr/bin/env bash
echo "Opening session $3 in Claude Desktop"
SH
chmod +x "$T/claude"
dev B env CCSHARE_CLAUDE="$T/claude" python3 "$S" open w2 --pull --project example.com/me/other --root "$T/B/home/Git/other" | grep -F "Opening session w2" >/dev/null || fail "取り込んで開けない"
# 共有しているものだけ出す設定: 共有していないものの題名は書かない
python3 - "$T/A/home/.ccshare/config.json" <<'PY'
import json, sys, pathlib
st = pathlib.Path(json.load(open(sys.argv[1]))["store"]) / "ccshare.json"
o = json.loads(st.read_text()) if st.exists() else {}
o["desktop_list"] = "shared"; st.write_text(json.dumps(o))
PY
line "$PO" w5 "新しい未共有" 2026-12-03T10:00:00Z > "$DO/w5.jsonl"; rec u5 w5 "$PO" "共有していない題名" 1764842400000
(cd "$PA" && dev A python3 "$S" push) >/dev/null
git -C "$T/check" pull -q
grep -F "共有していない題名" "$T/check/desktop/winpc.json" && fail "shared の設定でも未共有の題名を書いた"
echo "apps: OK"
