# OpenFox Codebase Guide

> Guidelines for AI coding agents operating in this repository.

## Project Overview

OpenFox is a local-LLM-first agentic coding assistant. It provides:

- **Core Functionality**: Autonomous coding agent that plans, implements, and verifies tasks using local LLMs
- **Dual Modes**: Planner (task breakdown) → Builder (implementation with verification loop)
- **Real-time Communication**: WebSocket-based protocol for streaming agent thoughts, tool calls, and results
- **Persistence**: SQLite database for sessions, projects, and message history
- **LSP Integration**: Language Server Protocol support for diagnostics across multiple languages

### Tech Stack

- **Backend**: TypeScript, Node.js 24+, Hono/Express, WebSocket, SQLite (better-sqlite3)
- **Frontend**: React 19, TailwindCSS, Zustand, Vite
- **LLM Integration**: OpenAI-compatible API (vLLM, sglang, ollama, llamacpp)
- **Testing**: Vitest (unit + e2e)

### Directory Structure

```
/                     # Root: server code lives here (NOT in ./server/)
  src/                # Server source (tools, agents, workflows, database, websocket)
  web/                # React frontend source
  e2e/                # Vitest e2e tests
  e2e-playwright/     # Playwright e2e tests
  dist/               # Build output
  docs/               # Documentation
```

## Build, Lint, Test Commands

### From Root

```bash
npm run build        # Build server (tsup) + web (vite)
npm run dev          # Start CLI dev server (tsx watch) on port 10469
npm run start        # Start production server
npm run test         # Run all tests (unit + e2e)
npm run test:unit    # Run unit tests only
npm run test:e2e     # Run e2e tests only
npm run typecheck    # TypeScript type checking
npm run lint         # ESLint server code
npm run lint:fix     # ESLint with auto-fix
npm run format       # Prettier check
npm run format:fix   # Prettier write
npm run check        # typecheck + duplicate detection
npm run duplicate    # Check for duplicate code (server + web)
```

### Dev server

The dev server can already be running. Do not kill it.

Default ports: **10469** (dev), **10369** (prod). The password is `password`.

If it is not running, use the dev_server tool to start it

### Single Test File

```bash
# Server tests
npx vitest run src/tools/read.test.ts
npx vitest run src/tools/read.test.ts -t "test name"  # Specific test

# Web tests
npx vitest run web/src/hooks/usePromptHistory.test.ts
npx vitest run web/src/components/shared/PromptHistory.test.tsx

# Multiple related test files
npx vitest run web/src/hooks/usePromptHistory.test.ts web/src/components/shared/PromptHistory.test.tsx

# Watch mode
npx vitest --watch src/tools/        # Watch server tests
npx vitest --watch web/src/          # Watch web tests
```

### E2E Tests

```bash
cd e2e
npx vitest run                    # Run all e2e tests
npx vitest run protocol.test.ts   # Run specific test

# Verbose mode (shows tool calls, agent thinking, phase transitions)
OPENFOX_TEST_VERBOSE=true npx vitest run
```

### Testing Workflow

- During development: `npm run test:unit` for quick feedback
- Before considering work done: `npm run test` (full suite must pass)

**Important:** Run both commands without piping to `tail` or `grep` — they're already token-efficient and return errors properly. Grepping hides failure context and leads to wasteful re-runs.

### Git Commands

Precommit hooks take >40s, so always use a 120s timeout when committing:

```bash
git commit -m "message"   # timeout: 120000ms
```

Never skip the hooks unless the user explicitly asks.

### Release

**When asked to publish, read [docs/RELEASE.md](RELEASE.md) and follow the playbook.** It's the single source of truth: changelog generation, version bump, publish, and the merge to `main` (all release work happens on `develop`; `main` only ever receives a successful release). Every release writes **both** changelogs — `CHANGELOG.md` (English) and `CHANGELOG-FR.md` (French); the app shows the French one when the UI locale is `fr`, and the Publish workflow posts the French section to the Teams channel (`TEAMS_WEBHOOK_URL` secret).

## Code Conventions

### TypeScript Configuration

Strict mode enabled with:

- `noUncheckedIndexedAccess` - Index access returns `T | undefined`
- `exactOptionalPropertyTypes` - `undefined` not allowed for optional props
- `verbatimModuleSyntax` - Enforces proper import/export syntax
- `noPropertyAccessFromIndexSignature` - Use bracket notation for index signatures

### SVG Icons

All SVG icons must be extracted into `web/src/components/shared/icons/` as reusable components. Each icon gets its own file named `{IconName}Icon.tsx`.

**Forbidden:** Inline `<svg>` elements in component files.

**Allowed exceptions:**

- Complex interactive canvases (e.g., workflow editor diagram)
- Generic pattern components that accept SVG paths as props (e.g., `IconButton`, `ToolIcon`)
- Data visualizations with dynamic content (e.g., `Sparkline`)

**Usage:**

