# session-sync — continue Claude Code sessions across devices and OSes

English | [日本語](README.ja.md)

A Claude Code plugin that shares your **conversation history and settings** between Windows, macOS and Linux, across dual-boot setups and multiple machines, so you can `claude --resume` on one device a session you started on another.

## Features

- Send and receive conversations and settings with `/session-sync:push` and `/session-sync:pull`
- Resume even when the project lives at a different path on each OS (paths inside conversations are rewritten automatically)
- If the same conversation was continued on two devices, both versions are kept, the other one as a separate session
- Check that your project files match the other device (environment-specific files such as `.env` and `node_modules/`, and line-ending differences, are ignored)
- `/session-sync:auto on` pulls when Claude Code starts and pushes when it exits
- Also shares Claude Code's per-project auto memory (`~/.claude/projects/<project>/memory/`)
- Detects API keys, tokens and private keys before pushing and masks them as `[REDACTED:<kind>]` (your local copy is untouched)
- `/session-sync:encrypt on` encrypts everything stored in the sync repository; the key stays on your devices ([Encrypting the sync repository](#encrypting-the-sync-repository))
- `/session-sync:prune` removes old conversations from the sync repository and can squash its git history to reclaim space
- `/session-sync:exclude` keeps a whole project or a single conversation out of sync, or toggle them in the `/session-sync-settings` pane
- Hand over uncommitted changes and unpushed commits to another device and keep working (`/session-sync:worktree`, see [Handing over work in progress](#handing-over-work-in-progress))
- Folders without git are shared without naming them, as long as they sit at the same place under your home folder on each device; their files can be handed over too
- Plan-mode plans travel with their conversation. Pre-edit snapshots (file-history) and MCP server settings (without secret values) can be shared too
- `/session-sync:restore` puts settings and MCP settings back to how they were before a pull changed them ([Restoring settings](#restoring-settings))
- `/session-sync:devices` lists the devices using the sync repository with the time each last sent, and unregisters devices you no longer use ([Managing devices](#managing-devices))
- Installed plugins and their marketplaces can be shared too, and the same plugins are installed on your other PCs ([Plugins](#plugins))
- When a new version is out, the settings pane and the band above the prompt say so, and the pane's update button installs it ([Updating the plugin](#updating-the-plugin))

Project files themselves are expected to be shared with Git. This plugin only shares Claude Code's own data.

## Requirements

- Claude Code
- Python 3.8+ (standard library only; `py` works on Windows)
- git and a **private** git repository to sync through (GitHub, GitLab, or your own git server), or a synced folder such as OneDrive, Dropbox or Google Drive
- On Windows, Git for Windows (Git Bash)
- Only for encryption: the Python cryptography library (`/session-sync:encrypt install` installs it)

## Install

```
/plugin marketplace add Dpetg/claude-session-sync
/plugin install session-sync@claude-session-sync
```

## Usage

1. On each device, install the plugin and run `/session-sync:setup` in the directory of a project you want to share.
   - If you are logged in to the [GitHub CLI (gh)](https://cli.github.com/), this creates the private repository `<you>/claude-sessions` (or reuses it on later devices), pushes from the first device or pulls on later ones, and turns on auto sync (pull on start, push on exit), all in one step.
   - To use a cloud drive, run `/session-sync:setup onedrive` (or `dropbox`, `gdrive`, `icloud`, `box`). It finds that drive's synced folder on the device and uses a `claude-sessions` folder inside it. If it can't find it, pass the path instead: `/session-sync:setup "D:\OneDrive\claude-sessions"`
   - To use git without gh, pass the URL of an empty **private** repository: `/session-sync:setup https://github.com/<you>/claude-sessions`
2. For other projects, run `/session-sync:push` once in their directory; after that they sync automatically.
3. Open a pulled conversation with `claude --resume` (or `/resume`). To continue it in the Claude desktop app, press "デスクトップアプリで開く" (open in the desktop app) next to it in the settings pane, or run `/session-sync:open <ID>` (see [Resume in the desktop app](#resume-in-the-desktop-app)).

| Command | What it does |
|---|---|
| `/session-sync:setup [onedrive\|dropbox\|gdrive\|icloud\|box\|URL\|owner/repo\|folder] [--join]` | Initial setup (with no argument, creates a private repository with gh; `--join` joins a store another PC already uses) |
| `/session-sync:pull` | Pull conversations and settings from other devices |
| `/session-sync:push` | Push this device's conversations and settings |
| `/session-sync:list` | List shared conversations |
| `/session-sync:open [ID]` | Open a pulled conversation in the Claude desktop app (default: the one last updated in this project) |
| `/session-sync:search <words>` | Search session text on this device and in the sync store |
| `/session-sync:compare [ID] [--keep ID]` | Compare split sessions and keep one |
| `/session-sync:active` | Sessions still open on other devices |
| `/session-sync:verify` | Check that project files match the device that pushed last |
| `/session-sync:worktree [status\|send\|take\|clear]` | Hand work in progress (uncommitted changes and more) to another device, or take it over |
| `/session-sync:items [add\|remove] <name>` | Add or remove shared settings items (e.g. `add rules`, `add mcp`, `add file-history`, `add plugins`) |
| `/session-sync:plugins [push\|pull]` | List shared plugins / push or install now |
| `/session-sync:exclude [project\|session] [target]` | Keep a project or conversation out of sync (no argument: list) |
| `/session-sync:include project\|session [target]` | Undo an exclusion |
| `/session-sync-settings` | Open the settings pane: toggle shared items, projects and conversations in lists and save |
| `/session-sync:choose [items\|projects\|sessions]` | Pick shared items, projects and conversations from choices inside Claude Code |
| `/session-sync:auto [on\|off] [--turns on\|off]` | Pull on start / push after each reply and on exit (per device) |
| `/session-sync:secrets [mask\|warn\|block]` | How to handle secrets found in conversations |
| `/session-sync:slim [hooks\|images] [on\|off]` | Trim hook output and images from the shared copy |
| `/session-sync:prune [--older-than DAYS] [--squash]` | Remove old conversations from the sync repository / squash its history |
| `/session-sync:status` | Show the current state |
| `/session-sync:update [--check]` | Check for a new version of the plugin and update it (`--check` only checks) |

### Resume in the desktop app

Pulled conversations can also be continued in the Code tab of the Claude desktop app. Open one in any of these ways:

- In the settings pane (`/session-sync-settings`), press "デスクトップアプリで開く" next to a conversation that is on this device, in the pull tab or the share tab.
- Run `/session-sync:open <ID>` (find the ID with `/session-sync:list`; a prefix is enough). It works from Claude Code in a terminal and from the desktop app.
- Type `/resume` in the desktop app's prompt box and pick it from the list (a feature of the app).

The first two run Claude Code's official `claude --desktop --resume <ID>` in the conversation's folder. The conversation joins the app's sidebar and continues where it left off. session-sync never writes the app's files. This needs the `claude` command (Claude Code v2.1.285 or later), signed in with a Claude subscription (Pro, Max and so on). A conversation that is running in another terminal or in the background can't be opened. If it fails, run the command it prints in a terminal to see why.

A conversation from another PC that is already in the app's sidebar is not the pulled copy. It is that PC's session, listed through your account because it was connected to Remote Control; opening it shows "Remote Control" at the bottom left and connects to that PC ("Can't reach your computer" when it is asleep). To continue on this device, open the pulled copy in one of the ways above.

#### Continue a conversation from another PC

The top of the settings pane's pull tab shows, for each other PC, "<PC name> のアプリの一覧": that PC's desktop app sidebar, with the same titles in the same order (v0.22.0 and later; on every push each PC writes the titles, last-used times and sections of its sidebar to `desktop/<device>.json` in the sync repository, only reading the app's data; sessions in git repositories without a remote, and archived ones, are left out; folders without git are listed by their place under the home folder (v0.24.0 and later)). Sessions that PC has not shared yet are listed by title only, with "共有を頼む" (ask to share): the next time that PC syncs (Claude Code start, each reply, exit, push, or opening the settings pane) it shares and pushes just that session. To keep unshared titles out of the sync repository, set `"desktop_list": "shared"` (shared ones only) or `"off"` in its `ccshare.json`. Below that, "そのほか、ほかの PC で最近使ったセッション" lists other conversations recently used on other PCs, newest first, reading the latest state of the sync repository each time. Find the one with the same title as the entry in the app's sidebar and press "取り込んで開く" (pull and open): it pulls the conversation to this device (or brings it up to date) and opens it in the desktop app as this device's session. A project with no folder here yet goes to the suggested folder. From the command line: `ccshare open <ID> --pull --project <key>`.

With auto sync on (`/session-sync:auto on`), conversations are also pushed in the background after each of Claude's replies (replies in quick succession are batched for about 3 minutes). So even if the original PC goes to sleep or shuts down, everything up to the last reply is in the sync repository and can be continued elsewhere. This adds commits; shrink the history with `/session-sync:prune --squash`, or push only on exit with `/session-sync:auto --turns off`.

Up to v0.19.0 the shared copy also carried the conversation's link to Remote Control (its `bridge-session` lines), so a pulled copy could still try to connect to the original PC. From v0.20.0 these lines are never sent to the sync repository or written when pulling. Lines left in copies pulled by an earlier version are removed on the next pull or by "open in the desktop app". Lines written on this device are kept.

### Updating the plugin

When a new version is out, the band above the prompt shows `新しい版 vX.Y.Z があります` (a new version is available). Its button opens the settings pane: press **更新する** (update) at the top, then **今すぐ反映する** (apply now) to switch to the new version without restarting. Apply now is the same as typing `/reload-plugins`, which also works in the Desktop app's prompt. If the new version doesn't show up, restart the app. Your sharing settings and sessions are kept.

- The plugin checks for a new version when Claude Code starts and when the pane opens, at most once every 12 hours (**新しい版を確かめる** checks again now). It only reads the marketplace's `plugin.json`. If it can't check, for example offline, everything else keeps working.
- It only updates when you press the button or run `/session-sync:update`. It runs Claude Code's own commands, `claude plugin marketplace update claude-session-sync` and `claude plugin update session-sync@claude-session-sync`.
- It looks for the `claude` command on PATH, then falls back to the running Claude Code (including the one inside the Desktop app). If neither is found, the pane shows how to update by hand: run the two commands above in a terminal (PowerShell on Windows), then type `/reload-plugins` or restart the app. You can install the `claude` command from [Claude Code setup](https://code.claude.com/docs/en/setup).

- What changed in each version: [CHANGELOG.md](CHANGELOG.md). Each version also has a [release](https://github.com/Dpetg/claude-session-sync/releases) from v0.27.0 on.

### Renamed from session-share

Since v0.18.0 this plugin is called **session-sync** instead of **session-share** (the repository is `Dpetg/claude-session-sync`; GitHub redirects the old URL). Devices that already have session-share switch over with a normal update:

1. In the settings pane (`/session-share-settings`), press "更新する" (update) and then "今すぐ反映する" (apply now) (v0.16.0 or later). On older versions, run `claude plugin marketplace update claude-session-share` and `claude plugin update session-share@claude-session-share` in a terminal (PowerShell on Windows) and reopen Claude Code.
2. The transitional session-share installs session-sync and removes itself. When the open pane says it switched to session-sync, press "今すぐ反映する" again (or reopen the app).

- The store, sharing settings, encryption key, pull choices and auto-sync setting (`~/.ccshare/`) are kept. The store format does not change, so devices that have not switched yet keep syncing.
- Commands are now `/session-sync:…` and the settings pane is `/session-sync-settings`.
- The transitional session-share does not auto-sync, so sync never runs twice during the switch. If an old session-share (v0.17.0 or earlier) and session-sync are both installed, the settings pane and startup message say so, and a button removes the old one.
- This is unrelated to the npm package [session-sync](https://github.com/npow/session-sync) (which moves conversations from Claude Code to Codex and others). Command names and storage differ, so both can be installed.

## Concurrent-use warning, full-text search and split sessions

### Don't continue the same session on two PCs (v0.26.0)

If the same session is continued on two PCs at once, the next sync splits it into two sessions. With auto sync on (`/session-sync:auto on`), each PC writes an "open here" mark for the session to the sync store (`projects/<project>/active/<device>.json`) every time Claude replies, and removes it on exit. Other PCs read it and warn you:

- In the settings pane's pull tab: "<PC> で開いたまま (最後の応答 N 分前)" (still open on <PC>, last reply N minutes ago). "取り込んで開く" and "デスクトップアプリで開く" also show a note afterwards (they still open the session).
- When you open that session (session start): if it is still open on another PC, or the sync store has a newer continuation that is not pulled yet, both you and Claude are told.
- When you send a prompt: if the store has not been checked for 2 minutes it is fetched, and if another PC has continued this session you get a warning. Claude tells you before starting work and asks whether to continue here. Each continuation is reported once.
- `/session-sync:active` lists sessions still open on other PCs; `/session-sync:status` shows them too.

Marks older than 12 hours since the last reply are treated as forgotten (sleep etc.) and ignored. Marks are written only for shared sessions, and not on devices with `--turns off`.

### Search session text

`/session-sync:search <words>` or the settings pane's "検索" (search) tab searches the text of sessions (your prompts and Claude's replies), both on this device and in the sync store (not yet pulled), and shows titles, where they are and a snippet. Words separated by spaces must all appear (case-insensitive). `--tools` also searches tool input and output (commands run, file contents read). Results open with "デスクトップアプリで開く" or "取り込んで開く".

### Compare split sessions and keep one

Sessions split by being continued on two PCs are found by `/session-sync:compare` or the settings pane's "分かれたセッション" (split sessions) tab. Split versions keep the same message IDs up to the split, so splits from earlier versions are found too. It shows how much is shared (the last message before the split) and, for each version, the prompts and last reply written after the split and which PC it came from.

"これを残す" (keep this; `/session-sync:compare <ID> --keep <ID to keep>`) moves the other versions to `~/.ccshare/trash/<time>/` on this device and removes them from the sync store. Copies on other PCs are not deleted, but are not shared again unless continued there (the same mark as prune). Move a file back from the trash to undo. Versions still open on another PC, or possibly open on this device, are refused until closed (`--force` if the mark is stale).

## Using a cloud drive

The synced folder of OneDrive, Dropbox, Google Drive, iCloud Drive or Box can be the sync target. No git or GitHub account is needed.

- `/session-sync:setup onedrive` (and so on) looks for that drive's synced folder on the device: `%OneDrive%` on Windows, `~/Library/CloudStorage/...` on macOS, `G:\My Drive` for Google Drive for desktop, and similar. `drives` lists what it finds.
- Files are written through a temporary file, and files whose content did not change are not rewritten, so other devices don't pick up half-written files and unchanged files aren't uploaded again. A conversation whose last line is incomplete (still syncing) is skipped until the next pull.
- If two devices push the same conversation at once and the drive keeps a conflict copy (`<id> (1).jsonl`, `<id>-DESKTOP-XXX.jsonl`, ...), it is pulled in as a separate session, just like a git conflict.
- Unlike git, no history is kept. To move from GitHub, run `/session-sync:setup onedrive`; the current contents are copied over.

## Using your own git server

Any git remote that `git` itself can reach works: Gitea, GitLab, a bare repository on a server you can SSH into, or a NAS.

```
# On the server (for a plain SSH server)
git init --bare /srv/git/claude-sessions.git

# In Claude Code, on each device
/session-sync:setup me@myserver:/srv/git/claude-sessions.git
/session-sync:setup ssh://git@git.example.com:2222/me/claude-sessions.git
/session-sync:setup https://git.example.com/me/claude-sessions.git
```

- Setup checks the connection first and stops with the reason and what to check if it fails.
- To use a dedicated SSH key, or a CA certificate for a self-signed HTTPS server, run the script's `init` with `--ssh-key <private key>` or `--ca-cert <CA cert>`. These are stored only on that device. (`/session-sync:setup` passes them for you if you mention them.)
- To move to another server, run setup again with the new URL. If the new repository is empty, everything is copied there; other devices then switch with the same command and continue from it.
- If two PCs ended up on different stores (for example one on a self-hosted server and one on GitHub), the other PC's sessions never show up. The Pull tab warns when the store holds no record of any other PC, and `/session-sync:status` shows the store on its `共有先:` (store) line. Run `/session-sync:setup <URL of the store to keep> --join` on the PC that should move (v0.28.0): its old local copy is kept in `~/.ccshare/store-before-join-<time>/`, it takes in the other PC's sessions, and it sends its own sessions again. The old store itself is not touched.
- Projects are matched across devices by their git `origin` URL, ignoring the SSH/HTTPS difference and port numbers, so `git@host:me/app.git` and `https://host/me/app` count as the same project.

## Sessions made by programs are hidden (v0.28.0)

Some plugins start Claude in the background, for example to write a summary of a session. Those runs are saved as sessions too, and their title is the start of the request, such as "Below is a conversation log from a Claude Code coding session". session-sync treats a session as made by a program when its first request starts that way, or when it records that another session started it as a subprocess. Such sessions are not sent to the store unless you picked them one by one, and the settings pane hides them behind a "show" button. Nothing is deleted on the device.

## What is shared

| Shared | Not shared |
|---|---|
| Conversation history (from `~/.claude/projects/`, for linked projects only) | Credentials (`.credentials.json`) |
| Per-project auto memory (`~/.claude/projects/<project>/memory/`) | |
| `settings.json`, `CLAUDE.md`, `keybindings.json` | `~/.claude.json` account info etc. (everything except MCP servers) |
| `agents/`, `commands/`, `skills/`, `output-styles/`, `hooks/` | `settings.local.json` |
| Extra items you add with `items add`, such as `rules/` | Shell snapshots and other temporary files |
| Plan-mode plans (`~/.claude/plans/`, only those of shared conversations) | Projects and conversations you `exclude` |
| Pre-edit snapshots (`~/.claude/file-history/`, after `items add file-history`) | Snapshots that contain secrets |
| MCP servers (`~/.claude.json`, after `items add mcp`, secret values removed) | MCP env and header values |
| Files in `~/.claude` that `settings.json` runs (such as a status line script) | Plugin contents (each PC installs them with the official `claude plugin install`) |
| Installed plugins and marketplaces (after `items add plugins`) | Project- and local-scope plugins |

When `settings.json` runs a file inside `~/.claude` (such as `~/.claude/statusline-command.sh` made by `/statusline`), that file is shared with the settings too, executable bit included.

For settings that must differ per OS (such as a statusLine command), put them in `config/settings.windows.json`, `settings.mac.json` or `settings.linux.json` in your sync repository. They override the shared settings on that OS only.

## Excluding projects and conversations

- `/session-sync:exclude project` keeps the current project out of sync. `/session-sync:exclude session` does the same for the current conversation (the one last updated in this project); pass an ID (from `/session-sync:list`, a prefix is enough) for another one.
- Exclusions are stored in the sync repository and apply to every device. Excluded data is deleted from the sync repository; local conversations and memory on each device are kept.
- `/session-sync:exclude` alone lists exclusions. `/session-sync:include project` or `/session-sync:include session <ID>` brings them back.
- `/session-sync-settings` opens a settings pane inside Claude Code (the Desktop app's Code tab, the terminal, VS Code). It has three tabs: shared items, folders and sessions to share, and pull. The pane groups sessions (conversations) by working folder, i.e. the folder you opened Claude Code in (a Claude Code project). Folders are listed as collapsible rows: open one with ▸ to see its sessions with their title, last update and where they exist (this device / sync repository). Tick or untick a section or a session (in the terminal, press Ctrl+X then Tab to move into the pane, then Tab and Enter), and press Save to apply them together. A filter narrows the sessions of open sections by title.
  - The folders tab (2) also lists every working folder on this device that you have used Claude Code in, including ones you have never shared (marked "not shared"). Nothing is shared until you pick it. Tick a project to share all of its conversations, or tick individual conversations to share only those (the project shows `[-]`, "selected conversations only"; later conversations in it stay unshared until you tick them). Newly picked projects and conversations are sent from this device as soon as you press Save. The project's auto memory and file manifest are shared with the selected conversations.
  - In the folders tab, switch "group by" to sections to list this device's sessions by the sections of the Claude Desktop app's sidebar. Tick a section to share all of its sessions. Edit sections in the app; session-sync only reads the app's files and never writes them. The app doesn't document this data, so if an app update makes it unreadable, use the folder grouping instead.
  - The **Pull** tab (3) lists the working folders in the sync repository the same way; opening one shows where each device keeps it and its sessions. Sessions that were in a Desktop app section on the device that shared them show that section's name (each push writes them to `projects/<key>/sections/<device>.json` in the sync repository, one file per device). Pick conversations to bring onto this device: conversations already here are updated on every pull, and the others are pulled only when you tick them (or when you turn on "pull new conversations automatically" for that project). For a project that isn't on this device yet, choose the folder to pull it into; it doesn't have to have the same name as on the other devices. The suggested folder is the same place relative to your home folder as on the device that shared it, and it is created if missing (project files themselves still come from git). Projects linked before v0.10.0, or by opening the folder, keep pulling every conversation.
  - While saving, the pane shows a progress indicator.
  - You don't have to type the command: a band above the prompt shows whether the current conversation is shared (`● このセッションは共有済み` in the sync repository, `● このセッションは共有予定` sent at the next push, `○ このセッションは共有なし`) with a **共有する** / **共有しない** (share / don't share) button and a **共有の設定を開く** button that opens the pane (in the terminal, Ctrl+X then Tab, then Enter). The share button switches the current conversation on the spot, without opening the pane: sharing sends it right away, and stopping asks once before it is removed from the sync repository (the local copy is kept). In the Desktop app you can also right-click in the conversation and pick **session-sync の設定を開く**. Collapse the band with its `[-]`. The Desktop app's session list in the left sidebar can't be marked: mods can only draw inside Claude Code's own interface, and the sidebar is drawn by the app. The pane is a Claude Code mod, so it needs Claude Code 2.1.287 or later (2.1.286 in the Desktop app's Code tab; check with `/status`).
- `/session-sync:choose` shows choices inside Claude Code. Pick "shared items", "projects" or "conversations", then pick actions such as "share mcp" or "stop syncing: <conversation title>", and they are applied together. Conversations are listed newest first with title, last update and where they exist (this device / sync repository); type part of a title to find older ones. No commands or conversation IDs to remember.

## Plans, snapshots and MCP settings

- **Plans** (on by default): plan-mode plans (`~/.claude/plans/<name>.md`, or your `plansDirectory`) are pushed together with the conversation that used them. Plans of excluded conversations are not.
- **Snapshots** (`/session-sync:items add file-history`): the copies Claude keeps of files before editing them (`~/.claude/file-history/<session>/`), so checkpoints (`/rewind`) work in a conversation resumed on another device. Snapshots that contain secrets are not pushed, since a masked copy would write a broken file back on restore.
- **MCP servers** (`/session-sync:items add mcp`): user-scope servers and each project's local-scope servers from `~/.claude.json`. Project-scope `.mcp.json` lives in your repository and is shared by Git.
  - All `env` and `headers` values, and fields whose names look secret (token, secret, password, api_key ...), are pushed as `[REDACTED:<name>]`. `${API_KEY}`-style references are kept.
  - On pull, a redacted value is filled from the same server on this device. If it is missing there, the server is not added and the missing values are listed; add it once with `claude mcp add` and it syncs from then on. Referencing per-device environment variables with `${VAR}` works best.
  - Servers sync one by one: a server removed on one device is removed on the other, and when both devices changed a server, the local one is kept. `~/.claude.json` is backed up to `~/.ccshare/backup-claude-json/` before it is changed. Changes take effect the next time Claude Code starts.

## Restoring settings

Before a pull overwrites settings in `~/.claude` (settings.json, CLAUDE.md, skills, added items), the previous state is saved in `~/.ccshare/backup/<time>/` (the latest 10). Before MCP settings are changed, `~/.claude.json` is saved in `~/.ccshare/backup-claude-json/`.

```
/session-sync:restore              # list the backups
/session-sync:restore latest       # go back to before the last pull
/session-sync:restore <ID>         # go back to a chosen backup
/session-sync:restore <ID> --share # also send it, so other devices get it on their next pull
```

The settings pane (`/session-sync-settings`) has the same in its "Devices and restore" tab.

- The state before restoring is saved too, so a restore can be undone.
- Items a pull added (for example `rules` after it was shared) are removed by the restore.
- Without `--share` the restored settings stay on this device only. Pulls leave them alone until another device changes the shared settings; then pulls apply again (after another backup).
- For MCP, only the MCP server settings in `~/.claude.json` are restored (sign-in data and the rest stay). Restored MCP settings are sent to other devices on the next push.
- Restart Claude Code to be sure restored settings take effect.

## Managing devices

```
/session-sync:devices                   # devices using the sync repository, and when each last sent
/session-sync:devices remove <name>     # unregister a device you no longer use
/session-sync:devices rename <new name> # rename this device
```

The "Devices and restore" tab of the settings pane shows the same. Devices that have not sent anything for 30 days are marked.

- Each device writes `devices/<name>.json` (name, OS, plugin version, time) whenever it sends something (not on pull only). Devices on versions before v0.25.0 still appear, found from project and pushed-session records.
- Unregistering removes only that device's records (desktop app list, project paths, share requests, pushed-session records). **Shared sessions stay.** If that device syncs again, it registers itself again.
- This device itself cannot be unregistered.


## Handing over work in progress

- On another device, pull tells you that work in progress is waiting. `/session-sync:worktree take` (or "引き継ぐ" in the settings pane's 取り込み tab) switches to the same branch and commit, then applies the changes; unpushed commits come along. "取り込んで開く" also takes over the files of the device that sent that conversation when nothing is changed locally.
- If the receiving device has uncommitted changes of its own, take stops without touching anything. `take --force` stashes them first (`git stash pop` brings them back). If it sits on another commit, the changes are applied on top (conflicts get `<<<<<<<` markers).
- For folders without git, the files themselves are handed over. Local files with different content are backed up to `~/.ccshare/backup-worktree/<time>/` before being overwritten; files that exist only locally are never deleted.
- Ignored files (`.env`, `node_modules/`, `.ccshareignore`) and files containing secrets are not sent (unless `secrets warn`). Limits: 10 MB per file, 50 MB in total, 2000 files.
- Folders without git get a key from their place under your home folder, such as `folder/Documents/notes`. The home folder itself is never used as a project.
## Plugins

Turn it on with `/session-sync:items add plugins` (or "plugins" in the settings pane's first tab) to keep the same plugins on every PC. It is off by default, since it installs code on your other PCs.

- What is pushed is the names of the plugins you installed at user scope and the marketplaces they came from (GitHub, a git URL, or a folder). Plugin contents are not pushed: the pulling PC runs the official `claude plugin marketplace add` and `claude plugin install`. Enabled or disabled state already travels in `settings.json` as `enabledPlugins`.
- A marketplace added under a different name on another PC is matched by its source. A folder marketplace uses the folder at the same place under the home folder (if it is missing, the plugin is skipped with a note).
- A plugin uninstalled on one PC is uninstalled on the others.
- At Claude Code start, auto sync installs them in the background and reports the result the next time you start. Run `/reload-plugins` or reopen to use them.
- On a PC without the `claude` command, nothing is installed and the commands to run are printed.
- session-sync itself, project-scope plugins (they live in the project's `.claude/settings.json`, shared by Git) and local-scope plugins are left out.
- `/session-sync:plugins` lists the shared plugins and what the next pull will install or uninstall.

## Secrets

Before anything is pushed, conversations, memory and `settings.json` are scanned for API keys (Anthropic, OpenAI, Google, AWS, Stripe), GitHub/GitLab/Slack tokens, JWTs, private keys and `password=`-style assignments.

- `mask` (default): replace them with `[REDACTED:<kind>]` in the shared copy. Your local files are not modified, and a masked value in `settings.json` never overwrites the real value on a device that has it.
- `warn`: push as is and report what was found.
- `block`: do not push conversations that contain secrets.

The setting is stored in the sync repository and applies to every device. Detection is pattern-based and cannot catch everything.

> **Warning**: conversations can contain code and secrets. Always keep the sync repository private.

## Encrypting the sync repository

`/session-sync:encrypt on` (or the Encryption tab of the settings pane) encrypts everything the plugin keeps in the sync repository or cloud drive. Only ciphertext is stored there, so someone who can read the repository or drive cannot read your data.

- **Cipher**: AES-256-GCM via the Python [cryptography](https://cryptography.io/) library (no home-made crypto). If it is missing, `/session-sync:encrypt install` (or the button in the pane) installs it with pip into `~/.ccshare/pylib`, without touching the system Python (works with `py -3` on Windows, macOS and Linux). Data is compressed before encryption.
- **Key**: 32 random bytes, kept as a `ccsk1-...` string in `~/.ccshare/encryption-key.txt` on each device only (readable by you only on macOS/Linux). **The key is never stored in the sync repository.** Only a key fingerprint (16 characters derived from the key; the key cannot be recovered from it) is stored, so a device with the wrong key is detected.
- **If you lose the key, nobody (including you) can read the data in the sync repository.** Show the key and save it in a password manager. Conversations on each device are untouched, so you can re-encrypt with a new key and keep sharing.

| Encrypted | Not encrypted |
|---|---|
| Conversation contents and titles, subagent transcripts | The fact that the store is encrypted, the key fingerprint, the history epoch (`ccshare.json`) |
| Project keys (repository URLs), per-device paths, device names, section names | Number of files and their approximate sizes |
| Memory, plans, snapshots, MCP settings | Modification times (git commit times, drive timestamps) |
| Shared settings (`config/`) and sharing options (exclusions, selections, secret handling) | Git commit author (each device's git config; commit messages become `ccshare: sync` without device names) |
| File names and layout (files are stored as `encrypted/ab/<HMAC>.bin`) | |

**Other devices**: update the plugin to v0.17.0 or later, show the key on the device that turned encryption on (settings pane → Encryption → Show key) and enter it in the Encryption tab on the other device. In a terminal, run `encrypt key` yourself to show it and `encrypt import` on the other device to paste it (input is hidden). Do not paste the key into a chat with Claude or into email: it would stay in the conversation history. Key strings found in conversations are masked like other secrets.

**Plaintext in history**: data pushed before encryption stays in the git history. `/session-sync:encrypt on --squash` (or "Remove history from before encryption" in the pane) rewrites the history to a single commit containing only ciphertext and force-pushes it. **This cannot be undone**; other devices follow automatically on their next sync. GitHub and similar hosts may keep unreferenced commits for a while, so recreate the repository to remove them completely. Cloud drives may keep pre-encryption files in their trash or version history.

**Mixed devices are safe**:
- An encrypted store contains plain files named `config` and `projects`. session-sync v0.16.0 and earlier cannot create folders there, so they stop with an error instead of writing plaintext (update the plugin on that device).
- Without encryption nothing changes.
- A device without the key neither pulls nor pushes and tells you to import the key.
- Ciphertext cannot be merged by git, so when two devices push at the same time ccshare decrypts and merges the files itself. If a file cannot be merged, the other device's version stays in the store and yours is pulled back as a separate conversation (or a `.from-other-device.` file for memory), so neither is lost. Cloud-drive conflict copies are pulled as separate conversations too, and partially synced files are retried on the next sync.
- `/session-sync:encrypt off` turns it back into plaintext (other devices push plaintext from their next sync).

**Size**: git cannot delta-compress ciphertext, so while encrypted, large conversations are split into 4 MB parts and only the changed part is re-sent. Each push still adds the changed parts to the history, so run `/session-sync:prune --squash` from time to time.

## Keeping the sync repository small

Every push commits the latest version of each changed conversation, so the repository grows over time.

- The shared copy keeps only the first 500 characters of what hooks print to stdout (turn off with `/session-sync:slim hooks off`). A hook that echoes its tool input can make up nearly half of a conversation. Your local files are not modified.
- `/session-sync:slim images on` also replaces pasted images with an "image omitted" note. Claude can no longer see those images in a resumed conversation.
- `/session-sync:prune --older-than 90` removes conversations not touched for 90 days from the sync repository. They stay on each device, and continuing one shares it again.
- Conversations over 40MB are split by line into `<id>.jsonl.001`, `.002`, ... in the sync repository, because GitHub rejects files over 100MB. They are joined back into one conversation when pulled.
- `/session-sync:prune --squash` rewrites the repository's history into a single commit (force push) to reclaim space. Other devices follow automatically on their next sync. This fails if the branch is protected against force pushes.
- `/session-sync:status` shows how much space the repository uses.

## How it works

Claude Code stores each conversation in `~/.claude/projects/<encoded working directory>/<session id>.jsonl`, and `--resume` looks in the folder that matches the current directory. Copying the files to a device where the project lives at a different path therefore does not work.

When pushing, session-sync replaces absolute paths inside conversations (the project root and your home directory) with `{{CCSHARE_PROJECT}}` and `{{CCSHARE_HOME}}`. When pulling, it puts that device's paths back and writes the conversation into the right folder. Projects are matched across devices by their git `origin` URL; folders without git are matched by their place under your home folder (for git without a remote, or a folder in a different place, give them a shared name with `link --key`).

Claude Code cuts that folder name at 200 characters and adds a short hash when the working directory's path is long; session-sync uses the same name. On Windows, session-sync reads and writes paths longer than 260 characters even when Windows' long path setting is off, and runs git with `core.longpaths`. Other tools you use on those folders may still need [long paths turned on](https://learn.microsoft.com/windows/win32/fileio/maximum-file-path-limitation).

Sync state is tracked per session as a hash of the last synced version. If only one side changed, it is overwritten; if both changed, the other side's version is pulled in as a separate session.

## Tests

```
python3 tests/test_paths.py   # path conversion for Windows / macOS / Linux, and folder names for long paths
python3 tests/test_changelog.py  # the changelog has the plugin's version
bash tests/e2e.sh             # push / pull / conflicts / auto sync between two simulated devices
bash tests/self_hosted.sh     # a self-hosted HTTPS git server with a self-signed certificate, and moving servers
bash tests/features.sh        # secret masking, memory sharing, prune and squash
bash tests/folder.sh          # cloud drive (synced folder): sharing, conflict copies, moving from git
bash tests/setup.sh           # setup with no argument (creates the repository with gh)
bash tests/large.sh           # splitting large conversations, and recovering from a rejected push
bash tests/linked.sh          # exclusions, and sharing plans, snapshots and MCP settings
bash tests/plugins.sh         # sharing plugins, and files that settings.json runs
bash tests/choose.sh          # the listing (choices) and apply commands behind the settings pane and /session-sync:choose
bash tests/concurrent.sh      # concurrent-use warning, full-text search, comparing and tidying split sessions
bash tests/update.sh          # checking for and installing a new plugin version (claude plugin update)
bash tests/rename.sh          # switching over from the old name session-share
bash tests/devices.sh          # restoring settings, device list, unregister, rename
bash tests/longpath.sh        # working directories whose folder name passes 200 characters
bash tests/encrypt.sh          # encryption, key transfer, concurrent pushes, mixing with old versions (needs pip install cryptography)
(cd plugins/session-sync && claude plugin test)   # the settings pane (a mod): toggling and saving
(cd plugins/session-share && claude plugin test)  # the transitional pane
```

## License

MIT
