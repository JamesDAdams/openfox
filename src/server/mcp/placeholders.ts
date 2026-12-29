/**
 * `${VAR}` / `{env:VAR}` placeholder syntax shared by the MCP env expansion
 * (APM / project config normalization) and the workflow preflight that reports
 * unresolved variables.
 */

export const ENV_PLACEHOLDER_RE = /\$\{(?:env:)?([A-Za-z_][A-Za-z0-9_]*)\}|\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g

/** Placeholder variable names referenced by a string, in order of appearance. */
export function placeholderVarNames(value: string): string[] {
  const names: string[] = []
  for (const match of value.matchAll(ENV_PLACEHOLDER_RE)) {
    const name = match[1] ?? match[2]
    if (name) names.push(name)
  }
  return names
}
