---
id: create-workspace
name: Create Workspace
agentMode: builder
---

Create a fresh workspace for this conversation and switch to it using the `workspace` tool.

1. Pick a short, descriptive lowercase slug for the workspace, derived from the conversation so far (hyphen-separated, e.g. `dark-theme`, `fix-auth-redirect`). Do not reuse an existing workspace — the name must be new.
2. Call the `workspace` tool with `action: 'switch'` and `target: '<slug>'`. Switching to a name that does not exist yet creates it automatically, on a new branch of the same name.
3. Do NOT ask the user for the name — decide it yourself from the task and just do it.
4. Do not start implementing the task or modifying files: this command only sets up the workspace.
5. Confirm the workspace name, its path and its branch.
