export type Span = { text: string; bold: boolean };
export type Block = { type: "p" | "ul" | "ol"; lines: Span[][] };

export function spans(line: string): Span[] {
  return line
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((part) =>
      part.length > 4 && part.startsWith("**") && part.endsWith("**")
        ? { text: part.slice(2, -2), bold: true }
        : { text: part, bold: false },
    );
}

/** Chat text to paragraphs and lists. Anything else, HTML included, stays plain text. */
export function blocks(text: string): Block[] {
  const out: Block[] = [];
  let gap = true;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      gap = true;
      continue;
    }
    const item = /^(?:([-*•])|\d+[.)])\s+(.+)$/.exec(line);
    const type = !item ? "p" : item[1] ? "ul" : "ol";
    const last = out.at(-1);
    // Lists often have blank lines between items, so only a paragraph ends at a gap.
    if (last?.type === type && (type !== "p" || !gap)) last.lines.push(spans(item?.[2] ?? line));
    else out.push({ type, lines: [spans(item?.[2] ?? line.replace(/^#+\s+/, ""))] });
    gap = false;
  }
  return out;
}

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
