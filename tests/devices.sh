#!/usr/bin/env bash
# 設定を元に戻す (restore) と、デバイスの管理 (devices) の通しテスト
set -euo pipefail
S="$(cd "$(dirname "$0")/../plugins/session-sync/scripts" && pwd)/ccshare.py"
T="$(cd "$(mktemp -d)" && pwd -P)"; trap 'rm -rf "$T"' EXIT
dev() { local n=$1; shift
  CCSHARE_HOME_OVERRIDE="$T/$n/home" CLAUDE_CONFIG_DIR="$T/$n/home/.claude" CCSHARE_DIR="$T/$n/home/.ccshare" \
  GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t "$@"; }
fail() { echo "FAIL: $*"; exit 1; }
theme() { python3 -c "import json,sys;print(json.load(open(sys.argv[1])).get('theme'))" "$T/$1/home/.claude/settings.json"; }
git init -q --bare "$T/remote.git"
git init -q "$T/origin" && (cd "$T/origin" && echo hi > a.txt && git add a.txt && git -c user.name=t -c user.email=t@t commit -qm i)
PA="$T/A/home/work/demo"; PB="$T/B/home/src/demo"
for d in "$PA" "$PB"; do git clone -q "$T/origin" "$d"; git -C "$d" remote set-url origin git@example.com:me/demo.git; done
mkdir -p "$T/A/home/.claude" "$T/B/home/.claude/rules"
echo '{"theme":"dark"}' > "$T/A/home/.claude/settings.json"
enc() { python3 -c "import re,sys;print(re.sub(r'[^A-Za-z0-9]','-',sys.argv[1]))" "$1"; }
DA="$T/A/home/.claude/projects/$(enc "$PA")"; mkdir -p "$DA"
echo '{"type":"user","cwd":"'"$PA"'","sessionId":"s1","message":{"role":"user","content":"hi"},"timestamp":"2026-12-01T00:00:00Z"}' > "$DA/s1.jsonl"
echo '{"theme":"mine"}' > "$T/B/home/.claude/settings.json"

dev A python3 "$S" init --remote "$T/remote.git" --device devA >/dev/null
(cd "$PA" && dev A python3 "$S" push) >/dev/null
dev B python3 "$S" init --remote "$T/remote.git" --device devB >/dev/null
OUT=$(cd "$PB" && dev B python3 "$S" pull); echo "$OUT"
[ "$(theme B)" = dark ] || fail "取り込みで設定が入っていない"
echo "$OUT" | grep "restore" >/dev/null || fail "元に戻せることを知らせていない"

echo "== 控えの一覧"
OUT=$(dev B python3 "$S" restore); echo "$OUT"
echo "$OUT" | grep "settings.json" >/dev/null || fail "一覧に settings.json が無い"
ID=$(dev B python3 "$S" restore list --json | python3 -c "import json,sys;print(json.load(sys.stdin)['backups'][0]['id'])")

echo "== 元に戻す (このデバイスだけ)"
dev B python3 "$S" restore latest
[ "$(theme B)" = mine ] || fail "元に戻っていない"
(cd "$PB" && dev B python3 "$S" pull) | grep "元に戻したまま" >/dev/null || fail "戻した設定を取り込みで上書きした"
[ "$(theme B)" = mine ] || fail "戻した設定が取り込みで上書きされた"
N=$(dev B python3 "$S" restore list --json | python3 -c "import json,sys;print(sum(b['reason']=='restore' for b in json.load(sys.stdin)['backups']))")
[ "$N" = 1 ] || fail "戻す前の状態を控えていない ($N)"

echo "== ほかのデバイスで設定が変わったら、また反映する"
echo '{"theme":"light"}' > "$T/A/home/.claude/settings.json"
(cd "$PA" && dev A python3 "$S" pull --no-settings && dev A python3 "$S" push) >/dev/null
(cd "$PB" && dev B python3 "$S" pull) >/dev/null
[ "$(theme B)" = light ] || fail "共有先の設定が変わったのに反映しない"

echo "== 戻した設定を共有先にも送る (--share)"
dev B python3 "$S" restore latest --share | tee "$T/share.txt"
grep "共有先にも送りました" "$T/share.txt" >/dev/null || fail "--share で送っていない"
(cd "$PA" && dev A python3 "$S" pull) >/dev/null
[ "$(theme A)" = mine ] || fail "ほかのデバイスに戻した設定が届いていない ($(theme A))"

