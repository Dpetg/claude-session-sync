---
description: Claude Code のセッション履歴と設定を Windows / macOS / Linux や別デバイス間で共有・再開する仕組み (session-sync プラグイン) の使い方。「別のPCでセッションを続けたい」「履歴を同期したい」「デバイス間でファイルが一致しているか確認したい」ときに使う。
---

# session-sync

セッション履歴 (`~/.claude/projects/` の jsonl) と設定 (`settings.json`, `CLAUDE.md`, `agents/`, `commands/`, `skills/` など) を、git リポジトリやクラウドドライブ経由でデバイス間に共有する。作業フォルダのファイル自体は Git で共有する前提で、ファイルが一致しているかを確認する。コミット前の変更 (git の無いフォルダではファイルそのもの) は `/session-sync:worktree` でほかのデバイスに引き継げる。

ユーザーが操作するときは次のコマンドを案内する (自分で実行してよいのは、ユーザーに頼まれたときだけ)。

| コマンド | 内容 |
|---|---|
| `/session-sync:setup` | 初期設定 (共有先の用意から自動同期オンまで) |
| `/session-sync:pull` | 他のデバイスのセッションと設定を取り込む |
| `/session-sync:push` | このデバイスのセッションと設定を送る |
| `/session-sync:list` | 共有されているセッションの一覧 |
| `/session-sync:open [ID]` | 取り込んだセッションを Claude デスクトップアプリで開く |
| `/session-sync:search <言葉>` | セッションの本文 (依頼と答え) を、このデバイスと共有先から探す |
| `/session-sync:compare [ID] [--keep ID]` | 2 つの PC で続けて分かれたセッションを比べ、残すほうを選ぶ |
| `/session-sync:active` | ほかのデバイスで開いたままのセッション (両方で続けると分かれる) |
| `/session-sync:verify` | ファイルが他のデバイスと一致しているか |
| `/session-sync:worktree` | 作業中のファイル (コミット前の変更・まだ push していないコミット・git の無いフォルダのファイル) を渡す (`send`) / 受け取る (`take`) |
| `/session-sync:items` | 共有する設定項目の追加・削除 (例: `add rules`, `add mcp`, `add file-history`, `add plugins`) |
| `/session-sync:plugins` | 共有しているプラグインの一覧 / `push` で今すぐ送る / `pull` で今すぐ入れる |
| `/session-sync:exclude` | 作業フォルダ・セッションを同期から外す (`project` / `session [ID]`) |
| `/session-sync:include` | 除外を取り消す |
| `/session-sync-settings` | 設定画面 (共有する項目・作業フォルダ・セッションを一覧でオン・オフして保存。このデバイスのまだ共有していない作業フォルダ・セッションも選んで共有できる。デスクトップアプリの左の一覧のセクションごとにも並べられる (読むだけ)。「取り込み」タブで、共有先のセッションを取り込み先のフォルダを決めて選んで取り込める) |
| `/session-sync:choose` | 共有する項目・作業フォルダ・セッションを選択肢から選んで切り替える |
| `/session-sync:auto on` | 起動時 pull / 終了時 push を自動化 |
| `/session-sync:secrets` | 秘密情報の扱い (伏せ字 / 警告のみ / 送らない) |
| `/session-sync:slim` | 共有先のコピーからフックの出力・画像を削る設定 |
| `/session-sync:prune` | 共有先から古いセッションを外して容量を減らす |
| `/session-sync:encrypt` | 共有先のデータの暗号化 (`on` / `off` / 鍵の確認・取り込み)。鍵の文字列はチャットに出さず、設定画面の「暗号化」タブかユーザー自身のターミナルで扱う |
| `/session-sync:restore` | 取り込みで書き換えた設定・MCP の設定を、取り込む前の状態に戻す (`list` / `latest` / `<ID>`、`--share` でほかのデバイスにも送る) |
| `/session-sync:devices` | 共有先を使っているデバイスと最後に送った時刻。`remove <名前>` で使わなくなったデバイスを登録解除 (共有したセッションは残る)、`rename <名前>` でこのデバイスの名前を変える |
| `/session-sync:status` | 状態の確認 |

スクリプトを直接実行する場合は `bash "${CLAUDE_PLUGIN_ROOT}/scripts/run.sh" <サブコマンド>`。

## 仕組み

- セッションの中の絶対パス (作業フォルダの場所、ホーム) を `{{CCSHARE_PROJECT}}` / `{{CCSHARE_HOME}}` に置き換えて保存し、取り込み先のパスに戻す。Claude Code は「作業ディレクトリのパスを変換した名前のフォルダ」からセッションを探すため、取り込み先のパスに合わせたフォルダに置き直す。これで OS やパスが違っても `claude --resume` で再開できる。
- 作業フォルダは git の `origin` URL で対応付ける。git の無いフォルダは、ホームからの相対位置 (`folder/Documents/notes` のようなキー) で対応付けるので、ほかのデバイスでも同じ場所にあれば名前を付けなくても自動でつながる。違う場所に置いたときや remote の無い git は `run.sh link --key <共通の名前>` を各デバイスで実行する。ホームフォルダそのものは作業フォルダにしない。
- 同じセッションを両方のデバイスで進めた場合は、片方を別 ID のセッションとして残す (どちらも消えない)。`/session-sync:compare` で比べて残すほうを選べる。自動同期中は、ほかのデバイスで開いたままのセッションを開いたり依頼を送ったりすると知らせるので、そのときは作業を始める前に利用者に伝えて、ここで続けるかを確かめる。
- OS ごとに変えたい設定は、共有先の `config/settings.windows.json` / `settings.mac.json` / `settings.linux.json` に書くとその OS でだけ上書きされる。
- Claude Code が作業フォルダごとに書き溜める自動メモリ (`~/.claude/projects/<作業フォルダ>/memory/`) も共有する。両方で書き換わった場合は、相手側の版を `*.from-other-device.md` として隣に置く。
- 送る前に API キー・トークン・秘密鍵などを検出し、既定では `[REDACTED:種類]` に置き換える (手元は書き換えない)。
- プランモードのプランはセッションと一緒に共有する (既定オン)。`items add file-history` で編集前のスナップショット (別デバイスでもチェックポイントを戻せる)、`items add mcp` で `~/.claude.json` の MCP サーバ (user / local スコープ) も共有する。MCP の env・headers の値など秘密は送らず、取り込み先の手元の値を使う。手元に無ければそのサーバは追加せず、要る値を知らせる。
- `items add plugins` で、入れているプラグイン (user スコープ) とマーケットプレイスを共有し、ほかのデバイスでは公式の `claude plugin marketplace add` / `claude plugin install` で同じものを入れる (起動時はバックグラウンド)。片方で外したものは外す。settings.json が呼んでいる `~/.claude` の中のファイル (ステータスラインのスクリプトなど) は自動で設定と一緒に共有する。
- `exclude project` / `exclude session [ID]` で同期から外す。全デバイスに効き、共有先からは消すが手元は消さない。
- 認証情報 (`.credentials.json`)、`~/.claude.json` のアカウント情報、`settings.local.json` は共有しない。
- ファイル確認では `.gitignore` 対象、`.env*`, `*.local.*`, `.venv/`, `node_modules/` などの環境固有ファイルを除外し、改行コードの差は無視する。作業フォルダ直下の `.ccshareignore` で除外を追加できる。