```typescript
import { FolderIcon, CheckIcon, ChevronDownIcon } from './shared/icons'

<FolderIcon className="w-5 h-5 text-accent-primary" />
<CheckIcon />
<ChevronDownIcon rotate={isOpen ? 180 : 0} />
```

### Error Handling

- Custom error classes extend `OpenFoxError`
- In tools, return result objects instead of throwing:

```typescript
return { success: false, error: error.message, durationMs, truncated: false }
```

### Functional Patterns

- Prefer pure functions, immutability, and composition
- Use Zod for runtime validation of config/external input
- Event sourcing pattern for session state (EventStore)

### Internationalization (en + fr)

All user-facing strings ship in English AND French — no fallback, a missing `fr` entry is a type error.

- Web UI strings go through `useT()`/`t({ en, fr })`; the `jsx-no-literals` lint gate enforces this — never bypass it with a disable.
- The gate flags JSX text, string literals (including `cond ? 'a' : 'b'` and `a && 'b'`) and `aria-label`/`placeholder`/`title`/`alt`. Language-neutral glyphs and acronyms (e.g. `MCP`, `99+`) go in the `allowedStrings` allowlist in `eslint.config.js`, not in `t()`.
- If the gate misses a string shape, extend `eslint/jsx-no-literals.mjs` and add a case to `eslint/jsx-no-literals.test.ts` first.
- Never call `useT()` after a conditional early return — keep hooks at the top of the component.
- Server/CLI use `serverT()`/`cliT()`; LLM-facing, external tool output, and dev-facing strings stay English. Full reference: `docs/I18N.md`.

## Design Principles

### Dumb Client, Smart Server

The web client must be as simple as possible - it renders what the server sends without complex data transformations, joins, or lookups. The server is the single source of truth and normalizes data before sending.

**Rationale:** Other UIs (CLI, mobile, VS Code extension) will be built around the server. Business logic and data shaping belong in the server, not duplicated across clients.

### Streaming/Fetch Parity

Data streamed during real-time operations must be identical in shape to data fetched later (e.g., on page reload). The frontend should use the same rendering code regardless of how data arrived.

**Rationale:** If streaming attaches `toolCall.result` inline, then `session.state` must also have `toolCall.result` attached. No conditional frontend logic to reconcile different data shapes.

### Event Sourcing

Session state is derived from EventStore, not persisted directly:

- All state changes go through events
- EventStore replays events to reconstruct state
- Enables time-travel debugging and audit trails

### Resource Cache (Data Loading)

REST/WS-driven data belongs to the data layer, never a component. Define a
`xxxResource` in `web/src/lib/resources.ts` via the `resource()` factory
(keyed, single-flight, freshness-aware) and consume it through
`useResource`/`useResourceWhen` in `web/src/hooks/`. Mounting the hook loads +
retains the cache entry; unmounting releases it — implicit loadership, no
component `useEffect` fetch.

**Do:**

- Create one resource per data domain (keyed by its scope args) + a thin
  `useXxx(scope)` hook; consumers just subscribe, whoever mounts first loads.
- Write WS payloads and POST/PUT responses through `resource.write(data, ...)`
  so every subscriber converges without refetching (see `mcpServersResource`,
  `boardResource`).
- Keep append-only, unbounded streams (e.g. dev-server logs) in a store with
  rAF batching and a cap — replace-on-fetch resources don't fit streaming.

**Don't:**

- Don't fire fetches from a component `useEffect` — it makes the first consumer
  responsible for loading. Real bug this caused: the compact sidebar showed
  "Aucune config" until the dev-server popover mounted and fetched, because the
  fetch lived in `DevServerFooter`. If a fetch is needed on mount, it belongs in
  the data hook or the resource itself.

### `.openfox/` Directory Contract

Every file in `.openfox/` must be **committable** and **meaningful in the project context** — it describes how OpenFox interacts with _this repository_ for any contributor.

**Belongs in `.openfox/`:** `dev.json`, `workspace.json`, `commands/*`, `skills/*`, `workflows/*`, `agents/*`, `scripts/*` — anything that shapes the project's tooling, automation, or agent behavior.

**Does NOT belong:** Personal preferences (model, theme, keybindings, API keys). Those go in the **database** — globally or project-scoped per user.

**Rationale:** Clean repo, no leaked personal config, reliable source of truth for CI and collaborators.

**Workflows:** When asked to create or edit a workflow, load the built-in `workflows` skill via `load_skill("workflows")` — it is the authoritative reference for workflow file format, storage locations (project `.openfox/workflows/` vs global `{configDir}/workflows/`), the full JSON schema, step types, transition conditions, and template variables ([docs/WORKFLOWS.md](docs/WORKFLOWS.md) is a pointer to it). Project workflows belong in `.openfox/workflows/` and are committable. A workflow can declare the MCP servers it requires in `metadata.mcpServers`: `runOrchestrator` runs a preflight (`src/server/workflows/mcp-preflight.ts`) before the first step and refuses the launch — one message listing each faulty server — when a required server is missing, disabled, failing, or still holds an unresolved `${VAR}` placeholder. The required set is completed by the MCP tools listed in the `allowedTools` of the agents the steps use.

