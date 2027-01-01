// components/section-text.tsx — shows section text: paragraphs, "- " bullets and "### " headings.
// It builds normal React elements, so any HTML inside the text is shown as text and never run.
import type { ReactNode } from "react";
import { parseBlocks } from "@/lib/section-blocks";
import { GAP_MARKER } from "@/lib/types";

// Highlights the missing-information marker so it is impossible to overlook.
function withMarkers(text: string): ReactNode[] {
  return text.split(GAP_MARKER).flatMap((part, index) =>
    index === 0 ? [part] : [<mark key={index} className="rounded bg-amber-200 px-1 font-medium">{GAP_MARKER}</mark>, part],
  );
}

export function SectionText({ text }: { text: string }) {
  return (
    <div className="space-y-3 break-words leading-relaxed">
      {parseBlocks(text).map((block, index) =>
        block.type === "heading" ? <h3 key={index} className="font-semibold">{block.text}</h3>
        : block.type === "paragraph" ? <p key={index} className="whitespace-pre-line">{withMarkers(block.text)}</p>
        : (
          <ul key={index} className="list-disc space-y-1 pl-5">
            {block.items.map((item, position) => <li key={position}>{withMarkers(item)}</li>)}
          </ul>
        ))}
    </div>
  );
}
