# Changelog

## 3.28.2 - 2027-01-02

### Bug Fixes

- **Fixed false `uiPanel 'quota-modal'` plugin conflict error** — `PluginRegistry.register()` now respects an explicit matching `pluginId` on async panel updates (so `openfox-quota` refreshing its own `quota-modal` while `openfox-google-antigravity` registers no longer marks Antigravity as `Error`).
- **Completed `CHANGELOG-FR.md` entries and hardened `Notify Teams` CI step** — added missing French changelog sections (`3.27.4`–`3.28.2`) and set `continue-on-error: true` on `Notify Teams` so notification issues never fail a published release.

## 3.28.1 - 2027-01-02

### Bug Fixes

- **Show removed microphones in a Disabled section** — removing a microphone from **Input device priority** in **Settings → Speech to Text** now moves it into a muted **Disabled / Available microphones** section right below with a **Re-enable** button.
- **Reject unsupported non-ASCII global shortcut keys (e.g. `§`)** — `keyboardEventToAccelerator()` now falls back to physical `event.code` on AZERTY/ISO layouts (`Key*`, `Digit*`, `F1`–`F24`) and rejects unsupported non-ASCII keys cleanly before calling Electron's `globalShortcut.register()`.

## 3.28.0 - 2027-01-02

### Features

- **Added Speech to Text tab in Global Settings** — view the active `tinyasr` model, force a recognition language independently from OpenFox's UI language (default: auto-detect), choose lazy (`On microphone click`) or eager (`On OpenFox startup`) model loading, and manage an **Input device priority** list (with disconnected microphones displayed in gray as **Unplugged**).
- **System-wide dictation bridge for OpenFox Desktop** — configure one or more global shortcut macros (when running inside `openfox-desktop v0.3.0+`) to toggle dictation from any app via a floating overlay, copy the transcript to the clipboard, and paste it into the previously focused input.

### Bug Fixes

- **Preserved plugin state files on GitHub/path reinstalls** — `install.ts` now backs up and restores `credentials.json`, `credentials.key`, `settings.json`, `*.db`/`*.sqlite*`, and `data/` across plugin updates/reinstalls so accounts (such as Google Antigravity) are never wiped.

## 3.27.11 - 2027-01-02

### Bug Fixes

- **Auto-reload with fresh assets on version change after reconnect** — `App.tsx` now tracks `bootVersionRef` and automatically calls `reloadWithFreshAssets()` (clearing service worker & caches, setting `update_pending`) when the server restarts on a newer version, so the updated UI and **What's New** modal appear immediately even if Settings closed early.
- **Always show model list & config in `Edit Provider` for Google Antigravity** — `ProviderModal.tsx` no longer hides **Add model manually** and **Selected Models** behind `providerAuthState === 'connected'` when editing an existing provider or using `google-antigravity-transport`.
- **Fixed `SessionPane.test.tsx` CI failures** — updated assertions to match the Split View header without a project dropdown menu.

## 3.27.10 - 2027-01-02

### Bug Fixes

- **Instant `Edit Provider` auth UI (no longer blocked by background plugin RPCs)** — `provider.modal.auth` in `PluginZone.tsx` now bypasses the `scheduleBackgroundPluginRpc` concurrency-2 queue (which stalled `antigravity.getAuthUi` for 10–30s behind sidebar/multi-repo polls) and refreshes immediately whenever the plugin pushes a `plugin.ui_state` revision over WebSocket.
- **Fixed `Header.test.tsx` CI failures** — mocked `/api/auth` in logout button tests and added coverage verifying Logout stays hidden when no password is configured.

## 3.27.9 - 2027-01-02

### Bug Fixes

- **Formatted `Header.tsx` with Prettier** — fixes the `Format` CI check failure blocking the `v3.27.8` release.

## 3.27.8 - 2027-01-02

### Bug Fixes

- **Full-width plugin card layout** — moved plugin descriptions, warnings, errors, and capability tags into a dedicated full-width `body` row below the header/action buttons in `PluginsTab.tsx`.

## 3.27.7 - 2027-01-02

### Bug Fixes

- **Fixed `DangerLevelSelector` TypeScript error** — removed the unsupported `className` prop from `DropdownMenuItem` so `typecheck:web` passes.

## 3.27.6 - 2027-01-02

### Enhancements

- **Moved Settings gear button to the far right of the header** — positioned right before **Logout** (or at the very right edge when no password is configured).

## 3.27.5 - 2027-01-02

### Enhancements

- **Moved built-in browser toggle to the conversation header** — relocated from the global header into `SessionPane.tsx` beside the refresh button.
- **Right-aligned Logout and hid it when no password is set** — `Header.tsx` now checks `/api/auth` and only displays **Logout** when password authentication is enabled.
- **Replaced native Danger Level `<select>` with OpenFox `DropdownMenu`** — styled **Dangerous** mode in red and added a pencil button for **Whitelist** / **Whitelist Only** to open **Customizations → Default Danger Level**.

## 3.27.4 - 2027-01-02

### Bug Fixes

- **Defaulted `browser.openLinksIn` to `external`** — external links and OAuth sign-in URLs now open in the OS default browser by default instead of the built-in browser.

## 3.27.3 - 2027-01-02

### Bug Fixes

- **Enforced `OPENFOX_NO_BROWSER=1` on update restarts** — `supervisor.ts` and `respawnSelf()` now set `OPENFOX_NO_BROWSER=1` in addition to `--no-browser`, and `serve.ts` honors it so updating OpenFox from the web UI never opens an extra browser tab.

## 3.27.2 - 2027-01-02

### Enhancements

- **Added Default Agent selector to the top of Customizations → Agents** — extracted `ProjectDefaultAgentField` (shared with Project Settings) so the project default agent can be viewed and changed directly at the top of the **Agents** section in **Customizations**.
- **Removed redundant project dropdown menu from Split View pane headers** — clicking the project name in Split View no longer opens the dropdown (`Manage tasks`, `Open project folder`, `Edit project settings`), keeping it in normal view only.

## 3.27.1 - 2027-01-02

### Features

- **Added Browser tab in Global Settings (Antigravity-style)** — configure **Open links in** (`External Browser` / `Built-in Browser`), **Download location** (native folder picker in `openfox-desktop`), **Browsing data** (`Manage` per-site cookies & `Clear`), and **Browser Actuation Permissions** (**Execute URLs** and **Download files** Allow/Deny rules enforced by `desktop_browser` and Electron downloads).

## 3.27.0 - 2027-01-02

### Features

- **Built-in Antigravity-style browser for OpenFox Desktop** — when running inside `openfox-desktop` (`v0.2.0+`), OpenFox connects to the native embedded `WebContentsView` browser bridge over loopback (`/api/desktop-browser`) and docks a resizable browser panel on the right side of sessions (`DesktopBrowserPanel`) with a header toggle button, live URL/navigation bar, overlay-safe modal hiding, and a compact **Resume** strip when stopped.
- **New `desktop_browser` tool and `browser-desktop` skill** — agents now use fast CDP automation (`open`, `snapshot`, `click`, `fill`, `type`, `press`, `scroll`, `evaluate`, `screenshot`, `back`, `forward`, `reload`, `close`, `status`, `resume`) with an optional `intent` label displayed live beside the AI mouse cursor on the page. When `openfox-desktop` is connected, the `browser-desktop` skill automatically replaces the default `browser` (`@playwright/cli`) skill; outside OpenFox Desktop, behavior is unchanged.

## 3.26.16 - 2027-01-02

### Bug Fixes

- **Detected already-installed OpenFox Desktop in Settings → Updates** — in a regular browser, OpenFox now checks `GET /api/auto-update/desktop-status` and switches the card from **Install openfox-desktop** to **OpenFox Desktop is installed** (with an **Open OpenFox Desktop** button via `POST /api/auto-update/launch-desktop`) when the app is already present.

## 3.26.15 - 2027-01-02

### Enhancements

- **Integrated macOS window controls inside the OpenFox header when running in OpenFox Desktop** — on macOS `openfox-desktop` (`hiddenInset` titlebar), the header now reserves left space (`pl-[76px]`) for the traffic-light buttons and supports window dragging on empty areas while keeping every button and link interactive.

## 3.26.14 - 2027-01-02

### Enhancements

- **Dedicated Backups and MCP Servers tabs in Settings** — moved **Backups & Rollback** out of **Updates** into its own **Backups** tab, and moved **MCP Servers** out of **Tools** into its own **MCP Servers** tab.

### Bug Fixes

- **Restored the Open In menu (Finder, VS Code, Xcode, Android Studio, IntelliJ IDEA, Terminal) in Split View pane headers** — `SessionPane` now renders a compact `ProjectOpenMenu` alongside the right-side session action buttons.

## 3.26.13 - 2027-01-02

### Bug Fixes

- **Avoided GitHub REST API rate limits when installing OpenFox Desktop** — `POST /api/auto-update/install-desktop` now reads the platform's `electron-builder` manifest (`latest-mac.yml`, `latest.yml`, `latest-linux.yml`) straight from GitHub Releases CDN first, falling back to the GitHub API only if the manifest is unavailable.

## 3.26.12 - 2027-01-02

### Enhancements

- **Direct OpenFox Desktop installation from Settings → Updates** — clicking **Install openfox-desktop** now calls `POST /api/auto-update/install-desktop` to download, install, and launch the latest matching release for macOS (`.dmg`/`.zip` into `/Applications` or `~/Applications`), Windows (`.exe`), or Linux (`.AppImage` / `.deb`) instead of opening a browser link.

### Bug Fixes

- **Stopped reopening a new browser tab after an in-UI update restart** — the CLI supervisor now appends `--no-browser` when relaunching after `RESTART_EXIT_CODE` (`75`), without stacking duplicate flags across subsequent restarts.

## 3.26.11 - 2027-01-02

### Enhancements

- **Added OpenFox Desktop promo card and dedicated desktop updater in Settings → Updates** — in a regular browser, **Settings → Updates** now displays an info card with an **Install openfox-desktop** button linking to the native Electron desktop app releases. When running inside `openfox-desktop`, that card is replaced by a dedicated **OpenFox Desktop** update section (desktop version, attached vs. managed server badge, check/download/install controls via `window.openfoxDesktop`).

## 3.26.10 - 2027-01-02

### Enhancements

- **Vertical left sidebar for Settings tabs** — Global Settings now uses a scrollable vertical tab list on the left (matching the **Customizations** modal) so every core and plugin settings tab stays visible instead of clipping off the right edge. `SettingsTabs` now supports `orientation="vertical"` (keeping `horizontal` as default).

## 3.26.9 - 2027-01-02

### Enhancements

- **Moved Updates, Changelog and Backups into a dedicated Settings → Updates tab** — update checks, channel/registry selection, check interval, changelog viewer (`Show on update`), backups and the update notification dot now live in their own **Updates** tab separate from **Advanced**. Update notifications now open Settings → Updates directly.

## 3.26.8 - 2027-01-02

### Enhancements

- **Added an Antigravity-style animated dot loader on running conversations** — conversations in both **Open panes** and **Others** in the Split View sidebar now show a rotating 2×2 dot-grid indicator on the right while the AI is working (respecting `prefers-reduced-motion` and fading cleanly on hover when pane actions appear).

## 3.26.7 - 2027-01-02

### Bug Fixes

- **Plugin cards now refresh cleanly after updating** — updating, reinstalling or removing a plugin in Settings → Plugins now clears its stale `updateAvailable` entry (removing the `Update` button, `vX available` badge and header count immediately without pressing F5) and invalidates plugin diagnostics. Both the badge and `Update` button also double-check that `latestVersion !== plugin.version`.

## 3.26.6 - 2027-01-02

### Enhancements

- **Added an Update Registry option (`npm` / `github`)** — Settings → Advanced now lets you choose between the default **npm registry** and **GitHub** tags for checking and installing OpenFox updates (`update.registry` setting and `openfox update --registry npm|github`). When set to `github`, OpenFox checks the latest pushed semver tag immediately via the GitHub API (with `git ls-remote` fallback) and installs from that tag (cloning, building and packing locally when installed globally via npm), so dev updates no longer wait for npm validation/propagation.

## 3.26.5 - 2027-01-02

### Bug Fixes

- **Made Add Provider presets instant and Split View fast with 10–15+ open panes** — cached `/api/provider-presets` via `providerPresetsResource` (`maxAgeMs: 60s`, invalidated when plugins refresh) and cached `pluginListResource` (`maxAgeMs: 60s`) so opening Add Provider shows all plugin provider presets immediately instead of flashing only built-in engines while refetching. `enterSplitView` now populates `openSessionIds` and loads the focused pane first, keeps unfocused panes lazy in `single` mode until clicked (falling back to session summary metadata for title/workspace icons in Open panes), caps background loading at 2 concurrent panes in `columns`/`grid` mode, stops background panes from firing `session.load` or overwriting global background processes, and promotes lazy survivors cleanly on `closePane`. `session.load` now reuses `getEventsSinceSnapshotTail` (with `TAIL_CACHE_MAX_BYTES` raised to 96 MB) instead of re-reading full snapshots via `getEventsSinceSnapshot`.

## 3.26.4 - 2027-01-02

### Bug Fixes

- **Prevented background plugin RPC bursts from freezing the UI and session creation** — added a bounded concurrency scheduler (`MAX_CONCURRENT_BACKGROUND_RPCS = 2`) for passive plugin RPCs (`PluginZone`, `PluginBadges`, `useInitPanelContent`, `useLivePanelContent`), keeping 4 of Chromium’s 6 HTTP/1.1 connections free for interactive actions like `POST /api/sessions` and `GET /api/sessions/:id`. `prewarmZoneContent` no longer recursively prewarms nested `pluginZone` trees for collapsed sidebars (avoiding 50+ simultaneous POSTs on multi-repo workspaces), `useContentSource` coalesces in-flight prewarms with mounted zones, skips overlapping `refreshMs` ticks and hidden tabs, and aborts queued/active fetches on unmount or context switch. Also stops re-calling `initPanel` after a plugin responds that it does not implement `initPanel`.

## 3.26.3 - 2027-01-02

### Bug Fixes

- **Fixed multi-second hangs when opening projects, creating sessions or clicking actions** — `GET /api/mcp/servers?workdir=…` no longer blocks waiting for slow/dead project MCP servers to connect (previously up to 44 s on projects like `Stuart`); it returns current state immediately and syncs in the background, pushing updates via `mcp.servers.changed`. Added a bounded `tailSnapshotCache` so `getEventsSinceSnapshotTail()` stops re-reading and re-parsing 24–32 MB snapshots on every click, switched session action routes (`provider`, `pin-effort`, `mode`, `danger-level`, `night-mode`, `mcp/overrides`) and `setDangerLevel`/`setNightMode`/`renameSession`/`setRunning` to lightweight metadata lookups, and replaced loading 1,000 rows in `createSession()` with `COUNT(*)`.

## 3.26.2 - 2027-01-01

### Bug Fixes

- **Resuming a conversation stopped inside a sub-agent now truly resumes that sub-agent** — `findInterruptedSubAgentsFromEvents` and `buildSubAgentContextMessages` now inspect consolidated `turn.snapshot` messages (including externalized `snapshot_messages`), so prior tool calls, results and reasoning are preserved across snapshots and restarts. Resuming a workflow parked on a `sub_agent` step also ignores the 30-minute auto-resume cutoff and sends a short continuation prompt instead of duplicating the full task prompt.

## 3.26.1 - 2027-01-01

### Bug Fixes

- **Updating from the UI now reboots OpenFox reliably instead of killing it** — server shutdown now tears down plugins, dev servers, MCP servers and LSP pools in parallel with a bounded timeout and closes keep-alive HTTP connections so `httpServer.close()` no longer hangs past the force-exit timer. If the timeout still fires during an update restart, the server exits with `RESTART_EXIT_CODE` (`75`) for the supervisor (or respawns a detached copy when unsupervised, stripping any stale `OPENFOX_SUPERVISED` flag) and also schedules the restart on response `close` if the browser tab was closed mid-update.

## 3.26.0 - 2027-01-01

### Enhancements

- **Shared LSP servers per project with idle eviction** — conversations working in the same directory now share one pooled LSP manager (refcounted per session) instead of spawning duplicate `tsserver` / `pyright` processes, and unused servers shut down automatically after 10 minutes of inactivity.
- **Lazy per-project MCP startup** — OpenFox only connects global MCP servers at boot; project-scoped MCP servers now connect on demand when a session or MCP view for that project is opened, cutting startup time and idle memory across many projects.
- **Batched streaming writes and faster SQLite** — `message.delta` and `message.thinking` events are notified to live WebSocket clients immediately while flushing to SQLite in single transactions (with cached prepared statements and in-memory sequence tracking); SQLite now runs with tuned WAL PRAGMAs, covering indexes on `sessions`, and a separate `session_prompt_cache` table.
- **Tail-only snapshot loading and single-pass session reads** — opening a session or receiving a `session.state` frame now hydrates only the visible tail from `snapshot_messages` instead of parsing entire multi-MB snapshots, and routes use lightweight metadata reads (`getSessionMeta`) with single-pass folding.
- **Leaner WebSocket fan-out, startup maintenance and folding** — `subscribeAll` filters events per active session before waking client iterators, startup cleanup and orphan discovery use single-pass SQL queries with yielded consolidation, `fold-messages` avoids O(N²) tool insertion and full array copies, and `PluginZone` skips prewarming in hidden tabs.

## 3.25.1 - 2027-01-01

### Bug Fixes

- **OpenFox no longer dies silently while an agent runs** — crashes are recorded in `<dataDir>/logs/openfox.log` (rotated 5 MB × 3) with the stack, memory profile, active tools, sessions and background processes, plus a memory sample every 60 s; the logger can no longer take the process down on a circular or BigInt context, and an uncaught exception now prints the log path before exiting.
- **A crash no longer ends the session** — the bare `openfox` command supervises the server and relaunches it after an abnormal exit (1 s → 3 s → 10 s → 30 s backoff, up to 4 crashes) with the reason logged; `SIGINT`/`SIGTERM` and the update restart end the chain. Harnesses can opt out with `OPENFOX_NO_SUPERVISOR=1`.
- **Huge command output can no longer exhaust memory** — `run_command`, workflow shell steps, background processes and the terminal keep a bounded head + rolling tail (2 MB for commands, 5 000 lines / 1 MB for background processes, 4 MB for terminal history) instead of accumulating everything before truncating.
- **An agent can no longer kill the OpenFox server itself** — `run_command` refuses commands targeting the port OpenFox listens on (10369 by default), `pkill` on openfox/node, or its own PID; killing processes on any other port stays allowed.

## 3.25.0 - 2027-01-01

### Features

- **Per-repo branch plugin zones** — another plugin can now draw inside a repository card: `session.sidebar.git.branch.row` sits in the branch row left of the branch name (one scrollable line), `session.sidebar.git.branch` under the row, and the branch name itself becomes the switch-branch button. Both zones also mount in the single-project sidebar and receive `repoPath`, `branch`, `repoName` and `workspaceName`.
- **Plugin trees can host plugin zones** — a declarative `pluginZone` node mounts another plugin's zone in place, with a recursion guard, a bounded content cache and prewarming, so the nested row paints with the card it belongs in instead of a round-trip later.
- **Diff, log, image and markdown nodes** — a plugin can render a unified diff (line-number gutter, `+`/`-` rows, red/green backgrounds), a log with gutter and ANSI colors, a remote image with an avatar placeholder, and a GFM markdown body; pill buttons take a tone and badges/text a tooltip.
- **Plugin tools granted directly to an agent** — a plugin can declare `defaultAgents: ['builder']` so its tools reach that agent as soon as the plugin is enabled, and the agent editor shows them as on, locked and badged `auto`.

### Bug Fixes

- **Plugin-only CSS classes are no longer missing** — the Tailwind build never scanned plugins, so a class no core component used rendered unstyled; the safelist now carries them and a test pins the list.
- **Inline images in markdown comments** — a badge inside a list item no longer lands on its own line, and a fenced block is no longer wrapped in an extra `<pre>`.

## 3.24.0 - 2027-01-01

### Features

- **Planner and Builder get the multi-repo and RTK tools** — `multirepo_status`, `multirepo_dev` and `rtk_rewrite` are now in the default agents' tool list, and Builder also gets `Artifact`, `ArtifactData` and `ArtifactComments`. The tools stay hidden when the providing plugin is not installed, and they no longer restrict the agent to that short list of MCP tools.

## 3.23.1 - 2027-01-01

### Features

- **Sub-agent context bar survives the end of the run** — a finished sub-agent keeps showing its token count, percentage and progress bar, including after a page reload or a WS reconnect; the values are folded server-side from the `context.state` events instead of living only in the live stream.
- **Compact activity line in sub-agent panels** — the Display setting now also collapses a sub-agent's thinking blocks and tool calls into one clickable line (`Thought for 12s · 3 tool calls`), with interactive widgets such as `ask_user` cards left visible.

### Bug Fixes

- **An interrupted sub-agent resumes instead of restarting from zero** — relaunching after a cut or a reboot reattaches the interrupted run (same id, full history) rather than creating a new one; this also covers workflow steps like the verifier, and a step re-run later starts fresh so stale findings are not inherited.
- **The model is told when a run was resumed** — the tool output now states the resumed run id, so the agent knows the previous context was reattached.

