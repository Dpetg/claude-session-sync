---
description: ほかのデバイスの設定を取り込んで書き換える前の状態に、設定 (settings.json・CLAUDE.md・スキルなど) や MCP の設定を戻す
argument-hint: "[list|latest|<ID>] [--share]"
allowed-tools: Bash(bash:*)
disable-model-invocation: true
---
!`bash "${CLAUDE_PLUGIN_ROOT}/scripts/run.sh" restore $ARGUMENTS 2>&1 || true`

上の結果をユーザーの言語で短く伝える。
- 引数なし / `list`: 元に戻せる控えの一覧。`/session-sync:restore <ID>` で戻せる。`latest` は最後の取り込みの前。
- 戻した後: 戻す前の状態も控えに残るので、戻したこともまた戻せると添える。
- `--share` なしで戻した設定は、このデバイスだけのもの。ほかのデバイスで設定が変わるまで、取り込みで上書きしない。ほかのデバイスにも広げたいときは `--share` を付ける。
- MCP の控え (ID が `mcp-` で始まる) は、次に送るときにほかのデバイスにも送られる。
- 設定の変更は、Claude Code を開き直すと確実に反映される。
