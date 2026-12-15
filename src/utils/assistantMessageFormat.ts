export type MessageBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'numbered'; items: { index: string; text: string }[] }
  | { type: 'callout'; label: string; text: string };

export interface InlineSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
}

const CALLOUT_RE = /^(key takeaway|bottom line|next step|tip|recommendation|note)\s*:\s*(.+)$/i;
const HEADING_RE = /^#{1,4}\s+(.+)$/;
const BOLD_HEADING_RE = /^\*\*([^*]{2,64})\*\*:?\s*$/;
const BULLET_RE = /^(?:[-*•–—])\s+(.+)$/;
const NUMBERED_RE = /^(\d{1,2})[.)]\s+(.+)$/;

export function parseInlineSegments(input: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  const tokenRe = /(\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\*([^*\n]+)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: input.slice(lastIndex, match.index) });
    }
    if (match[2] !== undefined || match[3] !== undefined) {
      segments.push({ text: match[2] ?? match[3], bold: true });
    } else if (match[4] !== undefined) {
      segments.push({ text: match[4], code: true });
    } else if (match[5] !== undefined) {
      segments.push({ text: match[5], italic: true });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < input.length) {
    segments.push({ text: input.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ text: input }];
}

export function parseAssistantBlocks(rawContent: string): MessageBlock[] {
  const normalized = rawContent.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const blocks: MessageBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    const headingMatch = HEADING_RE.exec(trimmed);
    if (headingMatch) {
      blocks.push({ type: 'heading', text: headingMatch[1].replace(/\*\*/g, '').trim() });
      i += 1;
      continue;
    }

    const cleanForCallout = trimmed.replace(/^\*\*([^*]+)\*\*/, '$1');
    const calloutMatch = CALLOUT_RE.exec(cleanForCallout);
    if (calloutMatch) {
      blocks.push({
        type: 'callout',
        label: calloutMatch[1].trim(),
        text: calloutMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    const boldHeadingMatch = BOLD_HEADING_RE.exec(trimmed);
    if (boldHeadingMatch) {
      blocks.push({ type: 'heading', text: boldHeadingMatch[1].replace(/:$/, '').trim() });
      i += 1;
      continue;
    }

    const nextTrimmed = lines[i + 1]?.trim() ?? '';
    if (
      trimmed.endsWith(':') &&
      trimmed.length <= 64 &&
      (BULLET_RE.test(nextTrimmed) || NUMBERED_RE.test(nextTrimmed))
    ) {
      blocks.push({ type: 'heading', text: trimmed.slice(0, -1).replace(/\*\*/g, '').trim() });
      i += 1;
      continue;
    }

    if (BULLET_RE.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = BULLET_RE.exec(lines[i].trim());
        if (!m) break;
        items.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: 'bullets', items });
      continue;
    }

    if (NUMBERED_RE.test(trimmed)) {
      const items: { index: string; text: string }[] = [];
      while (i < lines.length) {
        const m = NUMBERED_RE.exec(lines[i].trim());
        if (!m) break;
        items.push({ index: m[1], text: m[2].trim() });
        i += 1;
      }
      blocks.push({ type: 'numbered', items });
      continue;
    }

    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        HEADING_RE.test(next) ||
        BOLD_HEADING_RE.test(next) ||
        BULLET_RE.test(next) ||
        NUMBERED_RE.test(next) ||
        CALLOUT_RE.test(next.replace(/^\*\*([^*]+)\*\*/, '$1'))
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}