echo "== 取り込みで増えた項目は、戻すと消える"
dev A python3 "$S" items add rules >/dev/null
mkdir -p "$T/A/home/.claude/rules" && echo "rule" > "$T/A/home/.claude/rules/r.md"
rmdir "$T/B/home/.claude/rules"
(cd "$PA" && dev A python3 "$S" push) >/dev/null
(cd "$PB" && dev B python3 "$S" pull) >/dev/null
[ -f "$T/B/home/.claude/rules/r.md" ] || fail "rules を取り込んでいない"
dev B python3 "$S" restore latest >/dev/null
[ -e "$T/B/home/.claude/rules" ] && fail "取り込みで増えた rules が戻した後も残っている"

echo "== MCP の控えから戻す"
python3 - "$T/B/home/.claude/.claude.json" <<'PY'
import json, sys; json.dump({"userID": "keep", "mcpServers": {"old": {"command": "x"}}}, open(sys.argv[1], "w"))
PY
mkdir -p "$T/B/home/.ccshare/backup-claude-json"
cp "$T/B/home/.claude/.claude.json" "$T/B/home/.ccshare/backup-claude-json/20200101-000000-000000.json"
python3 - "$T/B/home/.claude/.claude.json" <<'PY'
import json, sys; json.dump({"userID": "keep", "oauth": "new", "mcpServers": {"new": {"command": "y"}}}, open(sys.argv[1], "w"))
PY
dev B python3 "$S" restore mcp-20200101 >/dev/null
python3 - "$T/B/home/.claude/.claude.json" <<'PY' || fail "MCP の戻し方がおかしい"
import json, sys; d = json.load(open(sys.argv[1]))
assert list(d["mcpServers"]) == ["old"], d
assert d["oauth"] == "new" and d["userID"] == "keep", d
PY

echo "== デバイスの一覧"
OUT=$(dev B python3 "$S" devices); echo "$OUT"
echo "$OUT" | grep "\* devB" >/dev/null || fail "このデバイスに印が無い"
echo "$OUT" | grep "devA" >/dev/null || fail "devA が一覧に無い"
dev B python3 "$S" devices --json | python3 -c "
import json,sys; d={r['device']:r for r in json.load(sys.stdin)['devices']}
assert d['devA']['last'] and d['devA']['os'], d
assert d['devB']['me'] and not d['devA']['me'], d"

echo "== 古いデバイスの印"
python3 - "$T/B/home/.ccshare/store/devices/devA.json" <<'PY'
import json, sys; p = sys.argv[1]; d = json.load(open(p)); d["last"] = "2020-01-01T00:00:00Z"; json.dump(d, open(p, "w"))
PY
STORE_B="$T/B/home/.ccshare/store"
for f in "$STORE_B"/projects/*/pushed/devA.json; do [ -f "$f" ] && echo "{}" > "$f"; done
rm -f "$STORE_B/desktop/devA.json"
dev B python3 -c "
import sys; sys.argv=['x']; sys.path.insert(0, '$(dirname "$S")'); import ccshare as c
r={x['device']:x for x in c.device_rows(c.load_config())}; assert r['devA']['idle'], r" || fail "使っていないデバイスに印が無い"
git -C "$STORE_B" checkout -q -- . 2>/dev/null || true

echo "== 登録解除"
OUT=$(dev B python3 "$S" devices remove devB 2>&1 || true)
echo "$OUT" | grep "登録解除できません" >/dev/null || fail "自分自身を登録解除できてしまう"
dev B python3 "$S" devices remove devA
dev B python3 "$S" devices --json | python3 -c "
import json,sys; assert 'devA' not in [r['device'] for r in json.load(sys.stdin)['devices']]" || fail "登録解除したのに残っている"
ls "$STORE_B"/projects/*/sessions/s1.jsonl >/dev/null || fail "セッションまで消えた"
ls "$STORE_B"/projects/*/pushed/devA.json 2>/dev/null && fail "送ったセッションの記録が残っている"
grep -q devA "$STORE_B"/projects/*/project.json && fail "project.json に devA が残っている"
(cd "$PA" && dev A python3 "$S" pull --no-settings && dev A python3 "$S" push --no-settings) >/dev/null
dev B python3 "$S" devices | grep devA >/dev/null || fail "また同期したデバイスが一覧に戻らない"

echo "== 名前の変更"
dev B python3 "$S" devices rename laptop
dev B python3 "$S" devices --json | python3 -c "
import json,sys; d=json.load(sys.stdin); n=[r['device'] for r in d['devices']]
assert d['device']=='laptop' and 'laptop' in n and 'devB' not in n, n"
grep -q '"laptop"' "$STORE_B"/projects/*/project.json || fail "project.json の名前が変わっていない"
dev A python3 "$S" devices | grep laptop >/dev/null || fail "ほかのデバイスに新しい名前が届いていない"
echo "OK devices"
