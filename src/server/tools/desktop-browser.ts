import type { Tool, ToolResult } from './types.js'
import { callDesktopBrowser, isDesktopBrowserAvailable } from '../desktop-browser.js'
import { evaluateBrowserUrlRules, parseBrowserRules } from '../desktop-browser-rules.js'
import { getSetting, SETTINGS_KEYS } from '../db/settings.js'

const ACTIONS = [
  'open',
  'snapshot',
  'click',
  'fill',
  'type',
  'press',
  'scroll',
  'screenshot',
  'evaluate',
  'back',
  'forward',
  'reload',
  'close',
  'status',
  'resume',
] as const

export const desktopBrowserTool: Tool = {
  name: 'desktop_browser',
  available: () => isDesktopBrowserAvailable(),
  definition: {
    type: 'function',
    function: {
      name: 'desktop_browser',
      description:
        'Control the built-in browser panel inside OpenFox Desktop (live side-by-side view). Fast CDP automation: open a URL, take an accessibility snapshot with element refs (e1, e2...), click, fill inputs, press keys, scroll, evaluate JS, capture screenshots, and navigate. Use this instead of playwright-cli whenever running inside OpenFox Desktop.',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: [...ACTIONS],
            description: 'Browser action to perform.',
          },
          url: {
            type: 'string',
            description: 'Target URL for action "open".',
          },
          ref: {
            type: 'string',
            description: 'Element reference from the latest snapshot (e.g. "e4") for "click" or "fill".',
          },
          text: {
            type: 'string',
            description: 'Text to enter for "fill" or "type".',
          },
          key: {
            type: 'string',
            description: 'Key name for "press" (e.g. "Enter", "Tab", "Escape", "Backspace").',
          },
          direction: {
            type: 'string',
            enum: ['up', 'down'],
            description: 'Scroll direction for "scroll" (default "down").',
          },
          amount: {
            type: 'number',
            description: 'Scroll distance in pixels for "scroll" (default 500).',
          },
          script: {
            type: 'string',
            description: 'JavaScript expression for "evaluate".',
          },
          intent: {
            type: 'string',
            description:
              'Short human-readable description shown in the live cursor pill on the page (e.g. "Open the /plan page to inspect the 3D view").',
          },
        },
        required: ['action'],
      },
    },
  },
  async execute(args): Promise<ToolResult> {
    const start = Date.now()
    const action = typeof args['action'] === 'string' ? args['action'] : ''
    if (!action) {
      return {
        success: false,
        error: 'Missing required "action" parameter.',
        durationMs: Date.now() - start,
        truncated: false,
      }
    }

    if (action === 'open' && typeof args['url'] === 'string') {
      const normalizedUrl = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(args['url'].trim())
        ? args['url'].trim()
        : args['url'].trim().startsWith('localhost') || /^127\.0\.0\.1/.test(args['url'].trim())
          ? `http://${args['url'].trim()}`
          : `https://${args['url'].trim()}`
      const rules = parseBrowserRules(getSetting(SETTINGS_KEYS.BROWSER_EXECUTE_URL_RULES))
      if (!evaluateBrowserUrlRules(normalizedUrl, rules)) {
        return {
          success: false,
          error: `URL blocked by Browser actuation rules: ${normalizedUrl}`,
          durationMs: Date.now() - start,
          truncated: false,
        }
      }
    }

    const result = await callDesktopBrowser(action, args)
    if (!result.ok) {
      return {
        success: false,
        error: result.error ?? 'Desktop browser action failed.',
        durationMs: Date.now() - start,
        truncated: false,
      }
    }

    const data = result.data as Record<string, unknown> | undefined
    let output: string
    if (data && typeof data['elements'] === 'string') {
      output = `URL: ${String(data['url'] ?? '')}\nTitle: ${String(data['title'] ?? '')}\nRefs: ${String(data['refCount'] ?? 0)}\n\n${data['elements']}`
    } else if (data && typeof data['path'] === 'string') {
      output = `Screenshot saved to ${data['path']} (URL: ${String(data['url'] ?? '')}, Title: ${String(data['title'] ?? '')}). Use read_file on that path to inspect it.`
    } else {
      output = JSON.stringify(data ?? {}, null, 2)
    }

    return {
      success: true,
      output,
      durationMs: Date.now() - start,
      truncated: false,
    }
  },
}
