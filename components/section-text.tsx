// components/section-text.tsx — shows section text: paragraphs, "- " bullets and "### " headings.
// It builds normal React elements, so any HTML inside the text is shown as text and never run.
import type { ReactNode } from "react";
import { GAP_MARKER } from "@/lib/types";

// Highlights the missing-information marker so it is impossible to overlook.
function withMarkers(text: string): ReactNode[] {
  return text.split(GAP_MARKER).flatMap((part, index) =>
    index === 0 ? [part] : [<mark key={index} className="rounded bg-amber-200 px-1 font-medium">{GAP_MARKER}</mark>, part],
  );
}

export function SectionText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  let lines: string[] = [];

  // Finish the list or paragraph being collected, then start the next one.
  const flush = () => {
    if (bullets.length) {
      blocks.push(
        <ul key={blocks.length} className="list-disc space-y-1 pl-5">
          {bullets.map((bullet, index) => <li key={index}>{withMarkers(bullet)}</li>)}
        </ul>,
      );
    }
    if (lines.length) blocks.push(<p key={blocks.length} className="whitespace-pre-line">{withMarkers(lines.join("\n"))}</p>);
    bullets = [];
    lines = [];
  };

  for (const line of text.split("\n")) {
    if (line.startsWith("### ")) {
      flush();
      blocks.push(<h3 key={blocks.length} className="font-semibold">{line.slice(4)}</h3>);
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
  return <div className="space-y-3 leading-relaxed">{blocks}</div>;
}
