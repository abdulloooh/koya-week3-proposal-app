// lib/proposal-pdf.tsx — turns an approved proposal into a PDF, on the server.
import "server-only";
import path from "node:path";
import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { parseBlocks, type Block } from "./section-blocks";
import type { PublicProposal } from "./public-proposal";
import { formatDate, formatWat } from "./time";
import { SECTION_KEYS, SECTION_TITLES } from "./types";

// The fonts built into PDFs have no ₦ sign, so prices would lose it. Noto Sans has it, along with
// the accents used in Nigerian names. The files are in the repo, so nothing is fetched at run time.
const font = (name: string) => path.join(process.cwd(), "assets", "fonts", name);
Font.register({
  family: "Noto Sans",
  fonts: [
    { src: font("NotoSans-Regular.ttf"), fontWeight: 400 },
    { src: font("NotoSans-Bold.ttf"), fontWeight: 700 },
  ],
});
// Never hyphenate normal words. Break only very long ones, such as links, so they fit the page.
Font.registerHyphenationCallback((word) => (word.length > 40 ? (word.match(/.{1,40}/gu) ?? [word]) : [word]));

const styles = StyleSheet.create({
  page: { fontFamily: "Noto Sans", fontSize: 10.5, color: "#0f172a", paddingTop: 48, paddingBottom: 60, paddingHorizontal: 54 },
  // Line height is set on the text itself. Set on the page, react-pdf drops the footer.
  // The size must sit beside it, or the spacing is worked out from a larger default size.
  body: { fontSize: 10.5, lineHeight: 1.5 },
  brand: { fontWeight: 700, color: "#475569", marginBottom: 18 },
  title: { fontSize: 20, fontWeight: 700, lineHeight: 1.3, marginBottom: 4 },
  meta: { color: "#475569", fontSize: 10.5, lineHeight: 1.5 },
  header: { borderBottomWidth: 1, borderBottomColor: "#cbd5e1", paddingBottom: 14, marginBottom: 6 },
  section: { fontSize: 13, fontWeight: 700, marginTop: 14, marginBottom: 7 },
  heading: { fontWeight: 700, marginBottom: 4, fontSize: 10.5, lineHeight: 1.5 },
  paragraph: { marginBottom: 7, fontSize: 10.5, lineHeight: 1.5 },
  bullet: { flexDirection: "row", marginBottom: 3 },
  dot: { width: 14 },
  footer: { position: "absolute", bottom: 28, left: 54, right: 54, flexDirection: "row", justifyContent: "space-between", fontSize: 8.5, color: "#64748b" },
});

// The font has no emoji, and an unknown one would upset the line. Words are never removed.
const withoutEmoji = (text: string) => text.replace(/ ?\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]*/gu, "");

const isShort = (block: Block) => (block.type === "bullets" ? block.items.join("\n") : block.text).length < 500 && (block.type !== "bullets" || block.items.length < 8);

function BlockText({ block }: { block: Block }) {
  if (block.type === "heading") return <Text style={styles.heading} minPresenceAhead={60}>{block.text}</Text>;
  if (block.type === "paragraph") return <Text style={styles.paragraph}>{block.text}</Text>;
  return (
    <View style={{ marginBottom: 5 }}>
      {block.items.map((item, line) => (
        <View key={line} style={styles.bullet}>
          <Text style={[styles.body, styles.dot]}>•</Text>
          <Text style={[styles.body, { flex: 1 }]}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

function ProposalDocument({ proposal }: { proposal: PublicProposal }) {
  return (
    <Document title={`Proposal for ${proposal.client_name}`} author="Koya Talent">
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>Koya Talent</Text>
        <View style={styles.header}>
          <Text style={styles.title}>Proposal for {proposal.client_name}</Text>
          <Text style={styles.meta}>{proposal.company_name}</Text>
          {proposal.salesperson_name ? <Text style={styles.meta}>Prepared by {proposal.salesperson_name}</Text> : null}
          {proposal.date_of_call ? <Text style={styles.meta}>Date of call: {formatDate(proposal.date_of_call)}</Text> : null}
        </View>
        {SECTION_KEYS.map((key, index) => {
          const [first, ...rest] = parseBlocks(withoutEmoji(proposal.sections[key]));
          const title = <Text style={styles.section} minPresenceAhead={60}>{index + 1}. {SECTION_TITLES[key]}</Text>;
          return (
            <View key={key}>
              {/* Keep a title with the text that follows, so it is never alone at the foot of a page.
                  A long first block may still split, or it could leave half a page empty. */}
              {first && isShort(first) ? <View wrap={false}>{title}<BlockText block={first} /></View> : <>{title}{first && <BlockText block={first} />}</>}
              {rest.map((block, position) => <BlockText key={position} block={block} />)}
            </View>
          );
        })}
        <View style={styles.footer} fixed>
          <Text>Last updated {formatWat(proposal.updated_at)}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

// Returns a result instead of throwing, so each caller must decide what to tell the person.
// "simulateFailure" is for testing. Only the signed-in routes ever pass it, never the client link.
export async function createPdf(proposal: PublicProposal, simulateFailure = false): Promise<{ ok: true; file: Buffer } | { ok: false; detail: string }> {
  try {
    if (simulateFailure) throw new Error("simulated"); // takes the same path as a real fault
    return { ok: true, file: await renderToBuffer(<ProposalDocument proposal={proposal} />) };
  } catch (error) {
    // Only the kind of error is kept, because the message could contain client text.
    console.error(`[pdf] could not be created (${error instanceof Error ? error.name : "unknown"})`);
    return { ok: false, detail: `${simulateFailure ? "Simulated: " : ""}The PDF could not be created` };
  }
}

// The download itself. "no-store" stops browsers and networks keeping a copy of a private file.
export function pdfResponse(file: Buffer, companyName: string): Response {
  const name = `Proposal for ${companyName}`.replace(/[\\/:*?"<>|\s]+/g, " ").trim();
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/pdf",
      // The plain name is for old browsers; the second one keeps accents.
      "Content-Disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_")}.pdf"; filename*=UTF-8''${encodeURIComponent(name)}.pdf`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

// Opened as a plain link, so a failure must be readable text rather than code.
export const pdfProblem = (status: number, message: string) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