## 3.23.0 - 2027-01-01

### Features

- **Automatic plugin updates** — Settings → Plugins gains an "Auto-update plugins" toggle (on by default): when a check finds a newer version of an installed plugin, it is reinstalled automatically, with notifications for update available, update in progress, and success or failure. Disabled plugins are skipped, and the manual "Check for updates" button stays read-only.
- **New projects get `git init`** — the agent is told to always initialize a git repository when it creates a new project, so OpenFox detects it.

## 3.22.0 - 2027-01-01

### Features

- **In-app documentation modal** — a book button in the header (and an entry in the mobile menu) opens the Documentation modal: a left nav of sections with a summary, bullet points and a screenshot or GIF each, replacing the README-only screenshots. The captures now live in `web/public/assets/docs/`, which the README points to as well.
- **Plugin panels refresh live** — a declarative plugin panel that declares `refreshMs` (and optionally `refreshMethod`) is re-polled by the host while it stays open, with the params of the action that opened it; the multi-repo Dev Server Logs modal now streams new log lines and flips its Running/Stopped badge without being closed and reopened.
- **Delete a project from the split new-session picker** — each project row has a delete button behind a confirmation dialog.
- **`create-workspace` default command** — sets up a fresh workspace for the conversation and switches to it.

### Bug Fixes

- **One Escape closes only the innermost modal** — with a modal opened from another modal (folder browser or new-project form inside the session picker, docs section inside the docs modal), Escape closed every layer at once and unmounted the inner dialog; the topmost modal is now the only one that reacts.

### Enhancements

- **Projects button in the header** — jumps back to the projects page from anywhere, also reachable from the mobile menu.

## 3.21.0 - 2026-12-31

### Features

- **Add a project straight from the split-view new-session picker** — the picker now offers "Add project" (pick an existing folder) and "New project" in its footer, so a missing project no longer sends you back to the home page; the modal stays open and the new project shows up in the list, with the permission-denied fix flow when the folder is not writable.
- **Open the new-session picker from the OpenFox wordmark** — in split view, clicking the OpenFox title in the header opens the project picker; elsewhere the title still goes back to the split view.

### Bug Fixes

- **One Escape closes only the topmost modal** — with a modal opened from another modal (folder browser or new-project form inside the session picker), Escape closed both layers at once and unmounted the inner dialog; only the innermost open modal now reacts.

## 3.20.0 - 2026-12-30

### Features

- **Script runs read like sub-agent panels** — the command and output of one script (workflow shell step or manual run) now collapse into a single bordered card with the script name in the header and an Expand toggle, instead of two loose yellow system messages. Shell steps that reference a script (`scriptId`) take the script card style; inline shell commands keep the workflow prompt.

## 3.19.1 - 2026-12-30

### Bug Fixes

- **APM ID conflicts gone after relocation** — once APM content is moved under `.openfox/`, the package card listed every deployed skill, agent and script as an "ID conflict" with an existing project item, even though both sides were the same APM file. A project item whose bytes still match the sha256 APM recorded in the lockfile's `deployed_file_hashes` is now recognised as APM's own copy; only a same-ID file the user edited or wrote themselves raises a conflict.

## 3.19.0 - 2026-12-30

### Features

- **Commands, Workflows and Scripts tabs in Customizations** — the Customizations modal now lists commands, workflows and scripts with the same layout as their managers, grouped Workspace then User, with the Plugin and APM badges.
- **APM support for commands and scripts** — APM-deployed commands and scripts are detected from the lockfile and tagged with the APM badge, listed in their package card with a per-item toggle and checked for ID conflicts like skills and agents.

### Enhancements

- **APM workflow badge fixed** — workflows deployed by APM are now tagged on the workflow list route too, so the badge shows up outside the workflow runner.

## 3.18.1 - 2026-12-30

### Bug Fixes

- **Workflow scripts no longer fail on unresolved `${VAR}` placeholders** — a script that reads MCP servers from a JSON file got `.openfox/mcp.json`'s `${JIRA_USERNAME}` / `${JIRA_API_TOKEN}` literals; OpenFox now writes the session's resolved servers to a private file and points `OPENFOX_MCP_CONFIG` at it (and passes it to shell commands too).

## 3.18.0 - 2026-12-29

### Features

