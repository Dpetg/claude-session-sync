---
description: 共有しているプラグインの一覧と、次の取り込みで入れる・外すもの。push で今すぐ送り、pull で今すぐ入れる
argument-hint: "[push|pull]"
allowed-tools: Bash(bash:*)
disable-model-invocation: true
---
!`bash "${CLAUDE_PLUGIN_ROOT}/scripts/run.sh" plugins $ARGUMENTS 2>&1 || true`

結果をユーザーの言語で伝える。プラグインの共有がオフなら、`/session-sync:items add plugins` か設定画面 (`/session-sync-settings`) の「共有する項目」でオンにできると伝える。入れたプラグインは `/reload-plugins` と打つか、開き直すと使える。