**Scripts:** Reusable LLM-free shell commands live as `{id}.script.md` in global `{configDir}/scripts/` or project `.openfox/scripts/` (committable). They are managed from **More options → Scripts** and referenced from a workflow `shell` step via `scriptId`. A script run (manual or script-backed shell step) writes two messages carrying `metadata: { type: 'script', color: '#22c55e', scriptRunId }` — the command (`auto-prompt`) and its output (`correction`) — which `groupMessages` collapses into one `{ type: 'script' }` display item rendered by `ScriptRunContainer` (bordered card, script name header, Expand toggle), like a sub-agent panel. Inline shell steps keep `metadata.type: 'workflow'` and the yellow prompt. Prefer a script over an `agent` step for deterministic work — no tokens, no hallucination. A script can ask the human a question mid-run with the same mechanism as `ask_user`: call `openfox ask --question "…" [--type choice --option A --option B]` — the server injects `OPENFOX_SERVER_URL`/`OPENFOX_SESSION_ID`, the question is registered in the shared pending-question registry and rendered above the composer (`ScriptQuestionBanner`), and the answer is printed on stdout (exit 0 answered, 2 skipped, 1 error).

**Plugins:** When asked to create or edit a plugin, read [docs/PLUGINS.md](docs/PLUGINS.md) — the authoritative reference for the `openfox/plugin` contract (manifest, registry API, UI slots, settings, hooks, RPC, transitions, versioning, trust model). For host internals (lifecycle, install pipeline, wiring) see [docs/PLUGIN-ARCHITECTURE.md](docs/PLUGIN-ARCHITECTURE.md). The reference implementation lives in [examples/hello-plugin](examples/hello-plugin). Plugins run in-process with full trust; never load project-local plugin code from a cloned repo.
**Plugin seams beyond the basics:** a plugin can contribute a workflow step type
(`registry.registerWorkflowStepType` → steps stored as `type: 'plugin'`, executed by
`src/server/workflows/executor.ts` via `src/server/plugins/workflow-step-types.ts`), gate a
tool at runtime with `available()` (hides it from the model when false), and return
`metadata.pluginMetadata` from a tool for a declarative chat card. The web renders plugin
step parameters and metadata from those declarative schemas — never add plugin-specific code
to the core or the web.
**VCS workspace seam:** `PluginVcsProvider` also has optional workspace lifecycle methods
(`supportsWorkspaces`, `workspaceExists`, `createWorkspace`, `applyWorkspaceBranch`). The host
delegates to the active provider (`src/server/plugins/vcs-providers.ts` → `delegate*`), and
`SessionManager.switchWorkspace` uses them instead of the mono-repo clone; `.openfox/workspace.json`
setup commands run per returned `setupDirs` (`runWorkspaceSetup`). The project root must still
be a Git repository.
**Zone content cache:** `contentSource` RPC results in `web/src/components/plugins/PluginZone.tsx`
are cached by plugin+method+item+zone context so a remounted zone (collapsed/edge-peek sidebar)
paints its cards on first render; `usePrewarmZoneContent` warms `session.sidebar.*` zones while
the sidebar is collapsed. Call `clearContentSourceCache()` in tests. The zone context is also
forwarded to the RPC: the host keys (`sessionId`, `workdir`, `projectId`, `providerId`, `modelId`,
`tabId`, `projectName`) plus every other string key (e.g. `repoPath`, `branch` from a nested
zone) — see `extraContextParams`.

**Nested zones in plugin trees:** a declarative `{ type: 'pluginZone', zone, context?, className? }`
node mounts a `PluginZone` with `mergeZoneContext(context, node.context)` — host keys (`sessionId`,
`workdir`, `projectId`, `HOST_CONTEXT_KEYS`) win, so a plugin node can never spoof the RPC scope.
So a plugin can give other plugins an injection point inside its own nodes. `PluginZone` guards
recursion through `PluginZoneAncestorsContext`: a zone already rendered higher in the tree is
skipped (and not prewarmed). A nested zone's contentSource is prewarmed right after the node that
declares it resolves (`prewarmNestedZones`), so the nested row paints with the card it lives in;
`contentCache` is bounded (`MAX_CACHE_ENTRIES`) because per-repo keys are otherwise unbounded.
`pluginZone` is the seam used by the two branch zones: `session.sidebar.git.branch.row` **inside** the
branch row (left of the branch name, on a single horizontally scrollable line) and
`session.sidebar.git.branch` under the branch row. The multi-repo plugin emits both per repo card, and
the core `WorkspaceBranchSection` mounts both in single-project mode (neither in the header popover:
`showBranchZone={false}`). The branch name itself is clickable and opens the branch modal. Adding a
per-repo/per-slot widget = contribute a component to that zone — never patch the multi-repo card or
the branch section for one plugin.