- **Dictation in the chat composer** — a microphone button left of Send records your voice and types the words into the composer as you speak, transcribed on-device by tinyasr (WebAssembly); nothing leaves the browser.
- **Automatic spoken-language detection** — tinylid picks the language of what you say (75 languages across tinyasr's models), switches the model live and replays the audio already spoken; the last language is remembered.
- **Microphone button toggle** — Display settings gain a "Microphone button in the composer" switch (on by default); the button is hidden when the browser lacks the needed APIs.

## 3.17.2 - 2026-12-29

### Bug Fixes

- **Closed split panes no longer come back after a reload** — closing a pane's cross now remembers the choice (localStorage), so the split view's auto-open of running sessions skips it until you open that pane again.

## 3.17.1 - 2026-12-29

### Enhancements

- **Encrypted Relay plugin in the registry** — the Plugins tab now lists `openfox-relay`, the end-to-end encrypted relay that forwards questions, confirmations and workflow steps to a self-hosted relay and a mobile web app.

## 3.17.0 - 2026-12-29

### Features

- **MCP preflight at workflow launch** — a workflow can declare the MCP servers it needs (`metadata.mcpServers`); before the first step, every required server (declared or inferred from the step agents' tools) is checked, and the launch is refused with one message naming each faulty server and why.

### Enhancements

- **Required MCP servers field in the workflow editor** — a comma-separated list saved with the workflow, for workflows whose steps depend on an MCP server.

### Bug Fixes

- **"Runner blocked: No matching transition" on a step that routed to `$blocked`** — the message now names the step, its result and its output excerpt (exit code, stderr); `No matching transition` is kept for a genuine dead end.

## 3.16.3 - 2026-12-29

### Bug Fixes

- **Conversations no longer stop silently** — a reply that came back with no text and no tool call (the usual reasoning-model stall) was treated as the end of the turn; the model is now asked to answer again, up to three times, before the turn is reported as failed with a Retry button.
- **`step_done` no longer cuts a plain chat turn short** — outside a workflow step the tool answers that there is no step to complete instead of ending the conversation.
- **Interrupted and truncated replies are visible** — an empty assistant bubble marked aborted or truncated now shows its notice instead of rendering nothing at all.

## 3.16.2 - 2026-12-29

### Enhancements

- **Workspace marker on open panes** — a pane running in a workspace shows a folder icon left of its title, and hovering it displays the workspace name.

## 3.16.1 - 2026-12-29

### Enhancements

- **Rename a conversation from the split view** — each open pane row in the control panel has a pencil button next to the close cross.

### Bug Fixes

- **Context size meter missing from the docked sidebar** — the sidebar section inside the split view control panel now shows the context usage meter again.
- **APM "Check for updates" found nothing** — APM's Rich table output was read as a single column and self-hosted GitLab packages were checked over HTTPS, so every package stayed undetected; the table is parsed properly, the check retries over SSH when needed, and packages come back `up-to-date` or `Update available` with the new ref.
- **APM "Update" button failed on a package** — the manifest entry was passed to `apm update`, which expects the canonical package key; the two are now mapped.

## 3.16.0 - 2026-12-29

### Features

- **Two MCP tabs in Customizations** — MCP Servers (project) keeps the project configuration, MCP Servers (conversation) shows the servers of the current conversation with its own switches.
- **MCP config per conversation** — each conversation owns its MCP switches; a new conversation inherits the project configuration at creation, and later project changes no longer overwrite existing conversations.
- **Customizations MCP switches follow the project** — the hover panel and the MCP page read and write the same `mcpOverrides` as project settings, so both always agree.

### Enhancements

- **Hover panel stays open** — the gap between the Customizations button and its panel is part of the hover area, so moving the mouse up no longer closes it.
- **Server icons and tool totals in the hover panel** — each MCP server shows its icon, its active tool count and its token total; disabled servers hide the totals.
- **Active/total tool counts on MCP cards** — the card header reads `(1/63 tools)` alongside the tokens of the active tools.
- **Customizations hover covers MCP servers** — the panel lists the conversation's servers with a switch each and opens the conversation MCP tab on click.

### Bug Fixes

- **MCP switches showed enabled while project settings had them off** — the panel only read its own session list; it now uses the project overrides as the baseline.
- **MCP token total stuck at zero** — the card showed a server-side total computed from server settings only; it now adds up the tools actually enabled.

## 3.15.1 - 2026-12-29

### Enhancements

- **Model picker sorted by price** — models and favorites now run from the cheapest output rate to the priciest, unpriced models last; plugin-supplied pricing metadata reaches the client again.
- **Split-view control panel on one line** — the layout switch sits beside the title, the new-session button moves onto the Open panes header, and the Others list lives inside Open panes.
- **Pane summary follows the control panel** — the embedded workspace/branch/stats row only shows once the control panel is collapsed.

### Bug Fixes

- **Project workflows with required parameters in split view** — the launch callback closed over a stale workdir, so the workflow started without its parameter form and failed with "Missing required parameters".
- **Sub-agent blocks and their questions hidden** — the compact activity line dropped sub-agent runs; showing them again tripped a React update-depth loop in split view, fixed by scoping cache notifications to the key that changed.
- **Copy on an image copied nothing** — the context menu copied the (empty) message text; on an image it now offers "Copy image" and writes a PNG to the clipboard.

## 3.15.0 - 2026-12-28

### Features

- **MCP editing from Customizations** — add, edit and remove MCP servers straight from Customizations → MCP Servers, with the same form as the settings tabs.
- **APM MCP servers stay editable** — an APM-provided server only lets you change env/header values, saved as an APM override instead of rewriting the package config.
- **MCP sign-in without touching the config** — the OAuth panel is offered on any HTTP server, with an optional client name for servers that allowlist it (Figma).
- **Reload one MCP server** — a reload button reconnects a single server and re-lists its tools, without touching the others.
- **Toggle all tools of an MCP server** — an "All tools" switch flips every tool of a server in one click.
- **Customizations follows the project** — the header shows the project name and the sidebar gains Workspace, Default Danger Level, APM and each project plugin tab (Multi-Repo).
- **Default Danger Level in Customizations** — the same selector as project settings, including whitelisted paths and the rejection message for the whitelist levels.
- **Skills grouped in Customizations** — skills sharing a group collapse into one folder with its count and token total, like the agent skill picker.
- **Full registry descriptions** — plugin descriptions in Browse are no longer truncated with an ellipsis.

### Enhancements

- **Tools page reads top-down** — Built-in tools come first and are open by default; MCP server groups start collapsed and open while searching.
- **Instant MCP toggles** — server, tool and all-tools switches move immediately and roll back if the request fails.
- **Proxy reachability is cached** — a reachable verdict holds 5 minutes and an unreachable one 30 seconds, instead of a handshake per request.
- **Proxy test always probes** — the Test button and any proxy setting change bypass the cache.

### Bug Fixes

- **Concurrent conversations stopping with "fetch failed"** — retiring the shared proxy agent aborted every other in-flight LLM stream; it now closes gracefully and lets them finish.
- **MCP server vanishing when toggled off** — an APM-provided server lost its origin on update and the project sync then deleted it.
- **Update needed a manual F5** — the post-update reload now clears the service worker and caches so the new interface shows immediately.
- **"What's New" missing after an update** — the update banner no longer clears the pending flag the changelog depends on.

## 3.14.2 - 2026-12-28

### Bug Fixes

- **Plugins install on Windows** — npm runs through the shell on Windows (npm.cmd), so a plugin installed from the UI gets its dependencies and `dist/` built instead of failing at startup with `Cannot find module`.
- **Plugin paths with spaces on Windows** — npm arguments containing spaces are quoted, so profiles like `C:\Users\Foo Bar\` install correctly.
- **Clearer error for unbuilt plugins** — a plugin whose entry file is missing reports `Plugin entry not found` with the build-or-reinstall hint instead of a raw module error.
- **Agent Office on Windows** — its npm build runs through the shell and the global command check uses `where`.

## 3.14.1 - 2026-12-27

### Enhancements

- **Interleaved activity in the feed** — one turn can now show several activity lines, each collapsed over its own thinking and tool steps, with the prose in between always visible, instead of a single line for the whole turn.
- **Expanded activity shows the process in order** — "show all activity" now lists the thinking and tool steps in chronological order as they ran, in the same look as the chat elements.
- **Running sessions leave the split-view list once open** — the running-sessions section of the control column only offers sessions that are not already displayed in a pane.

## 3.14.0 - 2026-12-27

### Features

- **Plugin side panels** — plugins can dock a resizable panel beside the session chat (`placement: 'side'`, `openPanel`/`closePanel`), with a fullscreen toggle, reload and an "Open in browser" link.
- **Plugins drive the chat** — a plugin can open or close a panel and queue a message into the session (`interactions.queueMessage`), so an external editor can wake the conversation it belongs to.
- **Direct loopback iframes** — an iframe panel pointing at a localhost server loads it directly when the browser is local, and only proxies through OpenFox when accessed remotely.
- **Slash command parameter picker** — typing `/command ` now suggests the command's declared parameter options with labels and descriptions, and filters them as you type.
- **Plugin metadata action buttons** — plugin metadata cards render action buttons that trigger a plugin activation (open beside chat, open in browser).
- **Open Artifacts in the plugin registry** — the new Open Artifacts plugin is installable from Settings → Plugins.
- **Right sidebar docked in the split view** — criteria, git and dev server move into the resizable left column of the split view (new display setting, on by default).
- **Split-view edge peek** — hovering the screen edge reveals the collapsed control column, with its own width setting.

### Enhancements

- **Agent editors get a Tools tab** — a searchable tool list with each tool's description, token estimate and an on/off toggle.
- **Plugin skills are listed** — skills contributed by plugins appear read-only under a Plugins group in Settings and Customizations.
- **Token estimates in the editors** — agents, skills and tools show estimated token counts in the Customizations and agent lists.
- **Plugin tool agent defaults** — a plugin tool can declare `defaultAgents` so the chosen agents pick it up without editing their tool lists.
- **New session per pane** — split-view panes get a `+` button that creates a session in that pane's project.
- **Pane header context meter** — the split-view pane header embeds the workspace/context summary, with its own plugin zone.
- **Read-only plugin and APM skills** — plugin-provided and APM-installed skills are locked against edit and delete, with an APM badge.
- **Terminal opens in the pane's project** — the pane header terminal button roots the terminal at that pane's project workdir.
- **Richer skill editor** — editing a skill in Customizations now lets you change name, description and version, not just the prompt.
- **Compact activity line by default** — collapsing thinking and tool turns into one live line is now the default display setting.
- **Narrow-screen polish** — the composer footer regroups into two rows and descriptions wrap instead of truncating.

### Bug Fixes

- **Backup retention honored from the CLI** — the "keep only the last N backups" setting is read straight from the database, so `openfox backup` and `openfox update` prune correctly.
- **Backup list prunes on read** — opening the backup list immediately trims backups past the retention limit instead of waiting for the next backup.
- **Clearing auto-loaded skills** — turning off every auto-loaded skill on an agent now clears them instead of being ignored.
- **Multi-word command arguments** — extra words typed after a slash command all land in the final parameter instead of being dropped.
- **Duplicate plugin panels fixed** — a plugin panel no longer renders twice when the same panel is scoped to different sessions.
- **Off-state toggles are visible** — a switched-off toggle now shows a border so it reads as a control.

## 3.13.9 - 2026-12-27

### Features

- **Split-view panes get the full session header** — each pane now shows the project tasks button with its running-task badge, the terminal toggle, a per-pane session refresh, the plugin header buttons (`header.actions` zone) and the Plugins menu, all scoped to that pane's own project and session.

## 3.13.8 - 2026-12-27

### Features

- **Split view is now the default page** — opening OpenFox lands on the split view (pane control column + pane area); the previous home page stays available at `/home`, and the header logo, the project dropdown "Home" entry and "Exit split view" all point there.
- **Edit skills and instructions without leaving the Customizations modal** — an eye button opens the skill viewer (same as Settings → Skills), a pencil edits the prompt on Workspace/User skills; instruction files get the same eye and pencil, backed by a new `PUT /api/instructions` that writes the global setting, the project's instructions, or a discovered `AGENTS.md`/`CLAUDE.md`.
- **Agents and sub-agents use the shared agent list** — the Customizations page now renders the same list as Settings → Agents: colour dot, id, badges, model override, description, tool chips and the view/edit/duplicate/delete actions.

### Enhancements

- **Tool descriptions in the Customizations tools page** — `GET /api/tools` now returns each tool's description and the page shows it under the name, for MCP servers and built-in tools.

### Bug Fixes

- **Plugin icons no longer show a broken image** — the registry entries for ChatGPT and the two OpenCode plugins pointed at dead URLs and are fixed; `PluginLogo` falls back to a generic icon when a remote icon fails to load.
- **Pane titles get the full row width** — the split-view control panel renders the pane title at a larger size with the reorder/close buttons overlaid on hover, instead of reserving space for them.
- **Project name sits under the conversation title** — the split-view session rows stack the project name below the session name so the conversation title is no longer truncated to fit a narrow column.

## 3.13.7 - 2026-12-27

### Features

- **Running sessions open themselves in the split view** — every session that is currently running (the green dots) is added to Open panes automatically when the split view opens; closing a pane keeps it closed instead of reopening.

### Enhancements

- **Version footer removed from the sidebar** — the "OpenFox - vX.Y.Z" block with its update-check button is gone from the session sidebar; the version and update check remain in Settings.

## 3.13.6 - 2026-12-27

### Features

- **VS Code-style Customizations button** — the composer trigger is now an icon-only button (the VS Code extensions glyph) that opens the Customizations modal on click.
- **Hover panel with section counts** — hovering the button lists Plugins, MCP Servers, Skills, Instructions and Hooks with their counts, a "Needs attention" block for legacy skills needing migration, and a "Browse Additional" link; each row opens that page.
- **Split-view Sessions in two sections** — active sessions sit in an expanded section and the remaining sessions are grouped in a collapsed "Others" section, expandable with one click.

## 3.13.5 - 2026-12-27

### Bug Fixes

- **In-app update can no longer brick the install** — the update route no longer kills `openfox update` when it runs past two minutes; `npm install -g` was being interrupted mid-swap, leaving the global package without `dist/` and a dangling bin link so `openfox` failed with "Cannot find module".
- **Slow installs finish in the background** — the update modal reports the still-running install, polls past 30 seconds and reloads once the new version answers, instead of failing with a manual-restart message; a second click cannot start a concurrent `npm install -g`.
- **"Keep only the last 3 backups" applies right away** — turning the toggle on prunes the older backups immediately and refreshes the list, instead of waiting for the next backup.
- **MCP button label** — the composer MCP button shows just `MCP` with its chevron again, with the server count in the hover overlay.
- **Split-view layout switch fits its panel** — the Single / Columns / Grid switch sits on its own row so the labels are no longer clipped, and the pane layout preference moved to a fresh key so the single-pane default actually applies.
- **Multi-Repo: clean repos collapsed** — repositories with no changes are grouped under a collapsed "N clean repo(s) — no changes" section, so only repositories with work in progress show a card.

## 3.13.4 - 2026-12-27

### Bug Fixes

- **Workspaces work in multi-repo projects** — a VCS provider can now own workspace provisioning, so creating or switching a workspace clones every configured sub-repo (`--shared`) into the workspace, copies the multi-repo config there, applies the requested branch to each sub-repo and runs the workspace setup commands inside each sub-repo.
- **Sidebar shows the workspace, not the project root** — the Git sidebar cards and the branch/diff resolution in a workspace now read the workspace's sub-repos and their branches instead of the project root's default branch and files.
- **Edge-peek sidebar paints instantly** — plugin zone content is cached per context and prewarmed while the sidebar is collapsed, so hovering the right edge shows the multi-repo cards on first paint with no blank frame or fallback flash.
- **No stale cards after switching workspace or session** — the cached content is keyed by workdir/session/project, so a key with no cached entry falls back to native content instead of showing the previous workspace's cards.

## 3.13.3 - 2026-12-27

### Features

- **MCP button opens a Customizations modal** — hovering the composer MCP button shows a server-count overlay, clicking it opens a VS Code-style modal with Browse, Plugins, Canvases, MCP Servers, Skills, Instructions, Agents, Hooks and Tools pages, each fed by real OpenFox data with search, grouped sections and counts.
- **Single-pane split default** — split view now opens on one focused pane and the layout switch gained a Single option.
- **Refresh session view** — a refresh button in the session header reloads the active session snapshot, and focusing an already-loaded pane re-points the live event stream and pulls what was missed while it was in the background.

### Enhancements

- **Instructions listing endpoint** — new `GET /api/instructions` lists global, project and `AGENTS.md` instruction files so the Customizations Instructions page shows what is actually injected.

## 3.13.2 - 2026-12-27

### Bug Fixes

- **Update restarts OpenFox by itself** — after the update finishes the server relaunches on the new build (detached respawn, no systemd needed), and the update modal only waits for the new version to answer before reloading.
- **Attached images survive a page reload** — the composer draft now keeps its attachments (pasted screenshots, dropped files) next to the typed text, so F5 no longer drops them.
- **Provider name is hidden in the composer** — a new "Show provider name next to the model" option in Settings → Display controls the `Provider • model` prefix, and the `local`/`api` badge is gone.

## 3.13.1 - 2026-12-27

### Bug Fixes

- **Plugin contribution conflicts attributed to the right plugin** — a plugin re-registering its own component from a timer no longer fails with "already registered by another plugin"; other plugins keep loading.
- **Update modal shows the real latest version** — the check is forced on open, a failed check reports "could not check" instead of the installed version, and an up-to-date build hides the Update button.
- **Backups list shows every backup** — the 3-row cap is gone, and a new "Keep only the last 3 backups" option prunes the oldest beyond three on the next backup.
- **Attachment thumbnails open full size** — clicking an image chip in the composer opens the same lightbox as images in the conversation.

## 3.13.0 - 2026-12-27

### Features

- **Supervisor plugin in the registry** — the Plugins tab now lists `openfox-supervisor`: a cross-project board of every session and sub-agent, contradiction/blocker/file-conflict detection, an escalation queue for user questions and confirmations, draft-only dispatch to agents and a supervisor chat.

## 3.12.9 - 2026-12-23

### Bug Fixes

- **Plugin settings tab actions use the project workdir** — Multi-Repo auto-detect actions (save to config, checkbox toggle, rescan) now target the project's configuration instead of an empty draft.

## 3.12.8 - 2026-12-23

### Bug Fixes

- **User step loop no longer replays the choice** — a choice returning to the same user step pauses again instead of auto-repeating the previous selection.

## 3.12.7 - 2026-12-22

### Bug Fixes

- **Vision setting honored for context images** — the session "Supports vision" setting decides whether tool and attachment images are sent to the model.
- **Tool result images sent to Copilot** — images returned by `read_file` reach GitHub Copilot vision models instead of being dropped (plugin `openfox-github-copilot` 2.0.6).

## 3.12.6 - 2026-12-22

### Bug Fixes

- **Project sub-agents resolved** — `call_sub_agent` finds agents defined in the session project, not only global ones.
- **Project MCP servers listed** — `mcp_config list` shows MCP servers enabled for the session project, not only global ones.

## 3.12.5 - 2026-12-22

### Bug Fixes

- **Agent MCP servers always listed** — servers without any tool (e.g. figma) now appear in the agent MCP tab, rendered with the same card as the global settings.
- **Agent tabs visible on open** — the General / MCP / Skills tabs stay at the top of the agent editor instead of being scrolled out of view.
- **MCP tool names shortened** — tool lists show the tool name without the server prefix (e.g. `index_repository` instead of `codebase-memory-mcp_index_repository`).

## 3.12.4 - 2026-12-22

### Bug Fixes

- **Partial MCP starts unchecked** — choosing Partial in the agent MCP tab no longer checks every MCP tool; it starts with none selected and the mode stays on Partial.

## 3.12.3 - 2026-12-22

### Bug Fixes

- **Project MCP tools listed** — the agent editor lists the MCP tools of the current project, which were missing because the tool list ignored the project context.

## 3.12.2 - 2026-12-22

### Bug Fixes

- **Project MCP tools in agent form** — the MCP tools of the current project now appear in the agent editor's MCP tab, not only the global servers.

## 3.12.1 - 2026-12-22

### Bug Fixes

- **MCP tab always visible** — the MCP tab of the agent form stays visible even when no MCP server is connected, showing an empty state instead of hiding.

## 3.12.0 - 2026-12-22

### Features

- **Agent form tabs** — the agent editor is split into General, MCP and Skills tabs; the MCP tab only appears when MCP servers are connected.

### Enhancements

- **MCP tools per server** — the MCP tools of an agent are grouped by server, with a toggle per server and per tool, like the global Tools settings.

### Bug Fixes

- **Plugin tools listed as MCP** — tools from OpenFox plugins no longer appear in the MCP Tools section; only real MCP tools do.

## 3.11.4 - 2026-12-21

### Bug Fixes

- **APM package removal** — removing an APM package no longer fails with "Ambiguous dependency" when `apm.yml` holds two declarations of it; re-installing a package with another ref replaces the old declaration instead of adding a second one.

## 3.11.3 - 2026-12-21

### Bug Fixes

- **MCP tools Partial mode in the agent editor** — switching the MCP tools selector to Partial no longer crashes the web UI.
- **Agent prompt fully visible** — the agent editor prompt textarea grows with its content instead of scrolling inside a fixed-height box.

## 3.11.2 - 2026-12-21

### Bug Fixes

- **APM installs with an unknown git ref** — installing a self-hosted APM package whose `#ref` does not exist on the remote now falls back to the repository's default branch instead of failing.

## 3.11.1 - 2026-12-21

### Bug Fixes

- **Self-hosted GitLab shorthand APM refs** — refs like `git.example.com/group/sub/repo/path#ref` now resolve through SSH instead of requiring a GitLab PAT.

## 3.11.0 - 2026-12-21

### Features

- **Install an APM package from a link** — opening OpenFox with `?apmInstall=<repoRef>[&apmName=<label>]` shows a modal to install the package into any OpenFox project or globally.

## 3.10.1 - 2026-12-20

### Features

- **Project-level MCP servers in `.openfox/mcp.json`** — servers declared in a project's `.openfox/mcp.json` are now loaded as project-scoped MCP servers and appear in Project Settings → MCP Servers.

### Bug Fixes

- **Add, edit and remove project MCP servers by hand** — Project Settings → MCP Servers is always shown and gains an **Add Server** button plus Edit and Remove actions, writing to `.openfox/mcp.json`.

## 3.10.0 - 2026-12-20

### Features

- **Workflow property tooltips** — every field in the workflow Properties panel has an "i" icon revealing a localized explanation on hover or keyboard focus (step, transition and start-edge panels).
- **APM agents land under `.openfox/agents/`** — APM-deployed agents move from `.github/agents`, `.claude/agents`, `.opencode/agents` into `.openfox/agents/`, extra harness copies are parked under `.openfox/.apm-duplicates/`, and uninstall restores them.
- **MCP server icon and description** — the MCP editor gains an icon URL and a description; the icon shows next to the server name in settings and the chat MCP selector, the description shows under the name in the settings cards.
- **MCP server settings editor** — MCP servers accept an opaque settings map edited as key/value rows like headers; APM `description` and `settings` fields are read from the package config.
- **Project skills grouped by project** — the global Skills tab lists project skills grouped and sorted by project name, with edits, toggles and deletes targeting each project's own workdir.

### Bug Fixes

- **APM no longer leaves `.github`/`.agents` artifacts** — APM files are relocated into `.openfox/` with the harness folders and empty `mcp.json` files cleaned up after install, update and uninstall.
- **Removing an APM MCP server no longer recreates `.github/mcp.json`** — each relocated server is restored to the exact file APM wrote (including original bytes), so `apm uninstall` removes the entry cleanly.
- **MCP descriptions no longer vanish** — the config schema keeps `icon`, `description` and `settings` instead of stripping them on load.
- **APM uninstall recovers from stale target files** — a refused uninstall reinstalls, restores the files and retries once.

## 3.9.0 - 2026-12-20

### Features

- **APM (Agent Package Manager) support** — install APM packages from their git repo URL in a new **APM** tab in Settings and an **APM** section in each project's settings; install, update, remove, check for updates and an hourly auto-update toggle.
- **APM skills, agents and MCP servers are first-class items** — APM-deployed skills, agents, workflows and MCP servers are discovered alongside your own, marked with an APM badge, toggleable one by one, and ID conflicts offer Keep APM / Keep existing per item.
- **APM MCP servers are isolated per project** — project-scoped APM MCP servers only load in their own project's sessions and show up in the chat MCP selector with an APM badge; global APM servers keep the shared list.
- **Edit an APM MCP server without touching its lockfile** — project settings' MCP Servers tab now has an Edit form (transport, command, args, URL, env/headers, timeout); only environment variable and header values are editable, the rest is locked.
- **APM project files land under `.openfox/`** — project APM skills deploy to `.openfox/skills/` and MCP servers to `.openfox/mcp.json` after install/update, and are restored to their APM paths before uninstall.
- **External agents are loaded from every harness** — `.github/agents`, `.claude/agents`, `.opencode/agents`, `.cursor/agents` (and their user-scope equivalents) are read and their tool names mapped to OpenFox tools.
- **Compact activity line in the feed** — a new Feed Display setting collapses thinking blocks and tool calls of each turn into one live-updating line (`Thinking… (8s)`, `Running <tool> 16s`, then `Thought for 12s · 17 tool calls`); click to expand everything.
- **Auto-loaded skills show as a `load_skill` call** — skills injected in the system prompt at the start of a conversation now emit a visible, expandable `load_skill` indicator (no extra tokens, no real tool call).
- **Plugin settings tabs in project settings** — a plugin can declare a settings tab with `scope: 'project'` and it appears as a tab in the project settings modal, with the project context.
- **View a skill from project settings** — the project Skills tab opens a read-only skill viewer showing the prompt.

### Enhancements

- **EN/FR labels everywhere in project settings** — the project settings modal is now tabbed (General, Skills, Workspace, MCP Servers, APM, plugin tabs) and its content is fully translated.
- **Environment variables and headers are edited row by row** — the MCP server form replaces the KEY=VALUE textarea with a key/value editor that can add and remove rows.
- **APM MCP overrides survive package updates** — user edits are stored in settings and re-applied over the lockfile on every sync.
- **Hourly APM update check** — a background checker updates or notifies when an installed APM package is outdated on global and project scopes.

### Bug Fixes

- **Project settings tab no longer resets on refresh** — selecting a tab stays selected when the project resource refreshes instead of jumping back to General.
- **Project settings shows project-scoped MCP servers** — the MCP Servers tab reads the project list, so APM-isolated servers of other projects no longer leak in.

## 3.8.3 - 2026-12-18

### Enhancements

- **Telegram Bridge listed in the plugin registry** — the Telegram plugin now appears in the discoverable plugin catalog, so it can be installed from the UI instead of cloned by hand.

## 3.8.2 - 2026-12-18

### Bug Fixes

- **Smooth upward scrolling in long conversations** — older messages now preload before reaching placeholders, preserve scroll position across batch reveals and scrollbar drags, and avoid mid-scroll layout jumps.
- **Disabled plugins are hidden from diagnostics** — plugins switched off intentionally no longer appear as load errors in the Plugins settings tab.

## 3.8.1 - 2026-12-18

### Bug Fixes

- **Permanent LLM errors are no longer retried for 30 minutes** — a provider stream that marks its error `retryable: false` (e.g. an Antigravity account that Google asks the user to verify) stops the backoff loop immediately and reports the failure, instead of burning 40 attempts; transient errors keep the usual retry policy.

## 3.8.0 - 2026-12-18

### Features

- **Plugins can drive OpenFox user interactions** — a new `interactions` bridge on the plugin context answers questions, confirms paths and resumes workflows, so a plugin such as Telegram Bridge can resolve prompts without the UI.
- **User interaction hooks for plugins** — `user.question`, `user.question.resolved`, `user.confirmation` and `user.confirmation.resolved` fire when an AI or script question is asked or answered and when a security confirmation is requested or resolved.
- **`message.created` hooks carry role and assistant text** — the hook payload now includes the message role, a sub-agent flag, a system-generated flag and the concatenated assistant text, without thinking or tool calls.
- **Guide fields in plugin settings** — a plugin can declare an `info` settings field rendered as a read-only callout, plus an optional `hint` per field shown behind an info icon.

### Enhancements

- **Links in setting descriptions are clickable** — URLs shown in settings hints, descriptions and info callouts open in a new tab.
- **Status fields refresh after saving plugin settings** — a save re-runs the plugin's status RPCs immediately instead of waiting for a manual refresh.
- **Callout text keeps its line breaks** — multi-line text in plugin UI callouts is rendered as written.

## 3.7.1 - 2026-12-17

### Bug Fixes

- **`openfox update` and every child process honor auto-detect when the proxy is off** — a configured `network.proxyUrl` that is not listening no longer gets injected as `HTTP_PROXY`/`HTTPS_PROXY` into npm, git, shell commands, LSP/MCP servers or the updater; they fall back to a direct connection like in-process requests, instead of hanging in npm retries.

## 3.7.0 - 2026-12-17

### Features

- **Auto-loaded skills per project and per agent** — Project Settings and the agent create/edit modal gain a skill picker (global and project skills, grouped by folder with a Global/Project separator); checked skills are injected in full at the start of every conversation without the agent calling `load_skill`.

## 3.6.1 - 2026-12-17

### Bug Fixes

- **Plugin update checks work behind the configured network proxy** — the git remote probe and plugin git clone/npm install child processes now receive `HTTP_PROXY`/`HTTPS_PROXY` from `network.proxyUrl`, so installed GitHub plugins are no longer silently missing from "Check updates".

## 3.6.0 - 2026-12-17

### Features

- **Periodic OpenFox update checks** — OpenFox checks for a new version at startup and then on a configurable interval (5 min to 24 h, default 1 h, set in Settings → Advanced).
- **Update-available notification** — when a newer version is found, a notification (toast and notification bell) opens Settings → Advanced to install it, once per version.
- **Update checks honor the configured network proxy** — the version check and `openfox update` pass `network.proxyUrl` to npm and git, so checks answer in under a second instead of timing out for about a minute.

## 3.5.0 - 2026-12-17

### Features

- **Left and right sidebar edge hover are separate settings** — each side has its own toggle in Display settings.
- **Configurable edge trigger zone width** — each side takes a percentage of the screen width so the sidebar can open earlier.
- **Sidebar edge hover ignores the composer area** — moving the pointer down to the chat input no longer pops the sidebar.

## 3.4.0 - 2026-12-17

### Features

- **Collapsed sidebars reveal on screen-edge hover** — a new Display setting shows a collapsed sidebar as a floating overlay when the pointer rests on its screen edge, without changing the saved open/closed state.

## 3.3.0 - 2026-12-16

### Features

- **Project folder opens in the app you choose** — the header folder button is now a dropdown listing Finder/Explorer, VS Code, Xcode, Android Studio, IntelliJ IDEA and Terminal, detected on macOS, Windows and Linux.
- **Open-in targets API** — `GET /api/projects/:id/open-targets` reports available applications and `POST /api/projects/:id/open-in` launches the selected one.

## 3.2.0 - 2026-12-16

### Features

- **Whitelist danger levels are built in** — `whitelist` and `whitelist_only` now ship in the core with no plugin to install, and are listed alongside Normal and Dangerous in the selector, quick actions and project settings.
- **Whitelist settings live in the core** — the allowed external paths and the AI-facing rejection message are core settings, edited from the Project Settings modal and exposed at `GET/PUT /api/whitelist`.
- **Built-in levels cannot be shadowed** — a plugin registering `whitelist` or `whitelist_only` is ignored, so the core evaluation always applies.
- **Automatic migration from the plugin** — `openfox-whitelist` settings are copied into the core keys and the superseded plugin is disabled on upgrade.
- **`openfox-whitelist` is gone from the plugin registry** — it is no longer offered for installation now that the core provides the levels.

### Bug Fixes

- **`whitelist_only` no longer asks for confirmation** — access outside the project and the whitelist is now denied automatically with the configured message instead of popping up the approval dialog.
- **Whitelisted paths match again** — entries are compared after symlink canonicalization on both sides, so `~`-relative, symlinked and `/tmp` ↔ `/private/tmp` paths are recognised.
- **Project settings apply without a round-trip** — the project is resolved from the session when the caller does not pass it, so project-scoped whitelists no longer fall back to the global one.

### Enhancements

- **Settings forms share one save row** — the Save/Saved button is a single component reused by plugin and whitelist settings.

## 3.1.0 - 2026-12-16

### Features

- **Storage section in Advanced settings** — shows the disk usage of the OpenFox data directory, broken down by category (conversations, database, backups, plugins, config, …).
- **Per-plugin storage detail** — the Plugins row expands to list each installed plugin with its own size, largest first.
- **Safe conversation pruning** — old conversations can be deleted from the UI after a confirmation: a backup is taken first, the current session and sessions with a live turn are kept, and `olderThanDays` has a 7-day floor.
- **Pruning is operator-only** — agent tools cannot reach the prune flow (blocked in shell, background processes and web_fetch, plus a single-use confirmation token required by the endpoint).

### Enhancements

- **Disk space is reclaimed in the background** — the post-delete VACUUM runs after the response instead of locking the live database during the request.
- **Prune results are auditable** — the response reports the deleted ids, the kept (protected) ids, the backup id and whether the reclaim was scheduled.

## 3.0.3 - 2026-12-16

### Bug Fixes

- **A chatty MCP server no longer deadlocks** — stdio servers used a piped stderr with no reader; once the pipe buffer filled the child blocked on write and every call timed out (`Request timed out`, then `Connection closed`). stderr is now drained continuously, with bounded logging.
- **MCP connection attempts are bounded** — `initialize` and `tools/list` each have a deadline (the server's configured `timeout`, otherwise 30s), so a silent server fails fast with an explicit `timed out after Ns` error instead of hanging the handshake.
- **Failed MCP connections no longer leak transports** — the transport and process are closed when a connection attempt fails, so no orphan child stays around.
- **A dropped MCP connection is reported immediately** — a server that dies after connecting now flips to `error` (`Connection closed`) and its client is released, so tool calls fail at once (`is not connected`) instead of waiting for their timeout.
- **MCP tool calls honour the turn's abort signal** — Stop (and the idle watchdog) cancels the in-flight request instead of waiting for the tool timeout.
- **Messages no longer sit in the queue behind a stale "running" flag** — when a session is flagged running but no turn owns it, the flag is reset and the queued message starts; an unowned flag used to block every later message forever.
- **Stalled turns are aborted by an idle watchdog** — a turn that appends no event for 15 minutes (`agent.turnIdleTimeoutMs`) is aborted, the session is released and the queue drains. Turns waiting on the user (a question or a path confirmation) are excluded.
- **Plugin load failures no longer leave the server unusable** — importing a plugin entry module is reported as a plugin `error` diagnostic instead of an uncaught failure.

### Enhancements

- **Faster startup: the server listens before plugins finish loading** — plugin entry modules are imported concurrently, and plugin loading runs in the background while API and WebSocket requests are held until it settles. A slow plugin no longer delays the HTTP listener.
- **Provider clients are rebuilt after plugins load** — preset- and transport-adapter-backed providers are re-resolved once plugin presets/adapters are registered, so an adapter-backed provider never keeps a plain HTTP client.

## 3.0.2 - 2026-12-15

### Enhancements

- **Opening a third conversation while two are streaming no longer hangs** — the WebSocket broadcaster was rebuilding the whole session on every streamed token; it now reads the project id directly instead.
- **Much lower CPU during long conversations** — the parsed snapshot cache survives stream deltas, so a multi-MB session is no longer re-parsed on each token.
- **Sidebar session list loads ~900x faster on large databases** — recent prompts are read from an indexed table instead of parsing every session snapshot.
- **Snapshot messages are stored in their own table** — the snapshot row no longer embeds the whole conversation, shrinking what has to be parsed on load. Existing sessions keep working unchanged.
- **Fewer git subprocesses during bursts of session updates** — `git branch` + `git diff` are throttled per workdir instead of forked on every update.
- **Incremental conversation history in the agent loop** — each LLM round re-reads only events appended since the previous one.

### Bug Fixes

- **Conversations no longer get stuck "running" forever** — the WebSocket turn path never cleared `is_running`, so every later message was refused and the UI spun indefinitely. The flag is now reset when a turn ends.
- **A client no longer receives every session's events** — events are filtered to the session the tab is viewing, instead of serialising and sending all conversations to every open tab.
- **Deleting a session now releases all its memory** — the per-session caches (LLM clients, read files, dynamic-context flags, sub-agent state) were kept for the process lifetime.
- **Plugin shutdown hooks now run** — plugins can register `deactivate()`, which the host calls on shutdown; Laya's managed sidecar no longer leaks a process on every restart.
- **Plugin `dlopen` storm removed** — the SQLite constructor is resolved once per process.

## 3.0.1 - 2026-12-14

### Features

- **Plugin update checks from the UI** — a "Check for updates" button at the top of the installed plugins list probes every plugin at once (git HEAD vs `origin`, or the npm registry for npm-installed plugins) and reports how many updates are available.
- **Per-plugin Update button** — a plugin with a newer version shows a version badge and an Update button in its card, which reinstalls it from its own source.

### Bug Fixes

- **No more false "path access" alerts while staying in the workdir** — three causes fixed:
  - a quoted absolute path containing a space (every workspace lives under "Application Support") also produced a space-truncated prefix that looked like an escape;
  - `grep`/`rg`/`find` looking _for_ `.env`, `credentials.json` or `*.pem` were mistaken for reads of those files;
  - configuration values that merely look like paths (`--base=/app/`, `PREFIX=/usr/local`, template vars) were treated as operands.
- **Verifier and code reviewer only see the files the session wrote** — see the multi-repo plugin v1.2.1 release for the matching fix that shipped alongside.

## 3.0.0 - 2026-12-14

First release of the `@james_d_adams/openfox` fork: same features as the official
package, plus a distribution that keeps this fork updating itself.

### Features

- **Fork distribution on npm** — published as `@james_d_adams/openfox`, still exposing the `openfox` and `openfox-dev` executables, so existing commands keep working.
- **Configurable update source** — a new `openfoxDistribution` block in `package.json` names the npm package, the repository and the branch behind each update channel; the build bakes it in and no fork value lives in the sources.
- **Fork update channels** — `stable`, `pre-release` and `dev` now point at this fork's npm package and branches instead of the upstream ones.

### Enhancements

- **Install detection survives the built layout** — the updater walks past the `package.json` copied into `dist/` and finds the real install root, so a source checkout is recognised and updated with a git pull + build again.
- **Remote resolution by repository** — the git remote used for releases is the one pointing at this fork, whatever it is named and whether it uses ssh or https.
- **Agent prompt points at this repository** — the base prompt names this fork, so agents propose changes against the right project.

### Bug Fixes

- **Updates no longer silently reinstall the official package** — every channel installs `@james_d_adams/openfox`; an update can no longer downgrade a fork user to the upstream build.
- **Channel wording no longer claims "official releases"** on the stable channel.
- **Workflow shell steps receive the session environment** — `openfox ask` from a workflow shell step can reach the running server again.

## 2.0.163 - 2026-12-12

### Features

- **Scripts can ask the human a question** — call `openfox ask --question "…" [--option A --option B]` from a running script and the question opens the same choice card the AI uses, then the answer is printed on stdout.
- **Script questions render above the composer** — a banner shows the pending script question with its choice list, free-text box and Skip, without leaving the conversation feed.

### Enhancements

- **One question mechanism for agents and scripts** — script questions land in the same pending-question registry and answer endpoint as `ask_user`, so they behave identically.

## 2.0.162 - 2026-12-12

### Features

- **Scripts** — register reusable scripts with typed inputs, run them from the more-menu, and get the output echoed into the conversation.
- **Typed workflow parameters** — declare text, number, boolean and select parameters on a workflow and fill them in before launching a run.
- **Pannable workflow canvas** — drag the empty canvas with the left button to navigate large flows, zoom with the wheel, and drag cards, Start/Done pills or edges to reposition them.
- **Multi-select cards** — Cmd/Ctrl/Shift-click cards and move them together, with magnetic snapping and alignment guides.

### Enhancements

- **Auto-growing textareas** — description and prompt fields now expand with their content instead of scrolling.
- **Auto layout button** — reset every manually dragged card back to the computed layout in one click.
- **Proxy auto-detection** — optionally fall back to a direct connection when the proxy is not running.
- **MCP OAuth client name** — choose the name announced when registering with an OAuth-protected server.

### Bug Fixes

- **Workflow canvas can be navigated again** — dragging the empty canvas with the left button pans the view instead of doing nothing.

## 2.0.161 - 2026-10-05

### Features

- **Night mode for unattended runs** — a session-scoped toggle (off by default) auto-answers questions and auto-resolves path/shell/workspace confirmations, so the agent never blocks on a prompt.
- **Plugin message transforms** — plugins can rewrite the message list and system prompt before every LLM call.
- **Plugin-defined danger levels** — plugins can register custom danger levels that decide path access.
- **Plugin VCS integrations** — plugins can supply custom branch and diff providers.
- **Plugin update notifications** — get notified when plugins update, choose a check interval (1h/6h/24h/startup), and reinstall any plugin from its original source.
- **New plugin setting types** — repeatable `list` rows, live `status` badges, directory pickers, read-only and storage-backed fields, and buttons that open an external token page.
- **Richer declarative plugin UI** — toggle switches, checkboxes, textareas, icon and bare input styles, success/link button variants, footer nodes, clickable text, and coloured badges.
- **Live plugin panels** — panels can load content from a plugin RPC and auto-refresh.
- **New plugin activation hooks** — a `plugin.menu` slot turns a menu row into an action; plugins can open a settings tab or close the active panel.
- **More plugin UI slots** — composer top, project settings, provider modal, and stats.
- **RTK extracted into a plugin** — now ships with a gain dashboard.
- **Home page layout option** — show projects above recent sessions.
- **Compact danger level dropdown** — the danger level selector can render as a compact dropdown list.
- **More curated plugins** — Codebase Memory, Pareto Line, Multi-Repo, Community Hub, and more.

### Enhancements

- **Retry changes apply immediately** — editing retry patterns or the retry cap now takes effect on the next LLM round instead of the next turn.
- **No plugin settings layout shift** — plugin settings render instantly from an initial schema.
- **Richer plugin cards** — installed plugins now show their author, icon, and logo.
- **Merged model variants** — model lists collapse reasoning-effort variants into a single entry.
- **Reorganised session sidebar** — stats and criteria pinned to the top, git and dev server at the bottom.
- **Toasts above modals** — notification toasts now render above modals.
- **More icon aliases for plugins** — a wider set of icons is available to plugin UIs.

### Bug Fixes

- **Deleting or disconnecting a provider removes its accounts** — credentials created by a provider are now cleaned up with it.
- **Plugin proxy requests no longer hang** — proxy calls abort after 10 seconds instead of waiting forever.
- **Model names and context windows follow the catalog** — stale saved values no longer mask the catalog's display name or context window.

## 2.0.160 - 2026-09-26

### Features

- **run_command duration reporting** — tool results now include elapsed time, so you can see how long each command took.

### Enhancements

- **Stable tool results for prompt caching** — tool results are now byte-identical and locale-free across turns, so provider KV caches get reused.

### Bug Fixes

- **Interrupted commands no longer reported as failures** — interrupted shell commands now show as interrupted, derived from structured metadata instead of a text heuristic.
- **Collapsed thinking blocks without a duration stay visible** — they now render a clickable "Thought" chip instead of vanishing from the feed.

## 2.0.159 - 2026-09-24

### Bug Fixes

- **Context stats accurate after reload** — compacted sessions no longer show inflated compaction counts or zeroed token counts.

## 2.0.158 - 2026-09-24

### Bug Fixes

- **Context-drift reminders never truncate again** — full system-prompt diffs and tool schemas are now shown to the agent.

## 2.0.157 - 2026-09-23

### Features

- **Plugin logo support** — plugins can ship an icon or logo shown across the UI, including raw SVG markup.
- **Built-in provider logos** — Ollama, LM Studio, llama.cpp, vLLM, and Unsloth ship local logos used across pickers.
- **Custom provider logo** — set a logo URL when adding or editing a provider.
- **Auto-saving plugin settings** — toggles save instantly, with sections, grouped/dependent fields, and half-width layout.
- **Action buttons in plugin settings** — settings can include buttons that invoke a plugin RPC.
- **Model metadata popovers** — hover a model to see pricing and badges; plugins can color model names and add sublines.
- **Smarter declarative plugin UIs** — collapsible details sections, and inputs/selects can trigger plugin actions.
- **Plugin RPC context** — calls automatically carry modelId, providerId, fieldId, and value.
- **Pill button variant** — new pill-style button for plugin UIs.

### Enhancements

- **Provider logos in pickers** — provider and model pickers now show each provider's logo.
- **Richer plugin card descriptions** — plugin cards render formatted description text.
- **Sleeker progress bars** — declarative progress bars gain a position knob and cleaner design.
- **Table row separators** — declarative tables now show row separators.
- **Longer feed by default** — default max visible feed items raised from 100 to 300.
- **llm.completed hook enriched** — now includes the active provider ID.

### Bug Fixes

- **Display toggles respect defaults** — toggles without a saved value now use their configured default.
- **Accessible toggle switches** — toggles expose proper role and aria-pressed state.
- **Provider list refreshes** — provider list now updates after saving plugin settings.

## 2.0.156 - 2026-09-23

### Features

- **Cache-token attribution in session stats** — provider-reported cached and cache-write tokens now shown alongside token counts.
- **Event-derived stats rollup** — the stats API exposes compactions, retries, tool errors, and sub-agent activity.
- **New plugin hooks** — `context.compacted` and `retry.triggered` fire live from the session event stream.
- **Plugin iframe session context** — plugin panels receive `sessionId`, `projectId`, and `workdir` as query params.
- **Dynamic plugin badges** — badge RPC can drive state, live refresh intervals, and icon-only tone styling.
- **Workdir-scoped badges** — badge state is scoped per workdir, and sessions pass their workdir to plugins.
- **Dev-server lifecycle hooks** — plugins observe started/stopped events with reason and exit info.
- **Dev-server state hook** — `devserver.state.changed` reports state plus the inspect-proxy port.

### Enhancements

- **llm.completed hook enriched** — now includes total tokens and provider cache-token fields.
- **No stale badge flash** — dynamic badges stay hidden until the RPC value resolves.

## 2.0.155 - 2026-09-22

### Features

- **Skills join slash commands** — enabled skills appear in autocomplete, and skill folders load recursively with group labels.
- **Fullscreen slash command view** — a new Display setting opens the slash picker fullscreen.
- **Skills manager groups by folder** — collapsible folders, bulk enable toggles, and per-skill token estimates.
- **Thinking blocks collapse to a summary** — expanded reasoning shrinks to "Thought for Xs" with a live timer while streaming.
- **Option to skip git init on non-git projects** — new setting decides whether new projects get a git repository.
- **Custom VSCode remote prefix** — "Open in VSCode" links now respect a configurable remote prefix.
- **Plugin panels reach xl and full sizes** — provider badges and pricing from plugin metadata render in the provider selector.
- **Plugin secrets stay masked** — settings forms never show saved secret values in plaintext.

### Enhancements

- **Faster edit live previews** — LSP diagnostics coalesce during same-file edit bursts and preview payloads are deduped.
- **Feed virtualization on by default** — long sessions render faster with lazy scroll panes and bounded history.

### Bug Fixes

- **Full-history view shows no more gaps** — virtualization is off in readonly view, fixing placeholder jumps.
- **Provider chip keeps the model name visible** — truncation now shrinks the provider name first.

## 2.0.154 - 2026-09-21

### Features

- **Write/edit on unread files now fails fast** — the call aborts mid-stream once the path arrives, saving tokens on doomed payloads.

### Enhancements

- **Live tool call previews are now opt-in** — off by default; re-enable in Display settings.

## 2.0.153 - 2026-09-20

### Features

- **write_file and edit_file previews stream live** — the file content, edit context, and diff update with auto-scroll as the tool call runs.
- **New "Show live tool call previews" display setting** — opt out of streaming previews if you prefer.

### Enhancements

- **Forking a compacted session preserves prompt-cache hits** — only the latest context window is copied.
- **Fork errors from the server now surface** — instead of a generic failure message.

### Bug Fixes

- **Drift reminders land in the running sub-agent's window** — no longer cluttering the main session.
- **Sub-agent compactions now work** — post-compaction reasoning streams into the thinking block instead of visible content, and the parent context window is no longer rotated or inflated.

## 2.0.152 - 2026-09-20

### Features

- **Plugin buttons gain a ghost variant** — matches native header button styling and shows the text label when no icon is set.
- **Plugin icons accept SVG paths or raw markup** — icons also resolve dynamically by name from the built-in icon set, no whitelist needed.

### Enhancements

- **Sub-agent calls run sequentially by default** — several sub-agent calls in one batch no longer compete for context on local models; a new Advanced setting restores parallelism.

## 2.0.151 - 2026-09-19

### Features

- **Plugins render UI in app zones** — header, sidebar, session, composer, and settings now accept plugin content.
- **Zones can be hidden or replaced** — plugins override native content via hide/replace with replacement nodes.
- **Plugin settings tabs** — plugins can register their own tabs in the settings modal.
- **Per-agent session stats** — the stats modal now breaks down usage by agent and sub-agent.
- **Project search** — find projects by name in the project picker and open-project modal.
- **Branch search** — filter git branches as you type in the branch switcher.
- **Provider modal banners** — new banners point to OpenFox plugins and proxy settings.

### Enhancements

- **Plugin UI DSL extended** — new stack, card, callout, icon, input, select, and iframe nodes.
- **MCP toggles apply instantly** — server and tool enable/disable updates apply immediately in settings.
- **Stats split by reasoning effort** — model groups now separate reasoning-effort variants.
- **Longer sessions use less memory** — the live feed caps visible messages and tool streaming output.

### Bug Fixes

- **Pending confirmations auto-expand** — tool calls awaiting user confirmation now expand automatically.
- **Collapsed tool output survives reloads** — large collapsed outputs stay collapsed after reloading.
- **Search engine API keys persist** — keys no longer vanish on page reload.

## 2.0.150 - 2026-09-18

### Features

- **Plugin system** — install plugins from a curated registry, GitHub, npm, or a local folder.
- **Plugins extend OpenFox** — providers, tools, commands, skills, and custom workflow transitions.
- **Declarative plugin UI** — actions, badges, and panels in the header, composer, and sessions.
- **Plugin notifications** — a new header bell with dropdown center and toasts.
- **Plugin management tab** — enable, disable, reinstall, and uninstall plugins.

### Enhancements

- **Notifications moved to a header dropdown** — no more modal; clicking a notification marks it read.
- **Plugin actions consolidated into one header menu** — with a direct shortcut to plugin management.
- **Mobile menu gains nested submenus** — notifications and plugins now reachable from the hamburger menu.
- **Workflow setup step guards existing workspaces** — already-used workspaces can no longer be selected.

### Bug Fixes

- **Pre-upgrade passwords work again** — passwords stored before the encryption upgrade now verify correctly.
- **Tool-call timers survive reloads** — pending tool calls keep their elapsed-time display after reloading.
- **Notification bell styling fixed** — icon color matches the header and the unread badge no longer clips.

## 2.0.149 - 2026-09-15

### Features

- **Task attachments now readable by agents** — a new project_tasks get_attachment action returns image, text, and PDF attachments, with attachment metadata listed on task output.

### Enhancements

- **Retry pattern editor validates inline** — invalid regexes are flagged live as you type, and empty or invalid patterns are no longer saved.

### Bug Fixes

- **Empty retry patterns no longer loop every turn** — blank or invalid patterns are skipped server-side, so a stray empty pattern can't trigger infinite auto-retries.
- **MCP tools honor their per-tool timeout** — calls no longer cap at the 60s default, and timed-out requests are aborted in flight.

## 2.0.148 - 2026-09-14

### Bug Fixes

- **Sub-agent responses no longer truncate in long sessions** — sub-agent output is now budgeted against its own context instead of the parent session's, so plans and reviews run to completion even when the orchestrator session is huge.

## 2.0.147 - 2026-09-14

### Features

- **Parallel workflow steps** — run sub-agent and shell steps concurrently inside one workflow step, capped by max concurrency, with per-child output keys to branch on.
- **Parallel step editor** — build parallel steps in the workflow UI with a child list, per-child sub-agent/shell configuration, and slug-safe child ids.
- **Project dropdown on session rows** — switch projects, start sessions, or open tasks directly from the home session list.

### Enhancements

- **Agent steps honor per-agent model overrides** — workflow steps pinned to a specific model (e.g. builder on Qwen) now actually run on it, matching the existing sub-agent behavior.

### Bug Fixes

- **Background process logs stream live** — the log viewer shows new output as it arrives without reopening the panel.

## 2.0.146 - 2026-09-12

### Bug Fixes

- **Sidebar stats now cover the entire session** — AI time, speeds, and totals count every response across all context windows, including after compaction; stats load instantly from a server-computed headline, with the full response log available on demand.

## 2.0.145 - 2026-09-11

### Bug Fixes

- **run_command no longer hangs when a detached child outlives the shell** — `setsid`, `ssh -f`, and `&`-spawned children that keep the output pipes open no longer stall the tool call forever; the tool settles after a bounded 2s grace with the shell's real exit code (noting output may be incomplete), and timeouts or interrupts on an already-exited shell settle immediately.

## 2.0.144 - 2026-09-11

### Features

- **New criteria stream live in the feed** — criteria additions appear in the feed's criteria group as they are generated, no refresh needed.
- **Opt-in boot auto-continuation** — sessions interrupted by a restart resume automatically on the next launch.

### Bug Fixes

- **Installed version detected on localized CLIs** — the version is now parsed correctly even when the CLI outputs French or another language.

## 2.0.143 - 2026-09-10

### Features

- **Unsloth Studio added as a supported provider** — pick it from the engine list in the provider modal; its local URL and name are pre-filled and models are fetched like any other OpenAI-compatible backend.

### Enhancements

- **Provider engine cards no longer truncate** — cards now wrap onto multiple rows on narrow windows instead of clipping their labels, and the provider modal is wider to fit.

### Bug Fixes

- **Engine quick-pick buttons overwrite stale values** — clicking a second local port card now replaces the previously pre-filled URL and name instead of keeping the first card's values.
- **Workflow sub-agent steps now honor per-provider model overrides** — the configured override model was silently ignored during workflow sub-agent execution, falling back to the parent's LLM client.
- **Ordered lists after a paragraph render as lists again** — a numbered list following a paragraph is no longer flattened into inline text, and the numbering is preserved.

## 2.0.142 - 2026-09-09

### Features

- **Schedule tasks, one-off or recurring** — pick a date and time, or repeat daily, weekly, monthly, or yearly; due tasks fire automatically and float to the top of To Do with a countdown badge

### Enhancements

- **Homepage and counts stay fresh** — recent sessions, sidebar, and search reorder live as messages arrive, and message counts now include assistant messages

### Bug Fixes

- **Fullscreen mobile composer is now opt-in** — a Display setting (off by default) keeps the conversation visible while typing
- **Mobile send works on the first tap** — send, pause, stop, and the more menu no longer need a double press while the keyboard is up
- **Session message counts no longer double-count on reconnect** — re-delivered chat events are deduplicated

## 2.0.141 - 2026-09-09

### Enhancements

- **Homepage lists your 20 most recent sessions** — flat across all projects, sorted by last activity, with live status dots and links that open in a new tab; running sessions stay pinned so active work never drops off.
- **Projects section decluttered** — cards now sort starred-first and hold no sessions; tasks and new-session actions stay one click away.
- **Send and pause stay reachable on mobile** — the send, pause, and stop buttons now show while the agent is running instead of hiding.

### Bug Fixes

- **Git --no-verify confirmation can no longer be skipped** — a semicolon, pipe, or `&&` inside a quoted commit message used to orphan the flag and silently bypass the confirmation; detection is now quote-aware.
- **Live task-board sync reaches every window** — task updates are now broadcast to all windows, so boards without an active session no longer go stale.
- **MCP servers connect once the HTTP server is listening** — OpenFox's self-referencing MCP entry no longer races startup and lands in a permanent error state.

## 2.0.140 - 2026-09-08

### Features

- **Authenticated Ollama proxies** — Ollama behind OpenWebUI or any Bearer-auth proxy now works when an API key is configured

### Enhancements

- **Refined mobile interface** — composer expands full-height with the keyboard, send/stop become icon pills, and the footer rebalances (agent + danger on top, MCP + model below)
- **Model names truncate on narrow screens** — no more overflowing the composer

### Bug Fixes

- **MCP dropdown stays in view** — opens as a centered modal on touch and left-aligns on narrow windows instead of overflowing
- **iOS no longer auto-zooms into the composer** — input fields keep a comfortable size on focus
- **opencode.ai providers work reliably** — chain-of-thought is no longer echoed into assistant history (fixing HTTP 400 on multi-turn thinking requests), and stable x-opencode-session headers restore prompt caching

## 2.0.139 - 2026-09-06

### Features

- **Caveman thinking mode** — opt-in setting that compresses the agent's reasoning into terse fragments to cut thinking tokens

### Enhancements

- **Pause-in-progress is now obvious** — pulsing pause button while waiting, cancel cross on hover, height matched to Send

## 2.0.138 - 2026-09-06

### Features

- **Pause button** — pause the next LLM request without aborting the in-flight turn
- **Resume a paused run from the chat input** — session status shows Pausing…/Paused

### Bug Fixes

- **Dangerous mode applies immediately** — switching auto-approves every pending path confirmation
- **Allow Everything clears the whole batch** — sibling tool calls continue without re-prompting

## 2.0.137 - 2026-09-03

### Bug Fixes

- **Image descriptions survive reloads** — vision details no longer drop from tool results after a page reload

## 2.0.136 - 2026-09-02

### Features

- **Model favorites** — heart-toggle any model and pin a Favorites section at the top of the model selector
- **Model selector display settings** — full-height sizing, and start with providers or favorites collapsed
- **Describe-image tool for non-vision models** — delegates image questions to a vision-capable fallback
- **Sync button in the provider editor** — refetch the model catalog without losing current selections

### Enhancements

- **Hover tooltips for truncated tool-call labels** — reveal the full path or command
- **Compact provider auth badge** — the Connected/Connect button is smaller and better aligned

### Bug Fixes

- **Localized modal footer buttons** — Cancel/Save now translate to French
- **Tool schemas work with strict providers** — Vertex AI, Antigravity, and Gemini no longer reject tool calls
- **New sessions inherit project MCP overrides** — forked sessions keep the parent's MCP state too
- **No more duplicate models after a sync** — merged model families and selections survive a catalog refresh
- **Deleting a provider cleans up its sessions** — no dead provider pins, wrong context windows, or auto-compaction
- **Ollama vision images work again** — content arrays are converted to Ollama's native format
- **grep patterns no longer trigger path confirmations** — only real file operands are checked
- **Quoted paths can't sneak past path security** — nested quotes are now detected
- **DeepSeek reasoning preserved** — chain-of-thought is echoed under reasoning_content instead of being dropped
- **Per-model reasoning efforts accepted** — validation now honors each model's modes and effort lists

## 2.0.135 - 2026-09-01

### Features

- **Export and import sessions** — save a session to a JSON file and restore it elsewhere, preserving its cached layout

### Enhancements

- **Fuller mobile header navigation** — the project and session dropdowns from desktop now appear on mobile, with a Home shortcut back to the project list
- **Shorter French UI labels** — history, stop, and related controls use more concise wording

### Bug Fixes

- **Live turn stats stay visible** — they no longer disappear while the assistant waits for your input
- **Header dropdown closes on middle-click** — navigating via a link's middle-click now dismisses the menu
- **Dev server status loads at startup** — the header no longer shows “Aucune config” until the popover is opened
- **Missing French labels translated** — “No matches” and “Task Completed” now render in French

## 2.0.134 - 2026-08-31

### Features

- **Interface language setting** — pick Automatic, English, or French to localize the web UI, server messages, and CLI
- **Agent language setting** — the agent replies in your chosen language via injected instructions
- **Create projects without git** — git init is skipped when git is missing, so git-less codebases work out of the box

### Enhancements

- **Full error on LLM failures** — an (i) button on failed bubbles and retry pills opens a modal with the details

## 2.0.133 - 2026-08-30

### Features

- **Edit providers straight from model selectors** — a pencil button on each provider group header opens the editor without digging through settings
- **Sub-agents can load skills** — explorer, verifier, and code reviewer now use the load_skill tool

### Enhancements

- **Smoother workflow completion nudge** — when a step's transition condition is already satisfied, the agent gets a short "call step_done" reminder instead of the verbose prompt
- **Faster settings and config loading** — shared caching dedupes and single-flights resource requests

### Bug Fixes

- **Stale blocked-workflow message cleared** — starting a plain chat turn no longer leaves a "retry to continue" step message behind
- **Workflow template-variable suggestions load again** — the editor no longer hits a 404
- **Duplicate and Customize creates a real copy** — no longer overwrites the original command
- **No more 401s on the login page** — settings requests no longer fire before sign-in

## 2.0.132 - 2026-08-28

### Enhancements

- **Deterministic workspace commit-and-push flow** — landing workspace changes is now an unconditional recipe: push a temp branch, merge back into the original repo, then delete the workspace and push to the remote

### Bug Fixes

- **OpenCode Go models work on unset backends** — gpt-5.6-luna, grok-4.6 and muse-spark route to the Responses API even when the provider backend is unknown, instead of being rejected with HTTP 400
- **Agent now calls newly added tools** — drift reminders explicitly tell the agent that fresh MCP tools are callable like any other tool

## 2.0.131 - 2026-08-28

### Enhancements

- **Tool-change reminders embed full schemas** — added and changed tools carry their exact JSON definition, so no rebase is needed to act on them
- **Rebase system prompt shows a pending badge** — a "changes" indicator lights up the rebase action whenever drift awaits your approval

### Bug Fixes

- **Tool changes no longer wipe the prefix cache** — deep context caching survives releases and restarts, so 400k-token sessions skip the full re-prefill
- **No spurious prompt-diff checks after restart** — only a tool change no longer trips the prompt drift detector

## 2.0.130 - 2026-08-28

### Features

- **Drive OpenFox sessions from any MCP client** — a built-in MCP server exposes `openfox_*` tools to run agents, manage sessions and workflows, plus an `openfox mcp` command that prints a paste-ready client config
- **Merge multi-mode model variants into a single model** — OmniRoute-style families (`*-low/-medium/-high`) collapse into one model with mode chips, mapped to the right provider ID per effort
- **Agent sees tool and prompt changes instantly** — system-reminder diffs are injected at the point of contention mid-session
- **Header icons collapse into a mobile menu** — cleaner navigation on small screens
- **New plugin registry entries** — openfox-openrouter-free and openfox-opencode-free

### Enhancements

- **Full reasoning-effort control on OpenAI gpt-5** — tools and effort work together via the Responses API, no more forced "none"
- **Vision-capable models get an eye indicator** — auto-detected from the backend and shown across the model lists
- **MCP tool changes previewed in the system prompt** — the preview lists exactly which tools were added/removed
- **OAuth authorize completes instantly in the UI** — the callback tab notifies the app via BroadcastChannel, no paste-back needed

### Bug Fixes

- **OpenAI provider no longer fails LLM calls** — gpt-5.x uses max_completion_tokens, thinking no longer sends chat_template_kwargs, and api.openai.com/anthropic.com providers auto-detect their backend without a re-save
- **OpenCode Go Responses-API models now work** — gpt-5.6-luna, grok-4.6 and muse-spark route to /v1/responses instead of the rejecting chat endpoint
- **Responses routing is backend-aware** — vLLM, Ollama and friends never hit /v1/responses
- **Session list no longer shrinks after delete/rename/favorite** — reloads are scoped to the active project
- **Session history defaults to a 300-message limit** — fresh installs no longer send unlimited history; explicit 0 stays opt-in unlimited
- **Logout actually logs out** — clears the token, closes the WebSocket and stops auto-reconnect
- **MCP OAuth reconnects no longer clobber pending authorizations** — background probes use in-memory state; stale client registrations are auto-detected and cleared
- **MCP server list refreshes reliably in the UI** — the tools tab updates immediately after server changes
- **Sub-agent window no longer shows the main session's compaction badge** — and no longer overlaps on narrow panes
- **No more false path confirmations from heredoc bodies** — path extraction ignores heredocs
- **Removed fake provider-defaults fields** — dead thinking/non-thinking params are gone, pointing to the real per-model settings
- **Merged mode-chip models survive catalog refresh** — no re-expanding after a re-fetch

## 2.0.129 - 2026-08-25

### Features

- **Live AI stats in the right sidebar** — time, prefill and generation speed update live while a turn runs

### Bug Fixes

- **Strict providers no longer reject requests** — `top_p` is omitted from the request when unset instead of sent as undefined
- **project_tasks tool works on strict providers** — the attachments schema now includes the required items field

## 2.0.128 - 2026-08-24

### Enhancements

- **Qwen3.8 defaults match its model card** — temperature 1.0, top_p 0.95, top_k 20, and vision support
- **Qwen3.8's default output budget is now 50k** — up from 16k, clamped to the context window

### Bug Fixes

- **"Time since last prompt" hidden in terminal states** — no counter on completed or blocked sessions

## 2.0.127 - 2026-08-22

### Features

- **Reorder providers with drag & drop or arrows** — Manage Providers list gains drag handles and arrows
- **Workspace switch reminders include a commit recipe** — the exact git commands to commit and push

### Enhancements

- **Chat feed keeps a minimum width** — sidebars collapse left-first on narrow windows
- **Manage providers opens in a modal** — no longer buried in the onboarding wizard
- **Starring a model selects it** — the model picker now selects a starred model for the session

## 2.0.126 - 2026-08-21

### Bug Fixes

- **Numeric criterion ids are no longer rejected** — session_metadata now accepts number-form ids (e.g. 0) for add, update, and remove, so agents can mark criteria complete reliably
- **Auto-generated metadata ids start at 1** — criteria, todos, and review findings now get sequential ids from 1 instead of 0

## 2.0.125 - 2026-08-21

### Features

- **xAI Grok (SuperGrok) plugin** — new curated plugin logs in with your X (xAI) SuperGrok subscription via OAuth, no API key needed

### Enhancements

- **Small-context models are flagged** — the model picker and edit-model modal warn when a model's context window sits under 16k tokens

### Bug Fixes

- **llama.cpp now honors the reasoning effort** — the chosen level reaches the model (it was silently ignored); 'none' turns thinking off
- **Symlinked project folders show up in discovery** — directory browser, workspace and plugin listings now include symlinked directories
- **Ollama requests are fixed end to end** — the native /api/chat endpoint uses the model's full context window so prompts are no longer truncated, unsupported params are dropped, and multi-turn tool calls work again
- **Thinking mode follows the resolved reasoning effort** — session and sub-agent thinking is no longer force-enabled

## 2.0.124 - 2026-08-19

### Enhancements

- **project_tasks list paginates** — capped at 10 results (25 max) to keep agent context lean
- **Pinned effort chips light up for any model** — the selector highlights a model's pinned effort even when it isn't the active pick

### Bug Fixes

- **Reasoning effort options come from a curated catalog** — endpoint probing that collapsed or misdetected levels is gone
- **Qwen effort presets corrected** — qwen3.8 offers none/low/medium/xhigh (default xhigh), qwen3.5/3.6 offer none/high
- **maxTokens budget accounts for tool results** — tool-result tokens are subtracted so large outputs no longer overstate the budget
- **Context-overflow retries halve maxTokens** — retry immediately with a halved budget instead of a doomed backoff retry
- **`..` paths respect shell cd state** — relative traversals no longer trigger false outside-sandbox confirmations
- **Division expressions no longer flagged as paths** — 'length / 4' no longer trips the root-path safety check

## 2.0.123 - 2026-08-18

### Features

- **Reasoning effort is now a first-class citizen** — switch it per model from the model selector, with curated presets you can customize or override raw; pin it in agent overrides; see it as model:effort in message headers, turn stats and the selector; and have your picks stick as the model's default for future sessions
- **Switching reasoning effort mid-run may invalidate your cache!** — the model selector asks first, so you can keep the current effort or apply the new one

### Enhancements

- **Task prompt auto-resizes** — save with Ctrl/Cmd+Enter, newlines via Enter/Shift+Enter, spellcheck off

## 2.0.122 - 2026-08-16

### Features

- **Live "time since your last prompt" counter** — the status bar ticks every second while the agent works
- **Right-click a message for its timestamp** — sent/received time in 24h format (2026/08/16 14:44)

### Enhancements

- **Task moves and gate fills need your approval** — the agent no longer advances the board on its own
- **Status label is cleaner** — dropped the redundant phase suffix (it was always "Plan" outside workflows)

## 2.0.121 - 2026-08-16

### Features

- **New "Reset to default" action in the model selector** — undoes your manual model pick so the agent's own model or the global default applies again

### Enhancements

- **Clearer workflow nudge** — builders are told to mark fixed criteria completed, not verified

### Bug Fixes

- **Manual model pick is sticky** — switching agents or modes no longer overwrites your chosen model
- **Agent overrides survive model picks** — picking a model no longer deletes the agent's saved override
- **Sub-agents without overrides use the session model** — no longer inherit the parent agent's client
- **Prefill speed stats are cache-aware** — cached tokens are no longer counted as freshly processed
- **Compaction now counts as a prefill cache miss** — no longer reports zero tokens processed
- **Code review sees the raw diff again** — no longer re-verifies criteria from verifier notes

## 2.0.120 - 2026-08-15

### Bug Fixes

- **DeepSeek default temperature matches the model card** — DeepSeek models now sample at 1.0 by default instead of 0.6
- **Max tokens follow the session's model** — clamping and truncation retry budgets now use the active model's context window, not a global default
- **Truncation retries no longer send negative max_tokens** — retry budget is floored at 256 tokens, preventing HTTP 400 errors

## 2.0.119 - 2026-08-14

### Features

- **Per-model sampling controls** — pick which sampling parameters each backend receives, per model
- **Read-only session status** — lightweight API and widget expose live state for external integrations

### Enhancements

- **Reviewer gets the full picture** — code reviews now factor in intended scope, verifier notes, and changed files
- **No surprise navigation on In Progress** — moving a task keeps your place; open it via the card link
- **Task editor shortcuts inverted** — Enter inserts a newline, Shift+Enter saves

### Bug Fixes

- **New-task autocomplete fixed** — slash/@ suggestions are no longer clipped and load on cold start
- **Long chats safer against rejection** — max_tokens now keeps 2048 tokens of headroom
- **Split panes keep dev state separate** — server status, logs, and config no longer bleed between workdirs
- **ask_user prompts render as markdown** — no more raw text walls
- **Submodule changes appear in the diff preview**
- **Auto-config spots rejected reasoning** — providers that refuse it no longer receive reasoning history
- **LM Studio context windows set by auto-config** — no longer left at zero
- **No phantom password prompt** — the login modal no longer flashes while connecting
- **Silent streams end their turn** — idle LLM connections time out cleanly instead of hanging
- **Null token usage no longer crashes sessions**

## 2.0.118 - 2026-08-12

### Features

- **LLM failures retry automatically** — chat, workflow steps, and sub-agents back off and retry, with a live countdown and "Retry now" to skip the wait
- **Searchable new-session modal in split view** — live case-insensitive project search with autofocus, arrow-key navigation, Enter to select, Esc to dismiss

### Enhancements

- **LLM retries recover smoothly** — partial replies continue where they left off, provider switches apply on the next attempt, and failed calls leave no ghost messages

### Bug Fixes

- **Paused workflow steps no longer vanish** — the choose-workspace pause survives late session refreshes
- **Composer no longer jumps while typing** — the input stays put on every keystroke

## 2.0.117 - 2026-08-12

### Features

- **New-session picker in split view** — pick any project, create a session, and open it as a pane
- **Project dropdown in split panes** — open the folder, manage tasks, or edit settings straight from a pane header

### Enhancements

- **Live session list in split view** — the control panel refreshes automatically and on tab focus
- **Breadcrumb modal titles** — Tasks and Project Settings now read "project › action"

### Bug Fixes

- **Tail smartness off for chained commands** — `&&`/`||` chains are no longer misread as piped output
- **Queued messages survive sub-agent runs** — no longer drained into a sub-agent context mid-run
- **Composer stays compact on narrow layouts** — and re-sizes when the pane width changes
- **Split-view actions target the owning pane** — launch, resume, retry, compact, and exit stay in their pane
- **Path confirmations land in the right pane** — allow/deny prompts appear instantly where they were asked
- **Each split pane shows its own workspace** — branch, git diff, and context no longer bleed between panes
- **Adding a split pane mid-stream no longer crashes** — the "maximum update depth" blank-screen error is gone
- **Project-scoped agents in the default agent list** — grouped by Project, User, and Built-in
- **Saving a new agent no longer hangs** — the settings modal no longer sticks on "saving"

## 2.0.116 - 2026-08-11

### Features

- **Split view for multiple sessions** — run independent sessions side-by-side in one window, each with its own feed, sidebar, and responsive layout
- **Workflow steps retry automatically** — LLM-failed steps retry with escalating backoff and a clean history
- **Changelog trimmed to your upgrade path** — release notes only show what changed since the version you last ran

### Enhancements

- **Bigger default response limit** — max response tokens raised from 4096 to 16384
- **Header task badge tracks running work** — only actively running tasks count toward the green badge

### Bug Fixes

- **False path confirmations eliminated** — sed/awk/perl/ruby regex expressions no longer trip the file-access guard
- **Sandbox escapes now flagged** — bare-root paths and dot-dot traversal outside the workdir are caught
- **Context size survives failed calls** — a failed LLM query keeps the last known context size
- **System-prompt warning scoped per pane** — the "prompt changed" banner only shows in the session that changed
- **Setup workspace step stays scoped** — the workflow's first step only creates the workspace, no premature implementation
- **Dependency vulnerabilities patched** — npm audit reports zero known issues

## 2.0.115 - 2026-08-11

### Features

- **Built-in Mark Task as Done command** — a bundled command that guides agents through completing a task
- **Per-project default agent for new sessions** — choose the agent fresh chats start with in Project Settings

### Enhancements

- **Task board output renders as a kanban board** — project_tasks tool results show in the chat feed with columns, running/queued badges, and gate chips
- **New custom agents default to top-level type** — instead of being created as sub-agents

### Bug Fixes

- **Partial thinking resumes cleanly on strict APIs** — content-less assistant messages now carry a space instead of null, clearing the "content or tool_calls must be set" 400
- **Workspace edits honor reads from the original clone** — the write/edit guard no longer rejects after browsing files in the base workspace
- **.openfox/ content resolves from the project root** — skills, commands, agents, and workflows scope to the session's project wherever it lives
- **Custom agents save beside their project** — not the server directory
- **session_metadata reads render real output** — the feed shows actual entries instead of a placeholder
- **Task sessions get auto-generated names** — and Open session links to a real session

## 2.0.114 - 2026-08-10

### Features

- **Project-scoped task board**
  - Every idea, bug, or chore gets a home — a clean To Do / In Progress / Done board right inside your project, with search and drag-and-drop
  - Run tasks in parallel or leave them queued — the next one starts automatically when a slot frees, and you get a nudge linking to its session
  - One click turns a card into a focused working session — the agent already knows the task and what's expected
  - Define your own "definition of done" — a task needs the required evidence before it can move to Done
  - Agents work the board just like you — picking up, working on, and completing tasks, with every move visible and reversible
  - A fresh chat offers your next open task — start it with one click from the empty feed
  - Creating a task feels like chatting — same composer, slash commands, attachments, and agent/model selection

### Enhancements

- **Workflow sub-group slices can escape** — tagged transitions let a slice loop across groups (verify → build → verify → done) while untagged edges stay clamped

### Bug Fixes

- **Wheel-up scrolling reliably stops auto-scroll** — scrolling up while streaming detaches the feed; deliberate scrolls down still re-attach
- **Dev-server inspect proxy survives high ports** — the port scan is clamped below 65536 so proxies above port 64535 start cleanly

## 2.0.113 - 2026-08-07

### Features

- **⚠️ Heads-up: Build & Verify now asks where to work** — the workflow prompts for a workspace before running and can auto-create one, replacing the previous silent default
- **Pin favorite sessions to the top** — star any session to keep it at the top of the sidebar and session picker
- **Sidebars are resizable** — drag to resize the session and project rails; widths reset on page refresh
- **Built-in workflow authoring skill** — agents can load the canonical spec to write compliant workflows

### Enhancements

- **Editable attachments when editing a message** — attachments show with remove buttons and persist on resend
- **Launch command pinned in the log viewer** — background processes show their start command and cwd at the top

### Bug Fixes

- **Same-name workflows can coexist** — built-in, global, and project workflows share IDs without colliding, each tagged and separately editable
- **Native context menu over links** — right-clicking a link opens the browser menu instead of the custom one
- **Auto-scroll rearmed after replay** — replaying or edit-resending a message resumes live scrolling on streamed output
- **No stray empty workspace.json** — unrelated settings saves no longer drop an empty config file into `.openfox/`
- **Inputs behave on touch devices** — fields no longer steal focus and pop the soft keyboard on phones and tablets
- **OpenCode Go model catalog fixed** — models now load from the correct `/zen/go/v1` endpoint
- **Windows paths and root checks fixed** — backslash workspace paths are detected again, bare drive roots are rejected, casing changes no longer warn falsely, and the root save flag can't get stuck
- **Token budget counts output accurately** — context-size tracking includes prompt plus completion, preventing spurious context-length errors
- **Unknown slash commands sent as text** — a `/`-input that isn't a command sends as a normal message instead of vanishing
- **Slash commands honor their agent mode** — launching a command now applies the agent mode configured for it

## 2.0.112 - 2026-08-03

### Bug Fixes

- **Updates install again** — the postinstall script is now bundled with the release, so `openfox update` no longer fails halfway with a missing file

## 2.0.111 - 2026-08-03

### Enhancements

- **OAuth login for MCP servers** — servers that require OAuth authorization now connect through a browser-based login flow instead of failing
- **Manual model entry in the provider setup** — if a provider exposes no model list, type the model name directly instead of hitting a dead-end "No models found"
- **You choose when to restart after an update** — updates download first and restart on your OK; service installs can opt into automatic restart
- **Homepage loads faster** — the session list shows the five most recent per project up front and fills in the rest lazily
- **Leaner session storage** — finished tool-call streaming buffers are dropped from snapshots and stale backups auto-prune after 10 days

### Bug Fixes

- **Tool calls no longer misread as interrupted** — an output that merely contains the interrupt marker text now shows as successful
- **Multi-statement shell commands keep their tails** — output is no longer cut at the first line for compound commands
- **Windows paths shorten to names again** — workspace and file names show their basename instead of the full path
- **Auto-compaction honors configured thresholds** — the internal cap is raised from 85%, so thresholds up to 95% work as set
- **Windows path-safety gaps closed** — dangerous commands outside the workdir are confirmed again in edge cases, including under Git Bash
- **Choice options survive reloads** — structured choices stay stable across page refreshes

## 2.0.110 - 2026-08-02

### Bug Fixes

- **No more phantom gaps below streamed messages** — content-visibility containment only applies when feed virtualization is on, so messages render at their natural height
- **"View full history" button restored on trimmed sessions** — the chat now trusts the server-reported hidden message count instead of guessing
- **Fresh sessions pin to the bottom again** — a stray early scroll event no longer disables auto-scroll and strands the feed at the top

## 2.0.109 - 2026-08-02

### Enhancements

- **Feed virtualization is opt-in** — a "Virtualize long feeds" display setting mounts only recent messages on very long sessions

### Bug Fixes

- **No more stranded history when scrolling up** — the experimental virtualized feed is off by default, so older messages render as before
- **Git `-n` respected for non-commit subcommands** — only commit/amend treat `-n` as no-verify

## 2.0.108 - 2026-08-02

### Features

- **New performance settings for long sessions** — use native scrollbars in tool calls and code blocks, auto-collapse large tool call outputs, and defer code highlighting while streaming, all off by default

### Enhancements

- **Long chats virtualize** — only recent messages render; older ones load in batches as you scroll up
- **Sessions load faster** — data is prefetched at boot and served from a server-side snapshot cache
- **Streaming renders once per frame** — incoming deltas coalesce into a single render for smoother output
- **Rendered markdown is cached** — repeat renders skip re-parsing, and plain or oversized code blocks skip syntax highlighting
- **Finished tool call outputs trimmed to the last 1MB** — keeps session snapshots lean so long sessions load faster

### Bug Fixes

- **Feed no longer snaps back to bottom** — scrolling up during streaming now disables auto-scroll instantly for good
- **Workflows no longer blocked by a mismatched branch** — the execution-context gate is gone
- **New workspaces inherit the session's branch** — no longer forking from the clone's default branch
- **Aborted mid-thinking content is preserved** — carried into the next LLM call when reasoning echo is enabled

## 2.0.107 - 2026-08-02

### Bug Fixes

- **npm install works again** — installing openfox no longer fails because the postinstall tried to build web deps inside the published package; that only happens in source checkouts now.

## 2.0.106 - 2026-08-02

### Features

- **Workflow choice steps** — user picks a fork and the run diverges down its own independent branch.
- **Wrong-branch write protection** — Build & Verify won't run when session and actual git branches diverge.

### Enhancements

- **Vision fallback API key** — hosted OpenAI-compatible vision backends now accept an API key.
- **RTK pairing warning** — settings warn when RTK auto-rewrite is paired with cmd/PowerShell on Windows.
- **'What to test' tutorial** — the built-in Build & Verify workflow's last step summarizes it.
- **Planner stops asking to switch to build** — it waits for the mode reminder instead of a moot yes/no.
- **Clear-all confirmation stays visible** — no longer hidden below the fold in the criteria editor.

### Bug Fixes

- **run_command output auto-scroll restored** — streaming output follows the tail while the command runs.
- **Per-project workflows** — follow the active project and show up in the launcher per project.
- **Workspace switch keeps the prompt cache** — new workspace arrives via system reminder instead.
- **Project skills load from the session dir** — no longer read from the server's working directory.
- **Windows reliability fixes** — folder opening, workspace deletion, file search, and permission checks.
- **Custom command deletion fixed** — overriding commands can be deleted again.
- **sshpass/nix-wrapped commands detected** — remote execution is recognized and confirmed properly.

## 2.0.105 - 2026-08-01

### Features

- **Keyboard scroll control** — arrow and page keys now steer auto-scroll: scrolling up detaches instantly, scrolling down snaps back on near the bottom.

### Enhancements

- **Magnetic scrollbar handle** — dragging the scrollbar disables auto-scroll instantly and snaps it back on when you release near the end of the track.
- **Sharper vision-fallback descriptions** — image descriptions now arrive in a clear delimited block, prompted to capture verbatim text and tables.

### Bug Fixes

- **Auto-scroll no longer detaches mid-stream** — following now holds steady through slow or bursty output, with no more random let-go.
- **Provider/model switch now rebinds the LLM client** — switching no longer reuses the previous provider's connection.

## 2.0.104 - 2026-07-31

### Features

- **Terminal font is now configurable** — pick any installed monospace font from a live-updating dropdown in Display settings. The preview updates instantly as you browse.

### Enhancements

- **Scrollbars!** — we've tamed this mystical beast by implementing a consistent scrollbar across all platforms. Upside: they're now themed accordingly, look good, and scrolling up (by dragging the scrollbar itself or with the mouse wheel) now escapes auto-scroll naturally — no more pull-backs! Downside: you might occasionally see an out-of-sync scrollbar for a brief moment, but hey, it's hard to get that perfect.

### Bug Fixes

- **Model name now appears in agent system prompts** — the `Model:` line in the Environment section was silently dropped when the caching layer was introduced. Agents once again know what model they're running on.
- **Settings modal no longer overflows on short viewports** — removed a hard-coded minHeight that pushed content past the bottom edge on constrained screens.
- **Auto-scroll no longer fights itself** — programmatic scrolls from the auto-scroll feature are RAF-guarded so they don't trigger the scroll event listener and deactivate themselves.

## 2.0.103 - 2026-07-30

### Bug Fixes

- **LSP server crashes no longer freeze write_file/edit_file** — rapid process deaths during startup (e.g., rust-analyzer missing on macOS) are now caught early, letting the tool complete normally.
- **Hung LSP servers time out after 5 seconds** — the initialize handshake now has a timeout, preventing a non-responsive server from blocking the agent loop.

## 2.0.102 - 2026-07-29

### Features

- **Assign any agent a specific model override** — each agent can now be assigned a provider+model that kicks in when that agent is selected, overriding the session or global model.
- **Control MCP tool access per agent** — choose All, None, or pick individual MCP tools for each agent with a three-state permission selector.

### Enhancements

- **Browser skill updated to @playwright/cli v1.1.0** — the browser-control skill now references the official Playwright CLI package.

### Bug Fixes

- **Workflow step_done nudge fires on every iteration after resume** — when a resumed workflow loops back, the step_done reminder is now injected on every subsequent turn, not just the first.
- **Systemd service works in headless/SSH environments** — dropped the dependency on `graphical-session.target` so the service installs and runs without a desktop session. Auto-detects headless mode, with `--headless`/`--desktop` flags for explicit control.
- **Project agents appear in the mode switcher dropdown** — project-scoped custom agents are now listed alongside built-in and global agents.
- **Project-scoped items save to the correct directory** — fixes items being written to the wrong project root when saving to `.openfox/`.

## 2.0.101 - 2026-07-28

### Features

- **Editable step names in workflow editor** — each workflow step now has a customizable Name field instead of being locked to the agent or sub-agent name.

### Enhancements

- **First workflow step renamed to "Implement"** — the build step now clearly communicates its purpose instead of the generic "Builder" label.

### Bug Fixes

- **Add-criteria command no longer forces planner mode** — launching the command keeps your current agent instead of switching to planner.
- **Workflow button shows regardless of current agent** — the Build & Verify button appears whenever pending criteria exist, not only in planner mode.
- **Workflow button only shows for pending criteria** — completed, passed, or failed criteria no longer keep the button visible.

## 2.0.100 - 2026-07-28

### Features

- **LSP servers notified on file save** — OpenFox now sends `textDocument/didSave` to language servers after write operations, enabling save-triggered linting and compilation.

### Enhancements

- **Rust users see setup hint for rust-analyzer** — if `rust-analyzer` is not installed, OpenFox now suggests `rustup component add rust-analyzer`.

### Bug Fixes

- **LSP diagnostics no longer miss late-arriving waves** — rust-analyzer sends clear → own analysis → rustc flycheck in rapid succession. A 400ms debounce now captures all waves instead of only the first.
- **Pyright LSP diagnostics work correctly** — removed `rootPath` and `workspaceFolders` from initialization parameters, which caused pyright to refuse diagnostics or switch to pull mode.
- **Stale LSP diagnostics cleared on file reopen** — reopening a file now fetches fresh diagnostics instead of returning cached stale ones.

## 2.0.99 - 2026-07-27

### Bug Fixes

- **Workflow progress no longer shows another session's state** — execution events from background sessions no longer corrupt the active workflow display.

## 2.0.98 - 2026-07-27

### Enhancements

- **Per-provider toggle to strip reasoning from messages** — a new "Send reasoning in messages" checkbox in the provider defaults panel (gear icon on step 2) lets you disable sending reasoning/thinking content to providers like Mistral that reject the field.

## 2.0.97 - 2026-07-27

### Enhancements

- **"esc to interrupt" hint hidden on mobile** — the keyboard shortcut hint no longer clutters the UI on small screens where keyboard shortcuts don't apply.

### Bug Fixes

- **Mistral structured content blocks now render correctly** — models with `reasoning_effort` (like `mistral-small-2603`) previously showed `[object Object]` for every streaming chunk. Text and thinking content are now properly extracted and displayed.

## 2.0.96 - 2026-07-26

### Features

- **Remote SSH/SCP/SFTP/MOSH commands are visually distinguished** — tool calls running remote commands show a purple frame and a "REMOTE · SSH" badge, making it easy to spot remote execution at a glance.
- **Open project folder in OS file explorer from header** — a new folder button opens the project directory in your system's file manager.
- **Pick a vision fallback model from your configured providers** — choose which model handles vision tasks when the primary model doesn't support images.

### Bug Fixes

- **Project workflow saves no longer silently fall back to user config** — saving a workflow item now correctly updates the file on disk instead of appearing to succeed while leaving the old file intact.
- **Shell injection prevented when deleting workspaces** — workspace names are no longer interpolated into shell commands, fixing a potential injection vector.

## 2.0.95 - 2026-07-26

### Features

- **All network requests route through configured HTTP proxy** — OpenFox now respects proxy settings for all outbound connections, with `HTTP_PROXY`/`HTTPS_PROXY` inherited by shell processes and a connectivity test button in Advanced settings.

### Bug Fixes

- **Aborting a workflow no longer cancels it** — hitting Escape during a workflow step stops the agent but preserves the execution; typing a message auto-resumes the workflow in the same step without re-injecting the prompt.
- **Workflows can resume from any step type** — the previous restriction limiting resume to `user` steps has been removed, enabling recovery from aborted agent and shell steps.
- **Proxy connections accept self-signed certificates** — the proxy agent now sets `rejectUnauthorized: false` for HTTPS targets behind TLS-intercepting proxies.

## 2.0.94 - 2026-07-26

### Features

- **WorkflowBar shows persistent workflow status** — a new bar above the chat input displays the current workflow name, active step, and an Exit button. Survives page refresh and server restarts thanks to DB-backed workflow state.

### Bug Fixes

- **Workflow template parameters survive pause/resume** — params like `{{featureName}}` are now persisted across user-step pauses and correctly restored on continue.
- **Continue button reappears after page refresh** — the workflow waiting state is loaded from the server on session reload, so the button is always visible when a workflow is paused.
- **Launching a new workflow cancels the previous one** — if a workflow is already waiting, starting another automatically exits the old one first.
- **MCP server changes no longer bump session timestamps** — modifying MCP overrides in settings no longer pushes the session to the top of the list.

## 2.0.93 - 2026-07-26

### Features

- **Multi-step workflows with user pause points** — new `user` step type lets workflow authors insert natural hand-off points where execution pauses and waits for manual action before continuing; state survives page refreshes.
- **Workflow parameterization with named params** — define parameters with labels, descriptions, and positions on any workflow; values are collected via a modal or slash command and resolved in step prompts via `{{param_name}}`.
- **Slash autocomplete with inline parameter hints** — type `/` to fuzzy-match workflows and commands; select with Tab/Enter and fill in `param=?` hints that advance as you type values.
- **Command template parameters** — commands support `{{param_name}}` placeholders in their prompt; launching from the UI shows a parameter collection modal.
- **Clear logs button and visual markers in LogViewer** — clear dev server output with one click and insert divider markers to annotate log sections.

### Enhancements

- **Automatic session naming on first workflow launch** — session titles are now generated from the workflow name and parameter values, producing contextual names like "PR #157: Fix bug".
- **Runner errors surfaced as visible chat messages** — workflow launch failures now show as error messages in the feed instead of silent logs.
- **OpenFox repo URL included in system prompt** — the agent can self-reference the repository when working on OpenFox itself.

### Bug Fixes

- **Changelog no longer shown on first install** — the "What's New" modal now only appears on version upgrades, not when running the app for the first time.
- **Saving workflows and agents to project `.openfox/` directory now works** — the "Project" destination option in creation modals correctly saves to the repository-scoped location.
- **Double-submit guard prevents duplicate sends** — rapid clicks on Send no longer trigger multiple message deliveries.

## 2.0.92 - 2026-07-25

### Bug Fixes

- **Changelog modal now appears after npm updates** — previously the "What's New" modal only showed after in-app auto-updates; now it also triggers when updating via npm by tracking the last seen version.

## 2.0.91 - 2026-07-25

### Features

- **System prompt diff preview** — see what changed before applying a system prompt update, with mid-turn queueing support for running sessions.
- **Per-session and per-project MCP server toggles** — enable or disable MCP servers at the session or project level, with global → project → session resolution.

### Bug Fixes

- **MCP override cache properly invalidated** — changes to disabled MCP servers now take effect immediately without requiring a restart.
- **Sidebar popover modals no longer close on interaction** — clicking "Configure dev server", "Update system prompt", or workspace/branch "Edit" from the compact sidebar header now opens the modal without the popover interfering.

## 2.0.90 - 2026-07-24

### Features

- **Compact sidebar summary header** — when the right sidebar is hidden, a compact bar shows workspace/branch, metadata status, token context, and dev server controls with clickable popovers for full details.
- **Scroll-to-top button in chat feed** — hover to reveal at the top of the message list; click to scroll up and disable auto-scroll.
- **Scrollbar preset picker with Custom CSS editor** — choose from built-in scrollbar styles or write your own CSS in the Display settings.

### Enhancements

- **Native browser scrollbars by default** — replaced custom scrollbar CSS with native scrollbars for better platform consistency; power users can customize via the new CSS editor.
- **Long session names truncated at 50 characters** — header dropdown, session list, and mobile nav now cap overly long names.

## 2.0.89 - 2026-07-23

### Features

- **Fork a session from any message** — right-click any user or assistant message and choose "Fork session from here" to create a new session preserving all history up to that point. The forked session inherits provider, model, workspace, cached system prompt, and read-files cache for instant warm-up.

### Enhancements

- **Copy now available on assistant messages via right-click** — previously only user messages had a copy button; now right-click any assistant message to copy its content.

### Bug Fixes

- **Creating a new workspace branch no longer crashes** — the system now creates branches from HEAD instead of fetching the default branch from the remote, which caused crashes on offline or slow connections.

## 2.0.88 - 2026-07-23

### Features

- **Changelog modal shows "What's New" on update** — toggleable in settings, auto-shown after an upgrade.
- **Ctrl+D toggles the criteria sidebar** — right sidebar now has a dedicated keyboard shortcut.
- **Ctrl+S closes the left sidebar** — when search is already focused, Ctrl+S dismisses the sidebar.
- **10 new customizable theme tokens for LLM response colors** — fine-tune the look of assistant messages, system messages, thinking labels, and more.

### Enhancements

- **8 new built-in theme presets** — Catppuccin, Night Owl, Rose Pine, and more added to the theme picker.
- **Syntax highlighting adapts to your selected theme preset** — code blocks now match your chosen color scheme.
- **System theme mode with separate dark/light presets** — choose different presets for dark and light modes independently.
- **Theme editor groups presets by dark/light mode** — easier to browse and select when you have many presets.
- **Header tooltips show live keyboard shortcut hints** — hover over header buttons to see the current keybinding.
- **Keybindings settings includes "Toggle Criteria Sidebar" binding** — configurable shortcut for showing/hiding the right sidebar.

### Bug Fixes

- **Error banner persists until dismissed or new message sent** — no longer disappears prematurely when session state updates.
- **Selecting a user preset while in system theme mode works correctly** — legacy mode fallback no longer breaks preset selection.
- **Active user preset is properly highlighted in theme picker** — the currently applied preset shows a clear visual indicator.
- **CHANGELOG.md ships with the npm package** — production builds no longer fail to find the changelog at runtime.

## 2.0.87 - 2026-07-22

### Bug Fixes

- **AskUserCard no longer crashes when the LLM returns options as a string** — if the model produces a malformed `options` field (a string instead of an array), the card gracefully falls back to a free-text input instead of throwing `options.map is not a function`.

## 2.0.86 - 2026-07-22

### Enhancements

- **Unified time formatting across the UI** — consistent human-readable durations (decimals for <10s, integer seconds for 10-59s, m/s for <1h, h/m/s for ≥1h).

### Bug Fixes

- **Dev server "Open" button works after workspace switch** — resolved URL and inspect proxy port now propagate correctly through WebSocket state updates.
- **Mode-switch race condition fixed** — commands sent with an agent mode switch now await the mode change before dispatching, preventing execution in the wrong mode.

## 2.0.85 - 2026-07-22

### Features

- **Clickable session links** — error messages and tool outputs that reference a session now include a clickable link to open it directly.
- **Force-delete workspaces** — delete a workspace even when another session is using it. Conflicting sessions are shown as clickable links.
- **Configurable default agent** — choose which agent type (builder, planner, etc.) new sessions default to, from Settings, config file, or env var.

### Enhancements

- **Agent display names shown instead of internal IDs** — the agent selector now shows human-readable names.
- **Delete confirmation for custom agents** — prevents accidental deletion of custom agent definitions.
- **Slug validation for custom agents** — built-in agent IDs cannot be reused as custom agent slugs.

### Bug Fixes

- **Snapshot metadata no longer silently lost** — metadata entries (criteria, test cases, review findings) are now merged instead of replaced when post-snapshot events exist.
- **Advanced model params preserved when reopening provider modal** — temperature, topP, topK, maxTokens, compactionThreshold no longer silently reset to defaults when editing a model.

## 2.0.84 - 2026-07-22

### Features

- **Search sessions in the sidebar** — type to instantly filter your session list by title or recent prompts. Matching text is highlighted, a match counter shows results, and you can navigate with Arrow Up/Down and press Enter to open one. Press Ctrl+S from anywhere to jump straight to the search box.

### Enhancements

- **Graceful handling of non-git projects** — when a project isn't a git repository, workspace and branch management options are hidden from the sidebar with a clear explanation.

### Bug Fixes

- **Path confirmation buttons now below tool output** — the Deny/Allow/Allow Everything buttons appear after the tool's rendered content, so you see what you're approving before deciding.
- **Message search no longer scrolls the timeline to the bottom** — navigating between search results keeps the matched message centered in view.
- **New workspace branches use the right starting point** — creating a workspace branch without specifying a source branch now forks from your currently active branch rather than the remote's default.

## 2.0.83 - 2026-07-22

### Bug Fixes

- **Windows reliability fix** — `FileNotReadError` on newly created files resolved by fixing cache key normalization for Windows paths.
- **Git operations fully isolated from hook environment** — all inherited `GIT_*` environment variables are now stripped from spawned git processes, preventing husky/pre-commit interference.
- **step_done UI consistency** — border and spacing added to match the visual treatment of regular tool call displays.

## 2.0.82 - 2026-07-21

### Features

- **HTTP proxy support for LLM providers** — route LLM traffic through an HTTP proxy, configured per provider or globally.
- **Provider name display and autocomplete search** — the provider selector now shows the provider name next to the model and supports autocomplete-style search.
- **Keyboard navigation and configurable Ctrl+M shortcut** — navigate the provider selector with arrow keys; Ctrl+M shortcut is now configurable in Settings → Keybindings.

### Enhancements

- **Removed redundant branch consistency check** — the check that compared local vs remote branch state on every action was removed, speeding up common operations.

### Bug Fixes

- **Parallel sub-agent calls no longer fragment display groups** — multiple sub-agent results appearing at the same time now stay grouped correctly in the chat feed.

## 2.0.81 - 2026-07-21

### Enhancements

- **Workspace and git confirmations are now opt-in** — the agent moves faster without unnecessary interruption. Enable "Confirm on workspace & git actions" in Settings → Tools if you want an extra layer of approval.
- **Removed redundant escape-detection logic** — the path sandbox already prevents any file access outside the project directory, so noisy checks for `cd ..`, `git -C`, etc. served no purpose and are removed.

### Bug Fixes

- **File-read previews consistently cap at max height** — code, text, and image previews in the chat now respect their height limit even when a tool call is expanded, fixing a layout issue where previews could grow without bounds.

## 2.0.80 - 2026-07-21

### Features

- **Per-model auto-compaction threshold** — configure when context compaction kicks off independently for each model in the provider settings UI. A built-in safety ceiling guarantees at least 5K tokens of headroom regardless of your setting.

### Enhancements

- **Fewer false-positive security prompts** — running `cd` to an absolute path inside your project directory no longer triggers an unnecessary confirmation dialog. The escape detector is now workdir-aware.
- **Softer tool descriptions** — the `run_command` tool no longer threatens users with warnings about prepending `cd`, reducing confusion for newcomers.

### Bug Fixes

- **Agent mode no longer silently reverts to Planner** — switching to Builder or Chat mode now sticks. Previously, navigating away from a session and coming back could reset the mode.
- **Content no longer jumps when scrollbars appear** — the chat feed, sidebars, log viewer, and readonly session view now reserve space for the scrollbar gutter, eliminating jarring layout shifts.
- **Sequential security confirmations no longer collide** — when a single tool action triggers multiple confirmation prompts, each now gets its own unique ID.
- **Path confirmation errors are now surfaced** — if the server fails to process a path confirmation, the error is logged to the console instead of being silently swallowed.

## 2.0.79 - 2026-07-21

### Bug Fixes

- **F5 refresh restored on deep SPA routes** — pressing F5 on a page like `/p/my-project/s/some-session` no longer breaks. The Vite base was reverted to `'/'` with `OPENFOX_BASE_PATH` env override for subpath deployments.

### Enhancements

- **`OPENFOX_BASE_PATH` documented in README** — enabling subpath deployments behind a reverse proxy is now discoverable.

## 2.0.78 - 2026-07-21

### Features

- **Custom workspace root directory per project** — instead of always storing workspaces under the global directory, you can now configure any path as the workspace root. The UI validates the path and warns if existing workspaces would become orphaned.
- **Git mutation safety with user confirmation** — dangerous git commands (checkout, push, reset, rebase, etc.) and attempts to escape the workspace now pop a confirmation dialog instead of being silently blocked.
- **Branch persistence across reloads** — the currently checked-out branch survives page refreshes and session restarts.
- **Source branch selection when branching** — when creating a new branch, you can now specify which branch to fork from.

### Enhancements

- **Massively faster session loading** — sessions with thousands of messages load 13x faster for message processing and 29% faster HTTP responses. Large conversations are truncated server-side before reaching the UI.
- **Terminal opens in your workspace directory** — the integrated terminal now defaults to the active workspace path instead of the project root.

### Bug Fixes

- **Reverse proxy subpath deployments now work** — all API calls, WebSocket connections, and asset paths are automatically prefixed when hosted at a subpath.
- **No more "vv2.0.77" version display** — the auto-update panel no longer doubles the "v" prefix.
- **`npm install -g openfox` succeeds on Debian 13 / npm v12+** — systems that require explicit `allowScripts` declarations for native modules no longer fail during installation.

## 2.0.77 - 2026-07-20

### Features

- **PDFs with embedded images are now fully understood** — diagrams, screenshots, and figures inside PDFs are extracted and sent to vision-capable models as images, or described via a fallback vision model for non-vision models. Previously, embedded images were silently lost.
- **Configure a timeout for slow MCP tools** — set a per-server timeout (in seconds) from the Tools settings tab or via the `mcp_config` tool. Hanging or slow tool calls now abort gracefully instead of blocking indefinitely.
- **View and manage session metadata in a full-screen modal** — click any metadata section in the sidebar (acceptance criteria, review findings, todos, etc.) to open a spacious modal where you can add, edit, delete, and cycle status on entries without truncation.

### Enhancements

- **Message bubble expands during Edit & Resend** — when editing a message, the input area now stretches to full width, giving you far more room to work with long prompts.

### Bug Fixes

- **Agent no longer stalls after a failed tool call on LM Studio / Qwen** — the agent loop now recovers and continues generating normally instead of silently stopping.
- **MCP servers with broken outputSchema references now connect successfully** — servers like Stitch that include malformed `$ref` values in their tool schemas no longer crash AJV validation.
- **Workflow button cosmetics fixed** — the three-dot menu button now has comfortable padding, and standalone workflow buttons show clean rounded corners.

## 2.0.76 - 2026-07-20

### Features

- **Google Antigravity plugin** — new plugin with browser-based auth flow for Google providers.

### Bug Fixes

- **Sub-agent alias tool calls transformed before event emission** — tool calls made through aliased names are now correctly mapped before reaching the event system.
- **@ file autocomplete shows files beyond depth 5** — the file autocomplete in the chat input now searches deeper than 5 directory levels.

## 2.0.75 - 2026-07-19

### Features

- **VSCode integration for workspace and git panel links** — click to open files in VSCode directly from the OpenFox UI, with WSL path translation support.
- **Cross-session confirmation broadcast** — confirmations (like path approvals) now broadcast across all sessions, so you approve once and it applies everywhere.
- **Native browser dialogs replaced with React Modal components** — all remaining `alert()`, `confirm()`, and `prompt()` calls are now rendered as proper modals within the app.

### Bug Fixes

- **Persistent launcher installation in CLI** — `openfox install-launcher` now correctly registers the desktop entry and survives system updates.

## 2.0.74 - 2026-07-18

### Features

- **Update check feedback and global availability badge** — the update checker now shows a badge in the header when a new version is available.
- **Keyboard shortcut removal in settings** — you can now remove (not just reassign) keyboard shortcuts in Settings → Keybindings.
- **Inline message editing with visible action buttons** — user messages now show Edit and Resend buttons on hover, making it obvious you can modify your prompts.
- **Improved dev mode version check and page title** — the page title now reflects the current version and dev mode status.

### Bug Fixes

- **Session-scoped branch operations** — branch operations are now correctly scoped to the session's workspace, preventing cross-session git conflicts.
- **Config directory created before auth.key write** — ensures the config directory exists before writing the authentication key during first-time setup.

## 2.0.73 - 2026-07-18

### Bug Fixes

- **Renamed worktree to workspace in builtin agent definitions** — all built-in agent configurations now use the term "workspace" consistently, fixing tool access issues after the worktree → workspace rename.

## 2.0.72 - 2026-07-18

### Features

- **Windows support** — OpenFox now runs natively on Windows. Fixed: visible console windows popping up per command, broken path handling on Windows-style paths, orphaned cmd.exe processes, and silent command failures from incorrect shell quoting. The full test suite (2200+ tests) passes on Windows 11.
- **Workspaces are now named clones, not git worktrees** — a workspace is a full `git clone --shared` copy of your project, independent of any branch name. You pick the name, you pick the branch. Switching is a single action.
- **Simplified workspace tool actions** — the workspace tool now has just three actions: `switch`, `list`, and `delete`. The old `status` and `list_branches` actions are removed.
- **Automatic staleness hints** — when you switch to a workspace that has fallen behind, the agent tells you how many commits behind you are and suggests pulling.

### Enhancements

- **Compact `step_done` display** — the `step_done` tool call now renders as a tiny inline pill instead of a bulky collapsible card.

### Bug Fixes

- **Stable message ordering** — messages no longer appear out of sequence when a tool result arrives at the exact same moment as a user message.
- **Correct sub-agent token display** — sub-agent context usage no longer overwrites the main agent's displayed counters.
- **Accurate staleness detection** — the behind-count comparison now fetches remote refs before checking, so the staleness hint reflects real divergence.

## 2.0.71 - 2026-07-18

### Enhancements

- **Windows is now fully supported** — `openfox update`, `openfox service`, and `openfox pwa install` all work on Windows. Previously they relied on bash scripts, systemd, and curl.

### Bug Fixes

- **File attachments no longer silently dropped** with transport-based LLM providers (e.g. GitHub Copilot proxy). Text files, PDFs, and images are now resolved into the message content before reaching the provider.
- **Cancelling or timing out a command with background processes no longer hangs** — the entire process tree is killed reliably and the tool returns promptly.
- **Workflow shell commands that time out now clean up all child processes** — previously only the top-level shell was killed, leaving orphans.
- **The chat no longer appears stuck when the agent asks a question** — the client now receives a proper `waiting_for_user` signal.
- **Long provider URLs no longer break the onboarding card layout** — URLs are truncated with ellipsis instead of overflowing.

## 2.0.70 - 2026-07-17

### Bug Fixes

- **Plugin registry path resolution fixed** — the plugin registry now loads correctly in production builds (was looking in the wrong directory).
- **MCP form logic deduplicated** — internal refactoring of MCP form validation with no user-facing change.

## 2.0.69 - 2026-07-17

### Features

- **Plugin Management UI** — browse the built-in plugin registry (ChatGPT, GitHub Copilot), install, update, and remove plugins directly from Settings. Add custom plugins from any GitHub URL.
- **PDF, text, and SVG file attachments** — drag-and-drop or upload PDFs, text files, SVGs, JSON, XML, YAML, JS, shell scripts alongside images. Non-image files appear as compact file cards with extension icon, size, and inline text preview.
- **Windows shell picker** — choose between cmd, PowerShell, or Git Bash for the agent's shell in Settings → Tools. The system prompt tells the model which shell is active.
- **Edit existing MCP server configurations** — modify the command, arguments, environment variables, or transport type of any configured MCP server from the UI. No more delete-and-re-add.
- **Multiline acceptance criteria paste** — paste a block of text into the criteria editor; each non-empty line becomes a separate criterion.
- **Session metadata visible in sidebar** — custom metadata keys set by the agent or tools now appear in the session sidebar alongside built-in fields.
- **Workspace system overhaul** — workspaces are now named clones (`git clone --shared`) instead of git worktrees. A workspace name is independent of its branch. Configure per-workspace setup commands via `.openfox/workspace.json`.

### Enhancements

- **Long-session performance** — chat feeds with hundreds of messages now render faster and stay responsive during scrolling and hovering.
- **Sub-agent history always visible** — collapsed sub-agent panels show the full message history again.
- **Workspace staleness hints** — when switching to a workspace that's behind its source branch, the agent sees a hint and can suggest pulling.
- **Simplified workspace tool** — three actions: `list`, `switch`, `delete`. The old `status` and `list_branches` actions are gone.
- **Delete workspaces from the UI** — with inline confirmation. If you're in the deleted workspace, you're automatically switched back to the original project.

### Bug Fixes

- **Windows: folder selection, CLI commands, LSP servers, unit tests all fixed** — OpenFox now runs fully on Windows.
- **Provider: local toggle not saving, stale adapters on engine switch, file attachments lost with transport plugins** — all resolved.
- **Messages: scrambled order on fast replies, sub-agent token counts overwriting main agent, step_done renders as compact pill, empty tool arguments handled gracefully** — all fixed.
- **Commands: abort no longer hangs with backgrounded processes, timeouts kill full process tree** — clean teardown guaranteed.
- **Dev server: port collisions eliminated, lifecycle tied to workspace** — no more orphaned processes.
- **Git: wrong-repo corruption from inherited env vars fixed, accurate staleness info** — git operations are now safe.
- **Path security: paths containing "s/" no longer corrupted** — false confirmation prompts eliminated.

## 2.0.68 - 2026-07-17

### Features

- **Plugin Management UI** — browse the built-in plugin registry, install plugins from GitHub, manage installed plugins from Settings.
- **PDF, text, and SVG file attachments** — drag-and-drop or upload non-image files alongside images. Non-image files appear as compact file cards.
- **Windows shell picker** — choose between cmd, PowerShell, or Git Bash for the agent's shell.
- **Configurable worktree asset strategy** — control how `.gitignored` files are handled in git worktrees via `.openfox/worktree.json`.

### Enhancements

- **Multiline acceptance criteria paste** — paste multiple lines at once; each becomes a separate criterion.
- **Worktree strategy UI polished** — matches the app's danger-level pill-button pattern.

### Bug Fixes

- **Stale provider state when switching inference engines** — adapter settings from the previous engine are now cleared.
- **Local provider toggle not saved when unchecked** — now persists across restarts.
- **Crash on empty tool call arguments** — handled gracefully with a parse error logged.
- **False "outside workdir" prompts on Windows** — command switches like `dir /s` no longer trigger spurious confirmations.
- **Folder selection broken on Windows** — backslash paths now work correctly.
- **False path-confirmation prompts from "s/" in paths** — sed-substitution sanitizer no longer corrupts paths containing "s/".
- **Non-vision models lose image filename context** — image descriptions now include `[Image: filename]` wrapper.
- **Worktree asset default changed to `skip`** — nothing is symlinked or copied unless explicitly configured.
- **Symlink corruption during worktree asset copy** — symlink targets are now preserved verbatim.
- **Per-worktree dev server lifecycle** — closing a worktree session stops its dev server. Git status refreshes immediately on worktree change.
- **Inspect proxy port collisions** — port probing now uses actual bind attempts instead of stale tracking.
- **Git command interference from inherited environment** — `GIT_DIR`, `GIT_INDEX_FILE`, etc. are stripped from spawned git commands.

## 2.0.67 - 2026-07-17

### Features

- **Windows shell picker** — choose between cmd.exe, PowerShell, or Git Bash for agent commands and integrated terminals. Git Bash gives the agent a Unix-like toolset.
- **Configurable worktree asset strategy** — control how .gitignored files are handled when creating git worktrees: symlink, copy, or skip.

### Bug Fixes

- **Safer worktree default** — default strategy changed from symlink to skip. Nothing is linked or copied unless you explicitly configure it.
- **Fixed gitignored directory detection** — `git ls-files` now correctly identifies ignored directories.
- **Symlinks preserved during copy** — relative symlinks inside node_modules are now preserved as relative symlinks when copying into a worktree.
- **No more orphaned dev servers on worktree close** — closing a git worktree now stops its associated dev server process.
- **Reliable inspect proxy ports** — port allocation now uses real bind probes instead of stale tracking, eliminating race conditions.

## 2.0.66 - 2026-07-17

### Features

- **Git worktrees for parallel sessions** — run multiple sessions on the same project simultaneously using git worktrees. Each session gets its own isolated branch and working directory. The dev server automatically detects worktrees and assigns free ports.
- **Multiline acceptance criteria paste** — paste a list from your issue tracker; each line becomes a separate criterion.

### Bug Fixes

- **Switching inference engines no longer leaves stale adapters** — auth and transport adapters are properly cleared on engine switch.
- **Empty tool call arguments handled gracefully** — no more crashes when the LLM emits malformed JSON.
- **Windows folder selection works** — backslash-separated paths are now parsed correctly.
- **Windows command switches no longer trigger false security prompts** — `dir /s` and similar are correctly distinguished from absolute paths.
- **Local provider toggle saves correctly** — unchecked state is now persisted.
- **Running inside a git hook no longer corrupts the parent repo** — inherited `GIT_DIR` etc. are stripped.
- **Colored command output no longer prematurely truncated** — ANSI codes are stripped before measuring output limits.
- **Context token counts no longer stuck at 0** — compaction counters work correctly.
- **Workflow executor uses correct worktree directory** — operates on the worktree root instead of the project root.

## 2.0.65 - 2026-07-16

### Features

- **RTK auto-rewrite for shell commands** — enable in Settings → Tools → Token Optimization, and every `run_command` invocation is piped through `rtk rewrite` for leaner, token-efficient output.

### Enhancements

- **Model selector dropdown now flexes to fit content** — no more truncated provider or model labels.

## 2.0.64 - 2026-07-15

### Bug Fixes

- **Sub-agents no longer hang on out-of-project file reads** — path confirmation dialogs that scrolled out of view in the small sub-agent window are now skipped. Access is denied immediately with a clear error.

### Enhancements

- **Sub-agent tool alias resolution is now more reliable** — handled as an explicit dispatch stage rather than a fallback error handler.

## 2.0.63 - 2026-07-15

### Features

- **Connect your ChatGPT Plus/Pro account** — install the `openfox-chatgpt` plugin to authenticate with your OpenAI account via device authorization. Unlocks models like GPT-5.6 with WebSocket streaming.
- **Third-party provider plugin system** — anyone can write a plugin that adds custom authentication flows, API transports, and provider presets. Plugins appear as tiles in the "Add Provider" wizard.
- **Reasoning effort dropdown** — when a model supports reasoning effort levels, you get a dropdown selector instead of a free-text field.

### Enhancements

- **Rich tool output in the chat feed** — `call_sub_agent`, `web_search`, `web_fetch`, `load_skill`, `mcp_config`, `dev_server`, `background_process`, and `trace_code` results now render in human-readable formats instead of raw JSON.
- **Truncation warnings** — when a tool's output is cut off, a prominent "Output truncated" badge appears inline.
- **Auto-expand all tools in verbose mode** — every tool call expands automatically for full visibility.
- **Cleaner `step_done` display** — completed steps show as a simple header row.
- **More readable collapsed tool headers** — tool argument summaries now show meaningful labels.
- **Increased result viewport** — generic fallback results grew from `max-h-32` to `max-h-[60vh]`.
- **Onboarding navigates to home after setup** — instead of going back in history.
- **Closing "Add Provider" without saving cleans up** — no orphaned providers left behind.
- **Provider names from catalog** — model lists show human-readable names instead of raw model IDs.

### Bug Fixes

- **SSE errors no longer crash the orchestrator** — error messages are surfaced instead of crashing with a missing-choices exception.
- **Session-scoped provider clients preserve auth context** — each session creates its own LLM client, ensuring plugin-based transports apply correctly.
- **Auto model resolution persisted to sessions** — the resolved concrete model is written back to the session record.
- **Provider config changes rebuild the active client** — editing a provider takes effect immediately.
- **Memory leak fixed in provider modals** — timer intervals for device-code auth are properly cleaned up on unmount.
- **Custom global config paths respected** — auth flows now use the configured path instead of hard-coding the default.

## 2.0.62 - 2026-07-15

### Features

- **PDF text extraction** — `read_file` and `web_fetch` now detect PDF files and extract their text content page by page, including document metadata. Password-protected and scanned PDFs are handled with clear error messages.

### Enhancements

- **MCP config changes now ask you to confirm** — adding, removing, or toggling MCP tools no longer silently rebuilds the system prompt. You control when to apply changes.

### Bug Fixes

- **No more false path-confirmation popups from git commit messages** — path-like strings inside `-m`/`--message` arguments are now correctly ignored during path extraction.

## 2.0.61 - 2026-07-15

### Features

- **Web search tool** — the agent can now search the web using Tavily or SearXNG, configured in Settings → Tools.

### Enhancements

- **Web search test button** — test your search configuration with a success/failure indicator.
- **Web search config moved to Tools tab** — alongside other tool settings for discoverability.

### Bug Fixes

- **Portable skill packages now included in build** — skills created in the portable format are correctly copied to the distribution directory.

## 2.0.60 - 2026-07-15

### Features

- **Drag-and-drop skill installation** — drop a folder containing `SKILL.md` plus assets onto the Skills panel to install it as a portable skill package.
- **External skill libraries** — pick any directory on your filesystem as a shared skill library. Skills stored there appear alongside your built-in and user skills.
- **Enable/disable skills without deleting** — each skill has a toggle switch. Disabling keeps the skill file intact but removes it from the active set.
- **Portable skill format** — skills are now directories (`my-skill/SKILL.md`) instead of flat `.skill.md` files. Assets live alongside the instructions.

### Enhancements

- **Directory browser overhaul** — breadcrumbs and search bar stay pinned while the folder list scrolls. Each folder has its own "Select" button. Keyboard navigation reworked with Enter to select, Shift+Enter to navigate in.
- **Skill diagnostics** — warnings appear for naming convention violations, ID/directory mismatches, and duplicate skills.

### Bug Fixes

- **Accidental folder selection eliminated** — clicking a folder row only navigates; selection requires an explicit button press.

## 2.0.59 - 2026-07-15

### Enhancements

- **File search skips junk directories** — `node_modules`, `.git`, `dist`, `.next`, `build`, `coverage` are automatically excluded. Results respect your `.gitignore`.

### Bug Fixes

- **Heredoc comments no longer trigger false path-confirmation prompts** — lines like `// @vitest-environment` inside multi-line commands are correctly ignored.
- **Windows no longer flashes a console window for every child process** — shell commands, git operations, LSP servers, and auto-updates run silently.

## 2.0.58 - 2026-07-14

### Features

- **Search sessions on the homepage** — type any keyword to instantly filter your sessions. Matches are found in titles, recent prompts, and project names, with relevance ranking and character highlighting.

### Enhancements

- **LM Studio is now a first-class backend** — a dedicated LM Studio button (port 1234) in the provider setup modal. OpenFox queries LM Studio's native API for accurate context length detection.

## 2.0.57 - 2026-07-14

### Bug Fixes

- **Model settings no longer leak between concurrent sessions** — running two sessions in parallel with different providers no longer causes parameters to flip unpredictably.
- **Speculative cache warming now respects the session's provider and model** — warmup requests use the correct parameters, so the cache is actually primed for the right configuration.
- **Aborting a shell command now kills the process tree immediately** — SIGKILL is sent instantly instead of waiting 200ms between SIGTERM and SIGKILL.

## 2.0.56 - 2026-07-14

### Features

- **Syntax highlighting for any programming language** — Shiki dynamically loads language definitions on demand. PHP, Rust, Go, and dozens of other languages render correctly instead of throwing "Language not found" errors.
- **Timeline search shows image attachment badges** — messages with images are labeled "[Image attached]" in search results.
- **Image-only messages accepted** — you can share a screenshot without typing anything.

### Bug Fixes

- **Syntax highlighter no longer crashes under rapid concurrent UI updates** — during streaming responses with multiple code blocks.
- **Long unbroken text no longer overflows message bubbles** — URLs, file paths, and code now wrap properly.
- **Logout button navigates smoothly instead of hard-reloading** — no more full page refresh.
- **macOS symlinked system directories handled correctly** — `/tmp → /private/tmp`, `/etc → /private/etc` no longer cause incorrect file access decisions.

## 2.0.55 - 2026-07-13

### Bug Fixes

- **Sessions no longer leak across projects with nested workdirs** — sessions are matched to their project by a stable project ID instead of a string prefix check.
- **Provider configuration is no longer discarded when clicking outside the modal** — the dialog stays open until you explicitly close it.

## 2.0.54 - 2026-07-13

### Bug Fixes

- **No more orphaned processes left behind after aborting or timing out a command** — OpenFox now hunts down every descendant process via the process tree and kills them all, ensuring a clean teardown every time.

## 2.0.53 - 2026-07-13

### Bug Fixes

- **Syntax highlighting setting now works everywhere** — disabling it suppresses highlighting across all code display surfaces (diffs, file previews, edit contexts, read-file views).
- **Configured default model no longer overridden by auto-detection on startup** — your chosen model stays put.

## 2.0.52 - 2026-07-13

### Features

- **Pick which models to use from a provider** — search through the list and check only the ones you want. Unchecked models won't clutter the model selector.
- **Faster, simpler provider setup** — the provider modal went from 3 steps down to 2. The review step is gone; you save directly from the test-and-configure screen.

### Enhancements

- **Smarter auto-configuration** — runs only when you select a model, not for every model at once.
- **Your default model survives provider edits** — adding or editing a provider no longer resets your default model.
- **See sensible defaults immediately** — profile defaults (temperature, top_p, etc.) are filled in so the UI shows real values instead of empty fields.
- **Accidental provider deletion is harder** — removing a provider now requires a two-click confirmation.

### Bug Fixes

- **Replay now replays the right message** — uses the message's unique ID instead of a display index that could mismatch across context windows.
- **Cloud provider responses no longer come back garbled** — removed the global HTTP/2 dispatcher that was corrupting gzip-compressed responses.
- **OpenAI and Anthropic backends no longer crash** — proper capability definitions added for these backends.

## 2.0.51 - 2026-07-13

### Bug Fixes

- **Conversation history order preserved after parallel tool calls** — tool results are now always stored in the same order they were called, keeping the model's prefix cache intact and responses fast.

## 2.0.50 - 2026-07-10

### Features

- **Per-session model selection** — each session remembers its own model independently of the global default. A dot indicator tells you when the current session uses a non-default model.
- **Dedicated global default model control** — set your preferred default model via a star icon in the provider selector.

### Bug Fixes

- **Manual compaction is now abortable** — aborting a session cancels manual compaction immediately instead of letting it run to completion.

## 2.0.49 - 2026-07-09

### Features

- **New "Add criteria" builtin command** — ask the planner agent to define and record acceptance criteria for a task using the `session_metadata` tool.

### Enhancements

- **Faster commit-push flow** — the agent no longer runs `npm test` before every commit. Tests are still verified after rebasing if a push fails due to upstream changes.

## 2.0.48 - 2026-07-09

### Bug Fixes

- **Deleting a running session now stops the agent immediately** — no more orphaned LLM calls or tool executions after deleting a session.
- **`openfox update` no longer produces "Cannot find package" errors** — now does a clean install instead of relying on `npm update -g`.

## 2.0.47 - 2026-07-09

### Enhancements

- **Clean file content from `read_file`** — text files are returned without `N|` line-number prefixes. The line range is still available in metadata for those who need it.

## 2.0.46 - 2026-07-09

### Features

- **Speculative cache warming** — when enabled in Settings > Advanced, the LLM cache is pre-filled on your first keystroke in an empty session. The next response starts streaming faster.

### Enhancements

- **Opt out of automatic session naming** — set `OPENFOX_DISABLE_AUTO_SESSION_TITLE=true` or add `"disableAutoSessionTitle": true` to config.json.

## 2.0.45 - 2026-07-08

### Features

- **LLM timeout configuration in global config** — persist `llm.timeout` and `llm.idleTimeout` in your global config JSON instead of requiring environment variables.

### Bug Fixes

- **Migration no longer incorrectly strips the `llm` config key** — when the key contains valid timeout settings, it's preserved during migration.

## 2.0.44 - 2026-07-08

### Features

- **Configure LLM timeout via environment variables** — `OPENFOX_LLM_TIMEOUT` and `OPENFOX_LLM_IDLE_TIMEOUT` replace the previously hardcoded 5-minute defaults.

### Enhancements

- **All environment variables documented in README** — no more digging through source code to discover what you can configure.

### Bug Fixes

- **Models no longer confuse line-number separators with code indentation** — eliminating spurious edit failures when editing indented code.

## 2.0.43 - 2026-07-08

### Bug Fixes

- **Stop session is now fully reliable** — hitting stop/cancel during an agent response had a tiny timing window where a new LLM request could slip through. That window is now closed.

## 2.0.42 - 2026-07-08

### Bug Fixes

- **CLI no longer crashes on startup** — fixed a runtime dependency resolution failure that caused the CLI to crash when attempting interactive prompts.

## 2.0.41 - 2026-07-08

### Enhancements

- **More reliable code tracing** — the AI agent now understands that the `file` parameter for `trace_code` is just a seed for LSP. It can use any file that references a symbol, not just the definition file.

## 2.0.40 - 2026-07-08

### Features

- **Session picker inside the feedback popup** — when inspecting an element, choose which OpenFox session receives your feedback directly from the popup on the page.
- **Project-scoped session list** — only sessions belonging to your current project appear in the picker.
- **Auto-selects most recent session** — the latest session is pre-selected. Your choice is remembered across page refreshes.

### Enhancements

- **Self-sufficient inspect widget** — fetches sessions directly from the dev server proxy instead of relying on fragile postMessage communication. Works even if you close the OpenFox UI tab.

### Bug Fixes

- **Inspect widget now appears on gzip-compressed and chunked+gzip pages** — the proxy no longer corrupts binary data during chunk decoding.
- **Dev server proxy no longer hangs on unreachable targets** — returns a clear 502 Bad Gateway error.
- **Inspect widget injects into uncompressed HTML** — the modified HTML is now written to the response correctly.
- **Pages without `</body>` or `</head>` no longer fail silently** — the proxy passes through the original response.

## 2.0.39 - 2026-07-08

### Features

- **New `trace_code` tool** — ask the AI to trace any symbol (function, variable, class, interface) through your codebase. Finds definitions, references, and type definitions, returning results as an interactive graph with inline code snippets. Control depth (1–5 hops) and direction (definitions, references, or both).

## 2.0.38 - 2026-07-07

### Features

- **MCP tool definitions cached to disk** — if an MCP server becomes unreachable, its tools remain available from cache. No more disappearing tools mid-session.

### Enhancements

- **Live vs cache indicator** — the `/mcp-config list` view shows whether tools are served live or from cache.

### Bug Fixes

- **Transient MCP server outages no longer destabilize prompt assembly** — tools no longer flicker in and out of the context window.

## 2.0.37 - 2026-07-07

### Features

- **@-mention file autocomplete in chat input** — type `@` followed by a filename to fuzzy-search your project files. Navigate with arrow keys, press Enter or Tab to insert the path. The model treats @-prefixed paths as relative to the working directory.

### Bug Fixes

- **Image descriptions now survive page refresh** — when using a non-vision model, image descriptions are saved permanently alongside the attachment instead of being stuffed into message text.
- **Model settings no longer leak between providers** — each provider's settings are correctly scoped so the right config always applies.

## 2.0.36 - 2026-07-06

### Features

- **OpenAI-compatible backend for vision fallback** — switch the vision fallback backend from Ollama to OpenAI-compatible format, supporting standard `/v1/chat/completions` endpoints.

### Enhancements

- **Backend selector in onboarding UI** — choose between Ollama and OpenAI-compatible vision fallback during setup.

## 2.0.35 - 2026-07-06

### Enhancements

- **Acceptance criteria now appear as individual messages** — instead of being collapsed into a single opaque batch, you can see exactly what each agent is doing at a glance.

### Bug Fixes

- **Chat feed flickering and scroll disruption fixed** — the feed now keeps DOM nodes stable, preserving scroll position, animations, and input focus as the conversation grows.

## 2.0.34 - 2026-07-05

### Features

- **Clear all review findings** — new "Clear all" button with confirmation to bulk-remove review findings in one click.

### Enhancements

- **Auto-restart after update** — updates applied to a running service now trigger automatic restart + page reload. No more waiting to click a button.

## 2.0.33 - 2026-07-05

### Features

- **Browse history search** — filter results by category (User prompts / Thinking / Responses). Press Ctrl+F (or Cmd+F) to open search instantly. Navigate with keyboard arrows. Filter preferences persist across sessions.

### Bug Fixes

- **WebSocket reconnects automatically** — when the server restarts, the client now reconnects instead of treating connection drops as authentication failures.
- **Aborting a workflow mid-execution picks the correct agent mode** — no longer defaults to planner when it should be builder.
- **Notification overrides for sub-agents now apply correctly** — sub-agent completion events are properly tagged and respect per-agent notification settings.

## 2.0.32 - 2026-07-05

### Enhancements

- **Prompt cache survives server restarts** — the system prompt + tools cache is stored in SQLite instead of in-memory, persisting across restarts.

### Bug Fixes

- **`return_value` tool no longer leaks into top-level agent tool lists** — correctly filtered per agent's allowedTools.

## 2.0.31 - 2026-07-05

### Bug Fixes

- **PWA WebSocket recovery** — running OpenFox as a Progressive Web App no longer gets permanently stuck after repeated server restarts. Stale service workers are detected and unregistered.
- **Update banner no longer reappears after auto-dismiss** — the underlying state is cleaned up so the banner stays gone until the next real update.

## 2.0.30 - 2026-07-04

### Features

- **Feed truncation** — set a maximum number of visible items in Settings → Display (default: 300). Older messages are clipped automatically.
- **View full history** — when items are truncated, a "View full history" button opens a read-only popup with the complete session.
- **Dedicated read-only session page** — sessions can be opened at a standalone URL that loads via REST only. Print-friendly styling included.

### Bug Fixes

- **`run_command` outputs now visible after page refresh** — completed command outputs auto-expand immediately instead of staying collapsed.

## 2.0.29 - 2026-07-04

### Bug Fixes

- **Stopping a running generation no longer leaves tools stuck in "pending" state** — every tool call receives a clean "interrupted by user" result, and indicators clear as soon as the message completes.
- **Race conditions in tool call results eliminated** — the dual-copy architecture that caused desyncs has been eliminated. All message state lives in a single source of truth.

## 2.0.28 - 2026-07-03

### Enhancements

- **Update notification banner auto-dismisses in 8 seconds** instead of 30, getting out of your way faster.

### Bug Fixes

- **Tool calls no longer get stuck showing "pending..." indefinitely** — tool states stay in sync properly during streaming.
- **Pressing Escape or clicking abort no longer triggers a persistent red error banner** — aborting is now clean with just an "Aborted" badge.

## 2.0.27 - 2026-07-03

### Features

- **First model auto-selected after provider setup** — no more "detecting..." state. The first available model is selected by default.

### Enhancements

- **Full model name shown in stats bar** — you can see exactly which model is active at a glance.
- **Sidebar auto-opens on project pages** — the hamburger menu is hidden when the sidebar is pinned.

### Bug Fixes

- **LLM client now always recreated on provider switch** — fixes stale connections when no API key is set.

## 2.0.26 - 2026-07-02

### Enhancements

- **Increased LLM idle timeout** — from 30–60 seconds to 120 seconds for remote backends. Fewer timeouts with slow models or during peak API latency.

### Bug Fixes

- **Path-confirmation false positives with regex patterns fixed** — commands like `grep '/api/sessions.*message'` no longer trigger unnecessary confirmation dialogs.

## 2.0.25 - 2026-07-02

### Features

- **Provider auto-configuration** — when adding a new provider, OpenFox automatically probes the backend to detect working thinking and non-thinking parameters, context window size, and vision support.
- **Per-model "Test thinking" / "Test non-thinking" buttons** — test whether your configurations produce valid responses before saving, with the option to inspect the raw API response.

### Enhancements

- **Automatic output token clamping** — `max_tokens` is capped so the prompt plus completion always fits within the model's context window.
- **Simplified provider setup UI** — extra kwargs and query params merged into a single field per mode. Advanced settings collapsed into a details section.

### Bug Fixes

- **Session titles no longer trigger thinking output** — title generation no longer sends `reasoning_effort` that some backends reject.
- **Local providers keep their model selection when switching** — the model detected at startup is preserved.
- **Session titles work with custom provider configs** — title generation correctly resolves the provider configuration for non-default providers.

## 2.0.24 - 2026-07-01

### Bug Fixes

- **Speed sparkline charts no longer show a negative Y-axis** — the chart baseline is clamped to zero, so the visual always makes physical sense.

### Enhancements

- **Config file and database locations documented** — helps self-hosters and developers navigate the system.

## 2.0.23 - 2026-07-01

### Bug Fixes

- **Stream freeze on page reload fixed** — the streaming message is restored from the REST response when loading a session.
- **Auto-scroll re-enabled on send** — sending a message now scrolls to the bottom as expected.
- **Toolbar buttons readable with frosted-glass background** — when auto-scroll is paused, the toolbar has a visible background.

### Enhancements

- **Unified workflow launch** — no more forced mode-switch between planner and builder when launching workflows.

## 2.0.22 - 2026-06-29

_No user-facing changes._ Internal test infrastructure improvements.

## 2.0.21 - 2026-06-29

### Bug Fixes

- **LSP code intelligence restored in installed builds** — language server features (go-to-definition, hover, diagnostics, autocomplete) were completely broken when running from an installed package. The `languages.json` config file is now included in the distribution.

## 2.0.20 - 2026-06-29

_No user-facing changes._ Pure internal refactor — large files split, static data extracted to JSON, deprecated APIs removed.

## 2.0.19 - 2026-06-29

### Bug Fixes

- **`run_command` no longer discards output on timeout** — partial stdout/stderr is returned along with exit code 124 and a clear `[Process timed out after Xms]` marker. Agents can act on partial results instead of getting a blank failure.

## 2.0.18 - 2026-06-29

### Features

- **Per-agent tool policies enforced** — the Planner agent can no longer write or edit files. It's restricted to planning tools (read, search, ask questions, configure MCP, start dev servers). The Builder agent keeps full write access.

### Enhancements

- **Project selector visible on the homepage** — when no session is active, the project dropdown appears in the header.
- **Agent settings UI streamlined** — always-allowed tools are hidden from the tool picker. Switching an agent to sub-agent type automatically removes top-level-only tools.

### Bug Fixes

- **Project-level commands and workflows now appear in the More Menu** — custom commands and workflows stored in `.openfox/` directories are included with correct override priority.
- **"Open in VSCode" links use resolved absolute paths** — works reliably regardless of whether the original path was relative or absolute.
- **Agent tool selection actually saves** — the tool toggle in the agent editor now works correctly.

## 2.0.17 - 2026-06-27

### Bug Fixes

- **Selecting a folder that already belongs to an existing project no longer crashes the server** — returns the existing project and navigates to it seamlessly.

### Enhancements

- **Directory browser overhaul** — single-click selects a folder, hover-revealed arrow navigates into subdirectories. Breadcrumb header and footer are sticky.
- **Opening a project is now immediate** — navigating to the project workspace happens the moment you select a folder.

## 2.0.16 - 2026-06-26

### Features

- **Encoding-aware file tools** — `read_file` auto-detects file encoding (Windows-1252, ISO-8859-1, Shift-JIS, etc.). `write_file` accepts an optional `encoding` parameter.

### Enhancements

- **`edit_file` preserves original encoding** — through edit cycles.
- **`read_file` returns encoding metadata** — so you know what encoding was detected.

### Bug Fixes

- **BOM handling corrected** — BOM is stripped from display but preserved through edit cycles.

## 2.0.15 - 2026-06-26

### Features

- **Connect to MCP servers over HTTP** — add remote MCP servers (e.g., Context7) with a URL and optional custom headers.
- **Agent-managed MCP configuration** — the AI can add, remove, or configure MCP servers mid-conversation using the `mcp_config` tool.

### Enhancements

- **Smaller installation footprint** — `sql-language-server` is no longer bundled. Installed on-demand when you work with SQL files.

### Bug Fixes

- **Missing language server install hints** — editing or writing a file now shows a clear install hint instead of silently failing with no diagnostics.

## 2.0.14 - 2026-06-26

### Features

- **Connect to external MCP servers** — extend the LLM's capabilities with custom tools: web search, file operations, database queries, API integrations.
- **MCP management tab in Settings** — add, configure, test, and remove MCP servers visually.
- **Enable or disable individual tools per server** — with live token estimates so you control context consumption.

### Enhancements

- **MCP configurations persist across restarts** — saved to global settings.
- **"Update system prompt" banner** — adding or removing MCP tools shows a banner instead of silently invalidating the conversation cache.
- **Tool names scoped by server** — prevents naming collisions between different MCP servers.

## 2.0.13 - 2026-06-26

### Bug Fixes

- **Manual compaction no longer leaves the session stuck in "running" state** — the running state is properly cleared after compaction, allowing you to continue chatting normally.

## 2.0.12 - 2026-06-25

### Bug Fixes

- **Manual compaction no longer slows down subsequent responses** — now runs through the same unified path as auto-compaction, preserving the vLLM prefix cache.
- **Auto-scroll in dev server logs works reliably** — scrolling up pauses auto-scroll, scrolling near the bottom re-enables it. Toggle state stays in sync between inline panel and hover popup.

## 2.0.11 - 2026-06-24

### Features

- **Models can call sub-agents by name** — even when the model hallucinates the tool name, the system transparently redirects through `call_sub_agent`.

### Enhancements

- **`run_command` returns a clear error for backgrounded commands** — points the agent to the `background_process` tool instead of failing silently.

### Bug Fixes

- **Dev server logs: pause and resume auto-scroll** — a "live" toggle appears on hover, letting you freeze the viewport to inspect older output while new logs keep streaming.

## 2.0.10 - 2026-06-24

### Bug Fixes

- **Auto-update modal no longer shows a false warning about interrupted sessions** — the update process does not interrupt active sessions. That warning has been removed.
- **Button text corrected from "Restarting in 10s…" to "Reloading in 10s…"** — accurately describes what happens (a graceful reload), reducing confusion.

## 2.0.9 - 2026-06-24

_No user-facing changes._ Developer documentation update only.

## 2.0.8 - 2026-06-24

### Features

- **Restart service from the web UI** — after an update, service users can restart via a "Restart Service" button instead of SSH-ing in.
- **Synchronous update API with real feedback** — the UI now shows real success/failure instead of polling blindly.

### Enhancements

- **No more `--service` flag needed** — `openfox update` auto-detects service mode.

### Bug Fixes

- **`openfox service logs -f` now works** — the `-f`/`--follow` flag is properly registered in the CLI argument parser.

## 2.0.7 - 2026-06-23

### Bug Fixes

- **Provider onboarding now sends API key when fetching models** — adding a provider that requires authentication previously showed "No models found" because the API key was silently dropped.

## 2.0.6 - 2026-06-23

### Enhancements

- **Reduced duplicate output from sub-agents** — sub-agents now deliver results through a single channel instead of echoing summaries both as chat text and structured data.

## 2.0.5 - 2026-06-23

### Features

- **Questions from the AI now appear inline** — instead of blocking modal overlays. Three question types: free-text, confirm (Yes/No/Skip), and choice (pick from options or type custom). Pending questions survive page reloads.

### Bug Fixes

- **Session statistics now report accurate timing** — tool time reflects real wall-clock duration instead of summing parallel tool durations.
- **Fixed a rare infinite loop** — that could freeze a session when a chat turn failed during processing.

## 2.0.4 - 2026-06-23

### Features

- **`openfox service logs` now accepts `-f` / `--follow`** — tail service logs in real time, matching the familiar journalctl experience.

### Enhancements

- **Workflow steps calling `step_done` now terminate the agent turn immediately** — no more wasted LLM round-trips. Workflow transitions are snappier.

## 2.0.3 - 2026-06-22

### Features

- **Per-model custom query parameters** — send arbitrary JSON fields in the request body to your LLM provider (e.g., vLLM guided decoding params, custom sampling settings), configured separately for thinking and non-thinking modes.

### Enhancements

- **Provider setup modal streamlined** — renamed "API URL" → "Provider URL", added backend type placeholder, displays unknown backends as "Other", removed OpenAI/Anthropic/OpenCode Go from local-backend dropdown.
- **Browser autofill no longer interferes** with provider name and API key fields.
- **URL input auto-focuses** when adding a new provider.
- **"Edit URL" button appears** when a provider connection fails.
- **All model settings save correctly** — temperature, topP, topK, maxTokens were silently dropped on save; now they persist.

### Bug Fixes

- **Manual compaction uses the cached system prompt** — preserving vLLM prefix cache benefits so compaction is faster.
- **Fixed event ordering during manual compaction** — where `message.start` was emitted after streaming began, causing visual glitches.

## 2.0.2 - 2026-06-21

### Bug Fixes

- **Queued messages no longer lost on abort** — when you typed a message while the assistant was already responding and then hit Stop, your message was silently discarded. Now the queued text is restored into the chat input.

## [2.0.0] - 2026-06-21

### Multi-Turn Agent Engine (MTAE)

The agent loop has been completely rewritten around a simpler, composable architecture where the EventStore is the single source of truth.

- **Unified agent loop** — All modes (builder, planner, verifier, sub-agents, compaction) run through the same `runAgentTurn` loop. No more nested loops, no hardcoded planner.
- **EventStore as SSOT** — The loop never imports the EventStore directly. State is derived from events, not persisted directly.
- **Compaction in the same loop** — Compaction reuses the same agent loop with `mode: 'compaction'`. No separate compaction loop.
- **System prompt caching decoupled** — Moved out of the agent loop into its own concern.
- **Drain queue extracted** — `drainQueue` is now a standalone function.
- **Dead code removed** — `nudge-helpers.ts`, `verifier-helpers.ts`, `orchestrator-verifier.test.ts`, `runVerifierTurn`, `toolMode`, custom sub-agent loop all deleted.
- **Agent definition injection simplified** — Event-driven, no state tracking, `getAllEvents` API.
