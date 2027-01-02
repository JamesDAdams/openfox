---
name: browser-desktop
description: Fast built-in browser control inside OpenFox Desktop (live right-side panel, instant CDP actions, Stop button)
metadata:
  version: 1.0.0
  openfox:
    displayName: Browser (Desktop)
---

# Built-in Desktop Browser (`desktop_browser`)

You are running inside **OpenFox Desktop**, which has a built-in native Chromium browser docked on the right side of the window. The user can watch your actions live, interact manually (e.g. log in), and press **Stop** at any time.

**Always use the `desktop_browser` tool** — do **not** spawn `@playwright/cli` or headless browsers.

## Core Workflow

Always pass a short, clear **`intent`** string on each action — it is displayed live inside the floating white pill next to the AI mouse cursor on the page (just like Antigravity).

1. **Open a page** (automatically opens the right-side browser panel):
   ```json
   { "action": "open", "url": "http://localhost:3000", "intent": "Open the local app to inspect the home page" }
   ```
   Returns a snapshot with interactive element refs (`[e1]`, `[e2]`, ...).
2. **Interact using refs** from the latest snapshot:
   - Click: `{ "action": "click", "ref": "e4", "intent": "Navigate to the Plan page" }` (glides the AI cursor to `e4`, clicks with a ripple, and returns an updated snapshot)
   - Fill input: `{ "action": "fill", "ref": "e2", "text": "hello", "intent": "Enter search query" }`
   - Type into focused element: `{ "action": "type", "text": "world", "intent": "Type message" }`
   - Press key: `{ "action": "press", "key": "Enter", "intent": "Submit the form" }` (returns an updated snapshot)
   - Scroll: `{ "action": "scroll", "direction": "down", "amount": 600, "intent": "Scroll down to inspect lower sections" }`
3. **Refresh snapshot** whenever needed:
   `{ "action": "snapshot" }`
4. **Capture screenshot** (when visual verification is needed):
   `{ "action": "screenshot" }` → then call `read_file` on the returned PNG path.
5. **Evaluate JavaScript** in the page if needed:
   `{ "action": "evaluate", "script": "document.title" }`
6. **Navigation / Cleanup**:
   `back`, `forward`, `reload`, `close`, `status`.

## Respecting the Stop Button

If a `desktop_browser` call returns `"Browser automation stopped by user"`, **stop automating immediately** and ask the user how to proceed. Do not call `resume` unless the user asks you to continue.
