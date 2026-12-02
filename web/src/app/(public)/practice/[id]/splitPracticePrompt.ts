export type PracticeField = {
  index: number;
  label: string;
  title: string;
  unit: string | null;
  digits: number;
};

export type SplitPracticePrompt = {
  diagramHtml: string | null;
  statementHtml: string;
  fields: PracticeField[];
};

const IMG_RE = /<img\b[^>]*>/i;
const UNIT_RE = /\bin\s*\(([^)]+)\)\s*=?\s*$/i;
const TRAILING_EQ_RE = /\s*=\s*$/;
const TRAILING_UNIT_RE = /\s+in\s*\([^)]*\)\s*=\s*$/i;

/** KaTeX embeds the raw TeX source in <annotation> for MathML/screen
 *  readers. Stripping tags naively keeps that source as visible text
 *  (e.g. "\mathbf{F_u}"), so drop annotation elements before deriving
 *  the plain-text form used for unit detection. */
const stripAnnotation = (html: string) =>
  html.replace(/<annotation\b[^>]*>[\s\S]*?<\/annotation>/gi, "");

const toPlainText = (html: string) =>
  stripAnnotation(html)
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) =>
      ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" })[entity] ?? entity
    )
    .replace(/\s+/g, " ")
    .trim();

/** Pull a display title + trailing unit from catalog labels like
 *  "The magnitude of the resultant force in (N) = ".
 *
 *  `labelHtml` is already KaTeX-rendered (see renderPracticeHtml in
 *  lib/practice/library.ts), so the returned title keeps that markup
 *  for display. Only the trailing "in (unit) =" is removed from the
 *  HTML; the unit itself is detected from the annotation-free plain
 *  text so raw TeX never leaks into the rendered label. */
export function parseFieldLabel(labelHtml: string): { title: string; unit: string | null } {
  const plain = toPlainText(labelHtml);

  const unitMatch = plain.match(UNIT_RE);
  if (unitMatch) {
    const unit = unitMatch[1]!.trim();
    const plainTitle = plain
      .slice(0, unitMatch.index)
      .replace(TRAILING_EQ_RE, "")
      .replace(/[,\s]+$/g, "")
      .trim();
    const titleHtml = labelHtml.replace(TRAILING_UNIT_RE, "").trim();
    return {
      title: titleHtml || plainTitle || plain,
      unit: unit || null,
    };
  }

  const titleHtml = labelHtml.replace(TRAILING_EQ_RE, "").trim();
  return {
    title: titleHtml || plain.replace(TRAILING_EQ_RE, "").trim() || plain,
    unit: null,
  };
}

export function splitPracticePrompt(
  pieces: Array<{ html: string } | { index: number; label: string; digits: number }>
): SplitPracticePrompt {
  const htmlChunks: string[] = [];
  const fields: PracticeField[] = [];

  for (const piece of pieces) {
    if ("html" in piece) {
      if (piece.html.trim()) htmlChunks.push(piece.html);
      continue;
    }
    const { title, unit } = parseFieldLabel(piece.label);
    fields.push({
      index: piece.index,
      label: piece.label,
      title,
      unit,
      digits: piece.digits,
    });
  }

  const combined = htmlChunks.join("\n");
  const imgMatch = combined.match(IMG_RE);
  const diagramHtml = imgMatch?.[0] ?? null;
  const statementHtml = (diagramHtml ? combined.replace(IMG_RE, "") : combined)
    .replace(/^(?:\s|<br\s*\/?>)+/gi, "")
    .replace(/(?:\s|<br\s*\/?>)+$/gi, "")
    .trim();

  return { diagramHtml, statementHtml, fields };
}
