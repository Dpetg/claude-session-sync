# Changelog

All notable changes to session-sync (formerly session-share), newest first. Japanese: [CHANGELOG.ja.md](CHANGELOG.ja.md).
When you bump the version in `plugins/session-sync/.claude-plugin/plugin.json`, add a heading for it to both this file and CHANGELOG.ja.md (a test checks this). Once it reaches main, a tag and a GitHub release for that version are created automatically.

## [0.28.0] - 2026-12-30

### Fixed
- When two PCs used different stores (say one on a self-hosted server and one on GitHub), the other PC's sessions never appeared in the Pull tab, and moving to the other store stopped with "the new store holds different content". `/session-sync:setup <URL> --join` now joins the store another PC already uses. The old local copy is kept in `~/.ccshare/store-before-join-<time>/`, the other PC's sessions are pulled, and this device's sessions are sent again. The old store itself is not changed.
- Background Claude runs that other plugins start to write session summaries (titled "Below is a conversation log from a Claude Code coding session…") filled the session lists. A session whose first request starts that way, or that records being started by another session as a subprocess, now counts as made by a program: it is not sent unless picked one by one, and the settings pane hides it behind a "show" button. Nothing is deleted on the device.

### Added
- The Pull tab warns, with the store URL, when the store holds no record of any other PC. `/session-sync:status` has a new `共有先:` (store) line with the git URL or folder.

## [0.27.0] - 2026-12-30

### Fixed
- Sessions from a deeply nested working directory were invisible to Claude Code after a pull. Claude Code cuts folder names under `~/.claude/projects` at 200 characters and appends a hash; session-sync wrote the full name, so `--resume` and the Desktop app could not find them. session-sync now uses the same folder name as Claude Code (checked against claude 2.1.358).
- Sessions and memory that earlier versions wrote under the untruncated name are moved to the right folder on the next pull.
- On Windows, paths longer than 260 characters (sessions of deep working directories, their side files, and the file-match check) can now be read and written, even when Windows' long path setting is off. The sync repository's git also handles long paths (`core.longpaths`).

### Added
- This changelog, and automatic tags and GitHub releases when the version is bumped.

## [0.26.0] - 2026-12-29

- Warns when a session is still open on another device: on open, at startup and when asking another PC to share (`active`).
- Search session text on this device and in the store (`search`, and the Search tab in the settings pane).
- Compare sessions that diverged and pick the one to keep (`compare`, and the Diverged sessions tab).

## [0.25.0] - 2026-12-29

- `/session-sync:restore` puts settings and MCP settings back to how they were before a pull.
- `/session-sync:devices` lists the devices using the store and when each last pushed, unregisters devices you no longer use, and renames this device.

## [0.24.0] - 2026-12-29

- Hand over work in progress (uncommitted changes, new files and unpushed commits) to another PC (`worktree send` / `take`; `items add worktree` sends on every push). The Pull tab has a "take over" button, and "pull and open" also takes the files when there are no local changes.
- Folders without git are shared by their place under the home folder, with no name needed, and link to the same place on other devices automatically.

## [0.23.0] - 2026-12-29

- `items add plugins` (off by default): user-scope plugins and their marketplaces are installed on other PCs with the official `claude plugin` commands, and removed there when removed here.
- Files under `~/.claude` that settings.json uses (such as a status line script) are shared with the settings.
- `/session-sync:plugins` lists them, and pushes or installs now.

## [0.22.0] - 2026-12-28

- The Pull tab shows each other PC's Desktop app list with the same titles and order. Press "pull and open" for sessions already shared, or "ask to share" for ones that aren't; the other PC sends just that session on its next sync.
- `desktop_list` in the store's `ccshare.json` (`all` / `shared` / `off`) controls what is listed. Encrypted stores encrypt the list too.

## [0.21.1] - 2026-12-28

- Fixed "JSON Parse error" when the settings pane loads sessions. Git operations on the store now run one at a time, and warnings go to stderr.

## [0.21.0] - 2026-12-28

- Auto sync also pushes in the background after each reply (batched; `auto --turns off` goes back to pushing on exit only).
- The Pull tab lists sessions recently used on other PCs, with "pull and open".

## [0.20.0] - 2026-12-28

- Pulled sessions no longer stay tied to the original PC's Remote Control, which made the Desktop app show "Can't reach your computer". Links sent by earlier versions are removed on the next pull and open.

## [0.19.0] - 2026-12-23

- Share or stop sharing the current session from the band above the prompt.

## [0.18.0] - 2026-12-22

- Renamed from session-share to session-sync (`/session-sync:…`, `/session-sync-settings`). Updating the old plugin switches over automatically. Data and store format are unchanged.

## [0.17.0] - 2026-12-22

- Encrypt the sync repository (`encrypt on` / `off` / `key` / `import`, AES-256-GCM). Keys stay on each device. New Encryption tab in the settings pane.

## [0.16.0] - 2026-12-22

- The settings pane and the band above the prompt announce new versions, and can update the plugin (`/session-sync:update`).

## [0.15.0] - 2026-12-22

- Open a pulled session in the Claude Desktop app (`open`, or the button in the settings pane).

## [0.14.0] - 2026-12-22

- The Pull tab shows the Desktop app section names from the device that shared each session.

## [0.13.0] - 2026-12-22

- The settings pane can also group sessions by the Desktop app's sections.

## [0.12.0] - 2026-12-22

- The settings pane folds working directories open to list their sessions, each selectable.

## [0.11.0] - 2026-12-22

- Open the settings pane without typing a command (a button above the prompt, and the right-click menu).

## [0.10.0] - 2026-12-22

- Pick sessions to pull from the store's list, choosing a destination folder; already pulled sessions update automatically.

## [0.9.0] - 2026-12-22

- A saving indicator in the settings pane, and a mark showing whether the current session is shared.

## [0.8.0] - 2026-12-22

- The settings pane lists this device's unshared projects and sessions so you can share them.

## [0.7.1] - 2026-12-22

- Fixed the settings pane on Windows when `python3` is the Microsoft Store stub.

## [0.7.0] - 2026-12-22

- Settings pane (`/session-share-settings`) to toggle shared items, projects and sessions.

## [0.6.0] - 2026-12-22

- Exclude projects and sessions from sync (`exclude` / `include`).
- Share plans, file-history snapshots and MCP server settings.
- `/session-share:choose` to pick what to share from choices.

## [0.5.0] - 2026-10-14

- Use a cloud drive as the store (OneDrive, Dropbox, Google Drive, iCloud, Box; `setup onedrive` etc.).

## [0.4.0] - 2026-10-13

- Shared copies keep only 500 characters of hook output (`slim`), and can drop images (`slim images on`).
- `setup` with no argument creates or finds a private repository with gh, pushes or pulls, and turns on auto sync.

## [0.3.2] - 2026-10-13

- Sessions over 40MB are stored in parts so GitHub's 100MB limit doesn't reject the push, and a rejected push is recovered.

## [0.3.1] - 2026-10-13

- Show git's error when pushing the store fails, and abort a stuck rebase.

## [0.3.0] - 2026-10-13

- Mask secrets before pushing (mask, warn or block).
- Share per-project auto memory.
- `prune` removes old sessions from the store (`--squash` rewrites history).

## [0.2.0] - 2026-10-13

- Self-hosted git servers as the store (SSH / HTTPS, `--ssh-key`, `--ca-cert`), and moving between servers.

## [0.1.0] - 2026-10-13

- First version: share conversation history and settings across Windows, macOS and Linux through a private git repository or a folder, and continue with `claude --resume`.
