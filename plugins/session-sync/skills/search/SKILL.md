---
description: セッションの本文 (依頼と Claude の答え) を、このデバイスと共有先から探す
argument-hint: "<言葉> [言葉...] [--tools] [--local] [--project キー]"
allowed-tools: Bash(bash:*)
disable-model-invocation: true
---
!`bash "${CLAUDE_PLUGIN_ROOT}/scripts/run.sh" search $ARGUMENTS 2>&1 || true`

上の結果をユーザーの言語で短く伝える。
- 見つかったセッションを、題名・最後に使った時刻・場所 (このデバイス / 共有先とデバイス名)・抜き出しの表で見せる。
- 開くには `/session-sync:open <ID>`。共有先だけにあるものは `/session-sync:open <ID> --pull --project <キー>` か、設定画面 (`/session-sync-settings`) の「検索」タブの「取り込んで開く」を使うと伝える。
- 言葉を空白で区切ると、すべてを含むセッションを探す。ツールの入出力 (コマンドやファイルの中身) も探すには `--tools`。
- 言葉が指定されていなければ、探す言葉を聞く。
