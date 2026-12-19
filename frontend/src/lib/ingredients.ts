/**
 * Split manual ingredient input on commas or newlines, collapse internal
 * whitespace, trim edges, and discard blank entries.
 */
export function parseManualIngredients(raw: string): string[] {
  return raw
    .split(/[\r\n,]+/)
    .map((part) => part.trim().replace(/\s+/g, " "))
    .filter((part) => part.length > 0);
}
