#!/usr/bin/env bash
# プラグインの共有 (items add plugins) と、settings.json から使っている ~/.claude のファイル (ステータスラインなど) の共有のテスト。
# installed_plugins.json / known_marketplaces.json を手で作り、本物の claude の代わりに、それらを書き換えて引数を記録する偽物を使う
set -euo pipefail
SD="$(cd "$(dirname "$0")/../plugins/session-sync/scripts" && pwd)"; S="$SD/ccshare.py"
T="$(cd "$(mktemp -d)" && pwd -P)"; [ -n "${KEEP:-}" ] || trap 'rm -rf "$T"' EXIT
dev() { local n=$1; shift
  env -u CLAUDE_CODE_EXECPATH CCSHARE_HOME_OVERRIDE="$T/$n/home" CLAUDE_CONFIG_DIR="$T/$n/home/.claude" CCSHARE_DIR="$T/$n/home/.ccshare" \
  CCSHARE_CLAUDE="$T/claude" FAKE_LOG="$T/$n/log" \
  GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t "$@"; }
fail() { echo "FAIL: $*"; exit 1; }
has() { grep -F -- "$1" "$2" >/dev/null; }
git init -q --bare "$T/remote.git"

cat > "$T/claude.py" <<'PY'
import json, os, sys
d = os.path.join(os.environ["CLAUDE_CONFIG_DIR"], "plugins")
os.makedirs(d, exist_ok=True)
km, ip = os.path.join(d, "known_marketplaces.json"), os.path.join(d, "installed_plugins.json")
load = lambda p, e: json.load(open(p)) if os.path.exists(p) else e
def save(p, o):
    json.dump(o, open(p, "w"), indent=2)
a = sys.argv[1:]
with open(os.environ["FAKE_LOG"], "a") as f:
    f.write(" ".join(a) + "\n")
if a[:3] == ["plugin", "marketplace", "add"]:
    src = a[3]
    if os.path.isdir(src):
        name = json.load(open(os.path.join(src, ".claude-plugin", "marketplace.json")))["name"]
        s = {"source": "directory", "path": src}
    else:
        name, s = src.split("/")[-1], {"source": "github", "repo": src}
    k = load(km, {}); k[name] = {"source": s, "installLocation": "/x"}; save(km, k)
    print(json.dumps({"command": "marketplace-add", "outcome": "ok", "marketplace": name}))
elif a[:2] == ["plugin", "install"]:
    pid = a[2]
    if pid.split("@")[1] not in load(km, {}):
        print(json.dumps({"command": "install", "outcome": "error", "message": "marketplace not found"})); sys.exit(1)
    i = load(ip, {"version": 2, "plugins": {}}); i["plugins"][pid] = [{"scope": "user", "version": "1.0.0"}]; save(ip, i)
    print(json.dumps({"command": "install", "outcome": "ok"}))
elif a[:2] == ["plugin", "uninstall"]:
    i = load(ip, {"version": 2, "plugins": {}}); i["plugins"].pop(a[2], None); save(ip, i)
    print(json.dumps({"command": "uninstall", "outcome": "ok"}))
PY
printf '#!/usr/bin/env bash\nexec python3 "%s" "$@"\n' "$T/claude.py" > "$T/claude"; chmod +x "$T/claude"

# A: GitHub のマーケットプレイス (x/tools) と手元のフォルダのマーケットプレイスからプラグインを入れている
CA="$T/A/home/.claude"; CB="$T/B/home/.claude"
mkdir -p "$CA/plugins" "$CB/plugins" "$T/A/home/mkt/.claude-plugin" "$T/B/home/mkt/.claude-plugin"
echo '{"name":"my-local"}' > "$T/A/home/mkt/.claude-plugin/marketplace.json"
echo '{"name":"my-local"}' > "$T/B/home/mkt/.claude-plugin/marketplace.json"
cat > "$CA/plugins/known_marketplaces.json" <<J
{"tools": {"source": {"source": "github", "repo": "x/tools"}, "installLocation": "/a"},
 "my-local": {"source": {"source": "directory", "path": "$T/A/home/mkt"}, "installLocation": "$T/A/home/mkt"},
 "claude-session-sync": {"source": {"source": "github", "repo": "Dpetg/claude-session-sync"}, "installLocation": "/b"}}