**Plugin CSS classes:** a declarative node styles itself with `className`, but plugins live outside
`web/src` (installed copies in the config dir) and Tailwind only scans the `content` globs in
`web/tailwind.config.ts`. A class only a plugin uses is therefore **missing from the emitted CSS**
and the node renders unstyled. Any such class must be added to the config's `safelist`
(`web/src/tailwind-safelist.test.ts` pins the current entries). Prefer classes the core already
uses (`flex-1`, `min-w-0`, `shrink-0`, `w-56`, `w-48`, `max-w-[240px]`) or add one to the safelist —
never assume a Tailwind class works just because it appears in a plugin's `className`.

**Live plugin panels:** a declarative `PluginUiPanel` is fetched once on open (`initPanel`, or skipped when
the opening action already returned `content`). A panel that must keep changing while it stays open
(logs, progress, quota) opts in with `refreshMs` (and optionally `refreshMethod`, default `initPanel`)
on the panel contribution; the host then re-calls that RPC on the interval through
`useLivePanelContent` (`web/src/components/plugins/plugin-ui-utils.tsx`), passing `{ panelId }` plus the
params of the opening action (`ActivePluginPanel.params` in `web/src/stores/pluginUi.ts`) so the panel
refreshes the same target it was opened on. A failing refresh keeps the last content. Panels without
`refreshMs` only change via `context.publish(...)` (`plugin.ui_state`). Documented in `docs/PLUGINS.md`
(panel lifecycle hooks).

## APM integration (Agent Package Manager)

