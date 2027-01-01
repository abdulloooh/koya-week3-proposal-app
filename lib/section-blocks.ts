// lib/section-blocks.ts — splits section text into headings, bullet lists and paragraphs.
// The web page and the PDF both use it, so they always show the same structure.
export type Block = { type: "heading"; text: string } | { type: "bullets"; items: string[] } | { type: "paragraph"; text: string };

export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let bullets: string[] = [];
  let lines: string[] = [];
  // Finish the list or paragraph being collected, then start the next one.
  const flush = () => {
    if (bullets.length) blocks.push({ type: "bullets", items: bullets });
    if (lines.length) blocks.push({ type: "paragraph", text: lines.join("\n") });
    bullets = [];
    lines = [];
  };
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("### ")) {
      flush();
      blocks.push({ type: "heading", text: line.slice(4) });
    } else if (/^\s*- /.test(line)) {
      if (lines.length) flush();
      bullets.push(line.replace(/^\s*- /, ""));
    } else if (line.trim() === "") {
      flush();
    } else {
      if (bullets.length) flush();
      lines.push(line);
    }
  }
  flush();
  return blocks;
}