J
cat > "$CA/plugins/installed_plugins.json" <<J
{"version": 2, "plugins": {
  "foo@tools": [{"scope": "user", "version": "1.2.0"}],
  "bar@my-local": [{"scope": "user", "version": "0.1.0"}],
  "team@tools": [{"scope": "project", "projectPath": "$T/A/home/work", "version": "1.0.0"}],
  "session-sync@claude-session-sync": [{"scope": "user", "version": "0.23.0"}]}}
J
# ステータスラインのスクリプトを settings.json から使っている (/statusline で作られる形)
cat > "$CA/settings.json" <<J
{"statusLine": {"type": "command", "command": "bash $CA/statusline-command.sh"},
 "enabledPlugins": {"foo@tools": true, "bar@my-local": true}}
J
printf '#!/bin/sh\necho hi\n' > "$CA/statusline-command.sh"; chmod +x "$CA/statusline-command.sh"
# B: 同じ x/tools を別の名前で登録している (プラグインはまだ無い)
cat > "$CB/plugins/known_marketplaces.json" <<J
{"tools-renamed": {"source": {"source": "github", "repo": "X/Tools"}, "installLocation": "/c"}}
J

dev A python3 "$S" init --remote "$T/remote.git" --device devA >/dev/null
STORE="$T/A/home/.ccshare/store"

echo "== 既定: プランは共有しない。settings.json から使っているスクリプトは設定と一緒に送る"
dev A python3 "$S" items | tee "$T/o.txt"
has "plugins: 共有しない" "$T/o.txt" || fail "plugins が既定でオフでない"
has "settings.json から使っているので共有: statusline-command.sh" "$T/o.txt" || fail "参照しているスクリプトの表示"
dev A python3 "$S" push --all | tee "$T/o.txt"
test ! -e "$STORE/plugins.json" || fail "既定でプラグインを送った"
test -f "$STORE/config/statusline-command.sh" || fail "ステータスラインのスクリプトを送っていない"
has '{{CCSHARE_HOME}}/.claude/statusline-command.sh' "$STORE/config/settings.json" || fail "settings.json のパス"
dev A python3 "$S" choices | python3 -c 'import json,sys; d=json.load(sys.stdin); assert "statusline-command.sh" in d["always_shared"], d["always_shared"]; assert any(i["name"]=="plugins" for i in d["items"])'

echo "== オンにすると user スコープのプラグインとマーケットプレイスを送る (このプラグイン自身と project スコープは送らない)"
dev A python3 "$S" items add plugins >/dev/null
dev A python3 "$S" push --all | tee "$T/o.txt"
has "foo@tools" "$T/o.txt" || fail "送った表示"
python3 - "$STORE/plugins.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
assert set(d["plugins"]) == {"foo@tools", "bar@my-local"}, d["plugins"]
assert set(d["marketplaces"]) == {"tools", "my-local"}, d["marketplaces"]
assert d["marketplaces"]["my-local"]["path"] == "{{CCSHARE_HOME}}/mkt", d["marketplaces"]
PY

echo "== B: 取り込むと、同じ入手元のマーケットプレイスはそのまま使い、無いものは追加してから入れる"
dev B python3 "$S" init --remote "$T/remote.git" --device devB >/dev/null
dev B python3 "$S" pull --all | tee "$T/o.txt"; cat "$T/B/log"
has "plugin install foo@tools-renamed --scope user --json" "$T/B/log" || fail "別名のマーケットプレイスから入れていない"
has "plugin marketplace add x/tools" "$T/B/log" && fail "登録済みのマーケットプレイスを追加し直した"
has "plugin marketplace add $T/B/home/mkt --json" "$T/B/log" || fail "フォルダのマーケットプレイスを B のパスで追加していない"
has "plugin install bar@my-local --scope user --json" "$T/B/log" || fail "bar を入れていない"
has "/reload-plugins" "$T/o.txt" || fail "反映のしかたの案内"
test -x "$CB/statusline-command.sh" || fail "ステータスラインのスクリプトが届いていない (実行権限ごと)"
has "bash $CB/statusline-command.sh" "$CB/settings.json" || fail "B の settings.json のパス"

