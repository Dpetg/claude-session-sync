---
description: 起動時に pull、Claude が答えるたびと終了時に push を自動で行うかを切り替える (このデバイス)
argument-hint: "[on|off] [--turns on|off]"
allowed-tools: Bash(bash:*)
disable-model-invocation: true
---
!`bash "${CLAUDE_PLUGIN_ROOT}/scripts/run.sh" auto $ARGUMENTS 2>&1 || true`

結果をユーザーの言語で伝える。自動同期は、共有先にリンク済みの作業フォルダ (一度 push したもの、または git remote が一致するもの) でだけ動く。いま開いているセッション自体は起動時の pull で書き換えない。答えるたびの送信はバックグラウンドで行い、続けて答えるときは数分ごとにまとめて送る (`--turns off` で止められる)。元の PC がスリープしても、最後の答えまでは共有先に残るので、ほかの PC で続けられる。
