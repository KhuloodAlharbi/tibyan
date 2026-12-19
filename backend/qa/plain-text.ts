// Chunk text is stored as Markdown (headings, bold, tables). The sources
// panel shows plain text, so it's cleaned up for display only; the model
// still gets the original.

/** Markdown chunk text as readable plain text. Lists stay as "- " lines. */
export function toPlainText(markdown: string): string {
  return markdown
    .split("\n")
    .flatMap((line) => {
      // Table separator row: | --- | :---: |
      if (/^\s*\|?[\s|:-]+\|?\s*$/.test(line) && line.includes("-")) return [];
      // Table row: cells joined with " · "
      if (/^\s*\|.*\|\s*$/.test(line)) {
        const cells = line
          .split("|")
          .map((cell) => cell.trim())
          .filter(Boolean);
        return cells.length ? [cells.join(" · ")] : [];
      }
      return [line.replace(/^\s{0,3}#{1,6}\s+/, "")];
    })
    .join("\n")
    .replace(/\*\*(.+?)\*\*|__(.+?)__/g, "$1$2")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