echo "== もう一度取り込んでも、送っても何もしない"
: > "$T/B/log"
dev B python3 "$S" pull --all >/dev/null
test ! -s "$T/B/log" || fail "入れたものをまた入れようとした: $(cat "$T/B/log")"
cp "$STORE/plugins.json" "$T/before.json"
dev B python3 "$S" push --all >/dev/null
dev A python3 "$S" pull --all >/dev/null
cmp "$STORE/plugins.json" "$T/before.json" || fail "B の push で plugins.json が変わった: $(cat "$STORE/plugins.json")"
test ! -s "$T/A/log" 2>/dev/null || fail "A で claude を実行した"

echo "== A で外すと、共有先から消え、B でも外す"
python3 - "$CA/plugins/installed_plugins.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1])); del d["plugins"]["bar@my-local"]; json.dump(d, open(sys.argv[1], "w"))
PY
dev A python3 "$S" push --all | tee "$T/o.txt"
has "bar@my-local を共有から外しました" "$T/o.txt" || fail "外した表示"
: > "$T/B/log"
dev B python3 "$S" pull --all | tee "$T/o.txt"
has "plugin uninstall bar@my-local --scope user --json" "$T/B/log" || fail "B で外していない"
dev B python3 "$S" plugins | tee "$T/o.txt"
has "foo@tools  (両方)" "$T/o.txt" || fail "一覧"

echo "== B で外したものは、A の取り込みで入れ直さない"
python3 - "$CB/plugins/installed_plugins.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1])); del d["plugins"]["foo@tools-renamed"]; json.dump(d, open(sys.argv[1], "w"))
PY
python3 - "$CA/plugins/installed_plugins.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1])); d["plugins"]["baz@tools"] = [{"scope": "user", "version": "2.0.0"}]; json.dump(d, open(sys.argv[1], "w"))
PY
dev A python3 "$S" push --all >/dev/null   # baz を送る
: > "$T/B/log"
dev B python3 "$S" plugins | tee "$T/o.txt"
has "次の取り込みで入れる: baz@tools" "$T/o.txt" || fail "入れる予定の表示"
dev B python3 "$S" push --all >/dev/null   # foo を共有から外す
: > "$T/A/log"
dev A python3 "$S" pull --all | tee "$T/o.txt"
has "plugin uninstall foo@tools --scope user --json" "$T/A/log" || fail "A で foo を外していない"
has "plugin install" "$T/A/log" && fail "A で入れ直した"
python3 -c 'import json,sys; p=json.load(open(sys.argv[1]))["plugins"]; assert set(p)=={"baz@tools"}, p' "$STORE/plugins.json"

echo "== 起動時はバックグラウンドで入れ、結果を次の起動時に知らせる"
: > "$T/B/log"
dev B python3 -c 'import sys; sys.path.insert(0, sys.argv[1]); import ccshare as c; cfg = c.load_config(); c.store_fetch(cfg); c.start_plugin_pull(cfg)' "$SD"
for _ in $(seq 50); do [ -f "$T/B/home/.ccshare/plugins-note.json" ] && break; sleep 0.2; done
has "plugin install baz@tools-renamed" "$T/B/log" || fail "バックグラウンドで入れていない: $(cat "$T/B/home/.ccshare/plugins.log")"
dev B python3 -c 'import sys; sys.path.insert(0, sys.argv[1]); import ccshare as c; n = c.take_plugin_note(); assert "baz@tools-renamed" in n["lines"][0], n; assert c.take_plugin_note() is None' "$SD"

echo "== claude コマンドが無いときは、打つコマンドを案内する"
python3 - "$CA/plugins/installed_plugins.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1])); d["plugins"]["qux@tools"] = [{"scope": "user", "version": "1"}]; json.dump(d, open(sys.argv[1], "w"))
PY
dev A python3 "$S" push --all >/dev/null
dev B env CCSHARE_CLAUDE= PATH="$(dirname "$(command -v git)"):/usr/bin:/bin" python3 "$S" plugins pull | tee "$T/o.txt"
has "claude plugin install qux@tools-renamed --scope user" "$T/o.txt" || fail "手で入れるコマンドの案内"

echo "== オフにすると共有先から消す"
dev A python3 "$S" items remove plugins >/dev/null
test ! -e "$STORE/plugins.json" || fail "plugins.json が残っている"
echo "OK"
