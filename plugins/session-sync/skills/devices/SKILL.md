---
description: 共有先を使っているデバイス (PC) の一覧と最後に送った時刻を見る。使わなくなったデバイスの登録解除や、このデバイスの名前の変更もできる
argument-hint: "[list|remove <名前>|rename <新しい名前>]"
allowed-tools: Bash(bash:*)
disable-model-invocation: true
---
!`bash "${CLAUDE_PLUGIN_ROOT}/scripts/run.sh" devices $ARGUMENTS 2>&1 || true`

上の結果をユーザーの言語で短く伝える。時刻は UTC なので、分かればユーザーの時刻に直して伝える。
- 長く使っていない印のあるデバイスがあれば、`/session-sync:devices remove <名前>` で登録解除できると添える。
- 登録解除で消えるのは、そのデバイスの記録 (アプリの一覧・作業フォルダの場所・共有の依頼など) だけで、共有したセッションは残る。そのデバイスでまた同期すると自動で登録し直される。
- このデバイス自身は登録解除できない。名前を変えるときは `rename`。
