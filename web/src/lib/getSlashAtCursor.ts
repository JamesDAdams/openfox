/**
 * Detect a slash command (/query) at the cursor position in text.
 * Returns null if no active slash command is being typed.
 */
export function getSlashAtCursor(text: string, cursorPos: number): { query: string; startIndex: number } | null {
  const beforeCursor = text.slice(0, cursorPos)

  // Only trigger when / is at the very start of input
  if (beforeCursor.length === 0 || beforeCursor[0] !== '/') {
    return null
  }

  const query = beforeCursor.slice(1)

  // If there's whitespace after the slash, the command is already submitted
  if (query.includes(' ') || query.includes('\n') || query.includes('\t')) {
    return null
  }

  return { query, startIndex: 0 }
}

export interface SlashParamMatch {
  commandId: string
  /** Zero-based index of the argument currently being edited at the cursor. */
  paramIndex: number
  /** Partial text typed for the current argument. */
  query: string
  /** Character index where the current argument starts (replacement anchor). */
  startIndex: number
}

/**
 * Detect a slash command parameter being typed after `/command ` at the cursor.
 * Returns null when the input doesn't start with `/id ` or contains a newline
 * before the cursor.
 */
export function getSlashParamAtCursor(text: string, cursorPos: number): SlashParamMatch | null {
  const beforeCursor = text.slice(0, cursorPos)
  if (!beforeCursor.startsWith('/') || beforeCursor.includes('\n')) return null

  const firstSpace = beforeCursor.search(/[ \t]/)
  if (firstSpace <= 1) return null

  const commandId = beforeCursor.slice(1, firstSpace)
  if (!commandId) return null

  const rest = beforeCursor.slice(firstSpace)
  // Find whitespace-delimited tokens in `rest`.
  const tokenRegex = /[^ \t]+/g
  const tokens: { text: string; start: number; end: number }[] = []
  let match: RegExpExecArray | null
  while ((match = tokenRegex.exec(rest)) !== null) {
    tokens.push({ text: match[0]!, start: firstSpace + match.index, end: firstSpace + match.index + match[0]!.length })
  }

  const endsWithWhitespace = /[ \t]$/.test(beforeCursor)
  if (endsWithWhitespace) {
    return {
      commandId,
      paramIndex: tokens.length,
      query: '',
      startIndex: cursorPos,
    }
  }

  const last = tokens[tokens.length - 1]
  if (!last) return null
  return {
    commandId,
    paramIndex: tokens.length - 1,
    query: last.text,
    startIndex: last.start,
  }
}
