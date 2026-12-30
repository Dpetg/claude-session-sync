---
description: ほかのデバイスで開いたままのセッションを確かめる (同じセッションを両方で続けて分かれるのを防ぐ)
allowed-tools: Bash(bash:*)
disable-model-invocation: true
---
!`bash "${CLAUDE_PLUGIN_ROOT}/scripts/run.sh" active $ARGUMENTS 2>&1 || true`

上の結果をユーザーの言語で短く伝える。開いたままのセッションがあれば、同じセッションを両方で続けると 2 つに分かれるので、どちらか一方だけで続けるよう伝える。印は、各デバイスで自動同期 (`/session-sync:auto on`) をオンにしていると、Claude が答えるたびに共有先に書かれ、終了すると消える。