The `apm` CLI (https://github.com/microsoft/apm) is a first-class package source. Settings' global modal has an **APM** tab, and each project's settings have an **APM** section; both edit a git repo URL and let you install / update / remove APM packages.

- **Service**: `src/server/apm/cli.ts` — detection of the `apm` binary (`findApmBinary`, with `APM_NON_INTERACTIVE=1` and proxy env), `install` (`-g` for global, `--target copilot` when a project has no harness signal, `--allow-insecure` for `http://`), `uninstall`, `outdated`, `update --yes`, plus `apm.yml` / `apm.lock.yaml` parsing (`parseApmManifest`, `parseApmLockfile`, `getApmStatus`).
- **Self-hosted GitLab**: `src/server/apm/hosts.ts` detects GitLab hosts by probing `/api/v4/version` (`x-gitlab-meta`) and injects them as `APM_GITLAB_HOSTS`; `src/server/apm/repo-ref.ts` rewrites a self-hosted GitLab URL/browser tree URL into the object form `git: ssh://…` + `path:` (+ `ref:`) written into `apm.yml`, so nested groups and `path:` resolve and the machine's own git credentials (SSH keys / credential helper) are used — no token field.
- **Scope state**: `src/server/apm/state.ts` — per-scope auto-update toggle and timestamps in SQLite settings (`apm.global.*`, `apm.project.<id>.*`), plus the in-memory `apm outdated` cache.
- **Project deployment relocation**: `src/server/apm/relocate.ts` moves project APM deployments under `.openfox/` after `install`/`update` and back to `.agents/skills/` / `.github/mcp.json` before `uninstall` (only lockfile-deployed paths; `.openfox/mcp.json` is also a fallback MCP source in `mcp-sync.ts`). **Primitive sync**: `src/server/apm/mcp-sync.ts` — normalizes APM-written MCP configs into `McpServerConfig` (`global` sync never clobbers user `config.json` servers; `project` sync registers servers isolated by `projectId`/`workdir`). APM skills are already discovered through `~/.agents/skills` / `~/.claude/skills` and `<project>/.agents/skills` / `<project>/.claude/skills` (`skills/registry.ts`), and APM agents through `.github/agents`, `.claude/agents`, `.opencode/agents`, `.cursor/agents` (`agents/registry.ts`, with `tools` → `allowedTools` mapping and `id` fallback to `name`/filename).
- **Origin badge**: `src/server/apm/deployed.ts` — `readApmDeployedScope` reads `deployed_files` from the global and project `apm.lock.yaml` and returns both the **IDs** (badge) and the absolute **paths** (ownership). `classifyDeployedFiles` in `cli.ts` derives IDs for skills, agents, workflows, commands (`commands/` or `prompts/` as `.md`, `.command.md`, `.prompt.md`) and scripts (`scripts/<id>.script.md`). `src/server/apm/resolve.ts` `resolveApmItems` runs in the aggregate loaders (`loadAllSkillsWithDiagnostics`, `loadUserAgents`, `loadProjectAgents`, `loadAllAgents`, `loadAllWorkflows`) and resolves ID conflicts there; commands and scripts are tagged in their own loaders (`markApmCommands`, `markApmScripts`), the same way `markApmSkills` does for skills. It tags `apm` (derived, never persisted — serializers strip it), resolves ID conflicts, then deduplicates by exact ID. `apm` is exposed by `/api/agents`, `/api/skills`, `/api/workflows`, `/api/commands`, `/api/scripts`; MCP states carry `source: 'apm'`; `ApmBadge` (`web/src/components/settings/ApmBadge.tsx`) tags skills, agents, workflows, commands, scripts, MCP servers and skill folders (`SkillFolder` gets `apm` when every skill in the folder is APM-provided; APM skills sharing a name prefix are grouped by `assignApmGroups` in `skills/registry.ts`) in the UI.
- **ID conflicts (APM vs existing)**: `src/server/apm/conflicts.ts` + `resolve.ts` — each APM dependency carries its own `conflicts` (reported per `ApmDependencyItem`, not on `ApmStatus`). An APM item collides with an existing one when IDs match **case- and separator-insensitively** (`normalizeApmId`: `Jira` ≈ `jira`, `git_agent` ≈ `git-agent`) across skills, agents, workflows, commands, scripts and MCP. Only OpenFox-native items (and user-configured MCP servers) count as existing — items owned by other APM packages do not. Ownership is by deployed **path**; a `.openfox/` copy of an APM ID counts as APM unless a native file collides. A project item whose file still matches the sha256 APM recorded in `deployed_file_hashes` (`readApmDeployedHashes` in `deployed.ts`) is APM's own relocated copy and never counts as an existing item — only a same-ID file the user edited or authored triggers a conflict. Unresolved conflicts keep the **existing** item. The choice is stored per kind + normalized ID (`PUT /api/apm/resolution`, settings `apm.global.resolve.<kind>.<id>` / `apm.project.<id>.resolve.<kind>.<id>`), and `syncApmMcpServers` honours it (drops the user server when APM wins, skips the APM one otherwise). `ApmSection` renders an _ID conflicts_ block **inside each package card** with _Keep APM_ / _Keep existing_ per item.
- **Per-item toggles**: each package card lists its skills, agents, workflows, commands, scripts and MCP servers with a toggle. Disabled items are stored per scope as `apmItemKey` strings (`kind.normalizedId`) in `apm.global.disabled` / `apm.project.<id>.disabled` (`listApmDisabled`, `setApmItemDisabled` in `state.ts`; `PUT /api/apm/item-disabled`). `readApmDisabledSet(workdir)` is merged into `resolveApmItems` (APM items only — user items are never hidden), `markApmSkills`, `markApmCommands`, `markApmScripts`, and `syncApmMcpServers` (disabled MCP names are dropped from `desired`), so the files stay on disk and just stop loading. `ApmDependencyItem.disabled` reports the keys for the package.
- **MCP split**: project settings' **MCP Servers** tab lists global servers (editable: toggles per server/tool, persisted as `workspace.mcpOverrides`) separately from the project's APM-isolated servers (toggle + _Edit_ form reusing `McpServerFormFields`; the edited config is stored as `apm.project.<id>.mcpConfigs` / `apm.global.mcpConfigs` via `getApmMcpOverrides` / `setApmMcpOverride` in `state.ts`, `PUT /api/apm/mcp-config`, and applied over the lockfile config in `syncApmMcpServers`). Global settings' **Tools** tab shows the APM MCP servers of every project grouped by project with `McpServerCard` `readOnly` (no toggles, no settings, no delete), fed by `GET /api/mcp/servers` → `projectServers` (`projectMcpServersByProjectResource`). - **Manual project MCP servers**: `.openfox/mcp.json` (`mcpServers` map) is a user-editable per-project file read by `src/server/mcp/project-config.ts` (`readProjectMcpServers`/`syncProjectMcpServers`), synced at startup, on `GET /api/mcp/servers?workdir=` and via `POST`/`PUT`/`DELETE /api/mcp/servers` with `workdir` in body/query (registered as `projectWorkdir` + `source: 'config'`; APM-managed names are skipped). UI: Project Settings → **MCP Servers** tab (always visible) has `+ Add Server` / Edit / Remove forms using `McpServerFormFields`, writing the file and refreshing via `mcp.servers.changed`.
- **Hourly check**: `src/server/apm/update-checker.ts` — `ApmUpdateChecker` started on boot (tick 60s, interval `3_600_000` ms = 1h) over global and every project lockfile. When outdated: runs `apm update --yes` if auto-update is enabled for the scope, otherwise emits a deduplicated notification; broadcasts WS `apm.changed` + `mcp.servers.changed`.
- **API**: `src/server/routes/apm.ts` mounted at `/api/apm` (`GET /status`, `POST /install`, `POST /uninstall`, `POST /check-updates`, `POST /update`, `PUT /auto-update`, `PUT /resolution`, `PUT /item-disabled`, `PUT /mcp-config`). Payloads are typed in `src/shared/apm.ts`.
- **Web UI**: `web/src/components/settings/ApmSection.tsx` (repo input, installed skills/agents/MCP summary, _Check for updates_, _Update_ / _Update all_, _Remove_, auto-update toggle). Resources live in `web/src/lib/resources.ts` (`apmStatusResource`, `projectMcpServersResource`); WS `apm.changed` is written through in `web/src/stores/session/messageHandler.ts`.
- **Deep link install**: external package sites can hand a package to OpenFox with `http://localhost:10369/?apmInstall=<encodeURIComponent(repoRef)>[&apmName=<label>]`. `web/src/lib/apm-install-link.ts` parses the params (URL cleaned via `history.replaceState`), `web/src/components/InstallApmModal.tsx` lists every OpenFox project plus _Global_ and calls `POST /api/apm/install` (`scope: 'project'` + `workdir`, or `scope: 'global'`) through `installApmRepo`.

## Built-in danger levels

`normal`, `dangerous`, and the built-in whitelist levels ship in the core — no plugin needed:

- `whitelist` and `whitelist_only` are evaluated in `src/server/tools/path-security.ts`
  (`evaluateDangerLevelDecision`) via `src/server/tools/whitelist.ts`, **before** any
  plugin-provided level of the same id. A plugin cannot shadow them
  (`PluginRegistry.registerDangerLevel` ignores those ids).
- Settings are core settings: `whitelist.paths` / `whitelist.rejectionMessage`, scoped
  `.global` or `.project.<id>` (project wins). They are exposed through `GET/PUT
/api/whitelist` (`src/server/routes/whitelist.ts`) and edited in the Project Settings
  modal (`web/src/components/settings/WhitelistSettingsForm.tsx`).
- The definitions shared by server and web live in `src/shared/danger-levels.ts`
  (`BUILT_IN_DANGER_LEVELS`, `CORE_PLUGIN_ID`); the registry prepends them to
  `contributions.dangerLevels` so the selector/modal pick them up.
- Whitelist paths are compared after `realpath` canonicalization on **both** sides, so a
  symlinked or aliased entry (`/tmp` ↔ `/private/tmp`) still matches.
- The retired `openfox-whitelist` plugin is migrated: its `plugin.openfox-whitelist.*`
  rows are copied into the core keys and the plugin is appended to `plugin.disabled`.

## TDD Workflow

When fixing or refactoring: write/update the failing test FIRST, then make it pass.

## In-App Documentation Sync (mandatory)

The user-facing docs modal (`web/src/components/docs/docs-content.tsx` → `DOC_SECTIONS`) is part of the product, not decoration. **Whenever you add, rename, move or remove a feature in `openfox/`, check whether `DOC_SECTIONS` is affected and update it in the same change** — a new export command, a new button, a new setting, a changed screen or flow.

Rules:

- One section per capability; `summary` + `points` must describe what the UI actually does today (no aspirational text, no feature that no longer exists).
- Every string uses `tr(en, fr)` — English and French both updated, never one left stale.
- Each section keeps its image: PNG for a static screen, GIF for something that moves (click cycles, drawer opening, tab switching). Assets live in `web/public/assets/docs/` — the one canonical location.
- Screenshots are captured on a throwaway dev instance with `/tmp` demo repositories: **no personal data** (no real user/host names, no real project paths or repo names, no secrets) may appear in an image.
- No image type other than a file-backed visual: `DocMedia` is `{ src, caption }`.
- `web/src/components/docs/DocsModal.test.tsx` enforces that every section renders an image that exists on disk.
- Feature flips that are user-visible also get a line in the README screenshot list when they change a shown screen.

If a change makes a doc point wrong and you cannot update the doc in the same change, treat that as an incomplete change, not as a follow-up.

## Debugging

Need to trace through a session, understand why the agent did something, or find that pesky bug? Check out [docs/SESSION-DEBUGGING.md](SESSION-DEBUGGING.md) — it has everything you need to query the database directly, including DB locations, table schemas, event types, and ready-to-use queries.

**Crash evidence:** process crashes never die silently. `src/server/utils/crash-guard.ts` is installed at the top of `src/cli/index.ts` (before plugins) and writes `[FATAL]` (stack + memory + active tools/sessions), `[INFO] memory sample` every 60 s and `[WARN]/[ERROR]` lines to `<dataDir>/logs/openfox.log` (5 MB, 2 archives); `src/cli/supervisor.ts` relaunches the server child after an abnormal exit and logs `[BACKOFF]`. Never let a log write throw (`src/server/utils/log-file.ts` swallows its own errors) — a throwing logger is worse than none. Captured process output must stay bounded (`src/server/utils/bounded-capture.ts`: head + rolling tail) — never `stdout += chunk` over an unbounded stream. `run_command` refuses commands that would kill the hosting server (its port, `pkill openfox/node`, its own PID) via `src/server/utils/self-kill-guard.ts`; other ports stay killable. See the _Crash Log_ section of `docs/SESSION-DEBUGGING.md`.

**Event handling in nested components:** When a child button is inside a parent with `onClick`, both fire even with `stopPropagation`. Use `e.nativeEvent.stopImmediatePropagation()` to prevent parent handlers.

## Database & Config Locations

|                | Production                           | Development                              |
| -------------- | ------------------------------------ | ---------------------------------------- |
| **Config dir** | `~/.config/openfox/`                 | `~/.config/openfox-dev/`                 |
| **Database**   | `~/.local/share/openfox/sessions.db` | `~/.local/share/openfox-dev/sessions.db` |

**Port-based distinction:** Port **10369** is always production. Dev servers start at **10370** and increment (10371, 10372, ...) depending on project startup order (prod proxifies the dev server on its own port + N).

## Production Config

NEVER modify production configuration files (e.g., `~/.config/openfox/`). These are user-specific and should only be changed by the user.

## Cross-Project Dependencies

**Consumes**: OpenFox plugins (in `openfox-plugins/`), Agent Office (via `openfox-plugins/openfox-agent-office`).

**Consumed by**: all OpenFox plugins (via `openfox/provider` or `openfox/plugin`), `openfox-plugins/openfox-agent-office` (runs Agent Office as a managed sub-process), and Agent Office itself (`agent-office/src/server/openfox/`, the OpenFox floor/service/task integration and `openfox` agent provider built into its core).

**Touchpoints**:

- Plugins: `src/plugin/index.ts` (registry), `src/provider/index.ts` (LLM providers)
- Agent Office: `src/server/routes/` (HTTP API), `src/server/ws/` (WebSocket)

## Known Gotchas

- `step_done` only ends a turn inside a workflow agent step: `runTopLevelAgentLoop` breaks on it only when the caller passes `endsOnStepDone: true` (`workflows/executor.ts` → `runAgentTurn` → loop → `executeTools`). In a plain chat turn the tool stays in the schema (stable tools hash for the KV cache) but is a no-op and returns "There is no workflow step to complete here — keep working and answer the user." — a stray call used to cut the conversation short.
- An empty assistant response (reasoning-only, `content_filter`, stream closed without a reply) is never a silent end: `agent-loop.ts` re-prompts the model up to 3 times (`MAX_EMPTY_RESPONSE_RETRIES`, continuation prompt for `content_filter`), then reports a failed turn (`chat.error` + `chat.done 'error'` + `recordLLMFailure` + `chat.llm_retry_failed`, no `partial` flag) so the Retry affordance and `chat.retry` guard work. Tests that mock `consumeStreamGenerator` must return content, or the loop will retry them.
- `dist/` is the entry point loaded by plugins, not `src/`. Always build after modifying.
- Never `destroy()` the shared proxy agent in `src/server/llm/proxy.ts`: one `ProxyAgent` backs every LLM stream in the process, and `destroy()` aborts the connections other concurrent conversations are waiting on — they all failed with `fetch failed` when a single request tripped the dead-proxy fallback. Retire it with `close()` (stops serving new requests, lets in-flight ones finish) and replace it with a fresh agent. `isProxyUnavailable` must walk the whole `cause` chain: undici reports a dead proxy as `UND_ERR_PRX_CONN` with the socket error nested one level deeper. Proxy reachability (`src/server/utils/proxy-probe.ts`) caches **both** verdicts with different lifetimes (reachable 5 min, unreachable 30 s) — a proxy is left up or cut for minutes, so probing on every request only burns a handshake; a URL/auto-detect change in `PUT /api/settings/:key` and the `POST /api/proxy/test` button call `resolveProxyUrl({ fresh: true })` to bypass the cache.
- Update restarts (UI → `POST /api/auto-update/restart`, or right after a successful `POST /api/auto-update`): `src/server/utils/self-restart.ts` — `OPENFOX_SERVICE=true` (systemd) delegates to `openfox service restart`, every other install (macOS, Windows, bare `openfox`) respawns a detached copy of the same CLI after a clean shutdown. Never re-implement that as `openfox service restart` alone: it is a no-op off systemd.
- Post-update reload: the web build registers a service worker (`vite-plugin-pwa`, `registerType: 'autoUpdate'`) that precaches `index.html` + assets, so a plain `location.reload()` is still answered by the old worker (old bundle, and the new UI only appeared after an F5). `web/src/lib/pwa-reload.ts` (`reloadWithFreshAssets`) unregisters the workers and clears the caches before reloading — use it instead of `window.location.reload()` after an update. Likewise `update_pending` (localStorage) is owned by the changelog effect in `web/src/App.tsx`: never clear it elsewhere (the UpdateBanner only drops its own `openfox_updated_to`), and the effect must show the modal from that flag even while the display setting is still loading.
- MCP per-server reload: `POST /api/mcp/servers/:name/reload` (scope `workdir` via query/body like the other MCP routes) → `mcpManager.reconnectServer` + `rebuildMcpTools` + dynamic-context drift + `mcp.servers.changed`. UI: `onReload` prop on `McpServerCard` (hidden when `readOnly` or unset), wired in Settings → Tools and Customizations → MCP Servers.
- MCP server editing is shared: `web/src/components/settings/McpServerEditModal.tsx` (used by Settings → Tools, Project Settings → MCP Servers and Customizations → MCP Servers). A user server goes through `POST`/`PUT /api/mcp/servers`; an APM-provided server (`source: 'apm'`) locks its structure (`McpServerFormFields lockStructure`) — only env/header/settings **values** are editable — and saves via `PUT /api/apm/mcp-config` (`setApmMcpConfig`), never touching the APM package config.
- MCP OAuth works without a config flag: any `http` server is signable (`mcpOAuthAvailable` in `web/src/lib/mcp-utils.ts` gates the `McpOAuthPanel` on transport, not on `config.oauth`). The OAuth routes (`/api/mcp/servers/:name/oauth/{start,complete}`, DELETE `.../oauth`) take the `workdir` scope, and `src/server/mcp/manager.ts` uses a stored token even when `config.oauth` is unset. A server may allowlist `client_name` during dynamic registration (Figma only accepts known names): the chosen name is posted to `oauth/start` as `{ clientName }` and persisted in `mcp-auth.json` (`McpOAuthEntry.clientName`, `saveMcpOAuthClientName`), so an APM config never needs editing to sign in.
- An APM MCP server never loses its `source` on update: `applyMcpServerUpdate` (`src/server/mcp/update-server.ts`) re-adds the server with the original `source`/`projectWorkdir` (a server re-added without them looked like a user server, and `.openfox/mcp.json` sync then deleted it — it vanished from the list on toggle). Its edits (disabled, disabledTools, env values) persist to the APM override store (`setApmMcpOverride`), never to `config.json` or `.openfox/mcp.json`; `PUT /api/mcp/servers/:name` accepts `disabledTools: string[]` for the per-server "all tools" toggle (`onToggleAllTools` on `McpServerCard`). MCP toggles (server, single tool, all tools) are **optimistic**: they write the next list into the resource cache (`mcpServersResource.write` / `projectMcpServersResource.write`) so the switch moves on click, and roll the previous list back if the PUT fails — keep that when touching these handlers.
- Customizations modal: the header shows the current project name, and its sidebar exposes the project tabs (Workspace, Default Danger Level, APM) plus one entry per project-scoped plugin settings tab (`plugin:<pluginId>:<tabId>`, rendered with `PluginSettingsTabContent`, same order as Project Settings → tabs). Its Tools page lists **Built-in first** (open by default) with each MCP server group collapsed until opened or searched. The Default Danger Level page mirrors Project Settings → General: same selector (`Default`, `Normal`, plugin levels, `Dangerous`) and, for a selected level, `WhitelistSettingsForm` (core levels: whitelisted paths + rejection message) or `PluginSettingsForm` (plugin levels).
- Documentation modal: the header book button (`data-testid="header-docs"`, tooltip _Documentation_, plus an entry in the mobile menu) opens `web/src/components/docs/DocsModal.tsx` — same split layout as the Customizations modal (left nav, content in a `ScrollArea`, Escape via `useEscapeClose`). Sections live in `web/src/components/docs/docs-content.tsx` (`DOC_SECTIONS`): short summary + bullets + one image per section (`DocMedia = { src, caption }`), every string `t({en, fr})` (the `tr(en, fr)` helper); `docs-content.tsx` is exempt from `jscpd` in `.jscpd-web.json` (pure repeated data shape). Media are PNG/GIF files in `web/public/assets/docs/` reached via `appUrl('/assets/docs/…')` — that is the one canonical screenshots location (README points there too). They are captured from a throwaway dev instance on `/tmp` demo repos (never a real project or home path), so no personal data ships in them; `DocsModal.test.tsx` fails if a section points at a missing file. To add a section, append to `DOC_SECTIONS` and drop its image in `web/public/assets/docs/`.
- Nested modal Escape: `web/src/lib/modalStack.ts` (`enterModalLayer` + `ModalDepthContext`) holds the topmost-only rule — one Escape closes only the innermost dialog. `Modal` (`SelfContainedModal.tsx`) and `useEscapeClose` (used by `CustomizationsModal` and `DocsModal`) both register a layer; a modal that embeds other modals must wrap its children in `ModalDepthContext.Provider value={depth}` (the depth returned by `useEscapeClose`) so the inner one registers deeper.
- `e2e-playwright/` is heavy, read only for e2e tests.
- Dev server may already be running. Do not kill it.
- `.test.ts` files are co-located in `src/`, not in a separate `tests/` directory.
- `credentials.json` and `credentials.key` in provider plugins must never be committed.

## Do Not Read / Do Not Touch

- `node_modules/`, `dist/`, `build/`, `.git/`
- `e2e-playwright/` (except for e2e tests)
- `~/.config/openfox/`, `~/.local/share/openfox/` (production config)

## Further Reading

- [docs/PROJECT.md](docs/PROJECT.md) — detailed description, internal architecture, primary flows
- [docs/PLUGINS.md](docs/PLUGINS.md) — plugin architecture
- [docs/PLUGIN-ARCHITECTURE.md](docs/PLUGIN-ARCHITECTURE.md) — detailed plugin API
- [docs/WORKFLOWS.md](docs/WORKFLOWS.md) — workflow format
- [docs/I18N.md](docs/I18N.md) — internationalization
- [docs/SESSION-DEBUGGING.md](docs/SESSION-DEBUGGING.md) — session debugging
- [docs/RELEASE.md](docs/RELEASE.md) — release procedure

---

> After any change affecting structure, a command, a convention, an inter-project contract, or a primary flow, update this file and/or `docs/PROJECT.md` in the same commit. If any information here is inaccurate, fix it.
