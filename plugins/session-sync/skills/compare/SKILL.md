---
description: 2 つの PC で続けて分かれたセッションを比べ、残すほうを選ぶ
argument-hint: "[セッションID] [--keep 残すID]"
allowed-tools: Bash(bash:*)
disable-model-invocation: true
---
!`bash "${CLAUDE_PLUGIN_ROOT}/scripts/run.sh" compare $ARGUMENTS 2>&1 || true`

上の結果をユーザーの言語で短く伝える。
- 分かれたセッションごとに、どこまで同じか (分かれる直前のメッセージ) と、それぞれの版で分かれてから書いた依頼・最後の答えを見比べやすく並べる。
- `--keep` を付けずに実行した場合は、どちらを残すかをユーザーに聞く。ユーザーが選んだら `/session-sync:compare <ID> --keep <残すID>` を案内する (ほかの版は手元のごみ箱 `~/.ccshare/trash` に移し、共有先からも外す。ほかのデバイスの手元のコピーは消さない)。ユーザーが選ぶ前に自分で `--keep` を実行しない。
- `--keep` を実行した場合は、ごみ箱に移した場所と、元に戻す方法を伝える。
- 分かれたセッションが無ければ、そう伝える。
