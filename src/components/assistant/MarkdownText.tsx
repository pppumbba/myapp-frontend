import type { ReactNode } from 'react';

/**
 * The little Markdown the assistant writes, drawn as React elements (never as HTML, so nothing
 * in a reply can run): paragraphs, - and 1. lists, | tables |, **bold**, *italic* and `code`.
 * Anything else shows as the plain text it is.
 */
export function MarkdownText({ text }: { text: string }) {
  return <div className="space-y-2.5 text-sm leading-6 text-primary">{blocks(text)}</div>;
}

const isTableRow = (line: string) => /^\s*\|.*\|\s*$/.test(line);
const isDivider = (line: string) => /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes('-');
const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const bullet = /^\s*[-*•]\s+(.*)$/;
const numbered = /^\s*\d+[.)]\s+(.*)$/;

function blocks(text: string): ReactNode[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    // A table: a header row, a --- divider, then rows.
    if (isTableRow(line) && i + 1 < lines.length && isDivider(lines[i + 1])) {
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]));
      out.push(
        <div key={out.length} className="overflow-x-auto rounded-lg ring-1 ring-secondary">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-secondary">
              <tr>{head.map((h, k) => <th key={k} className="px-3 py-2 font-semibold whitespace-nowrap text-secondary">{inline(h)}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-secondary">
              {rows.map((r, j) => (
                <tr key={j}>{head.map((_, k) => <td key={k} className="px-3 py-2 align-top">{inline(r[k] ?? '')}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    // A list: consecutive - or 1. lines.
    const kind = bullet.test(line) ? bullet : numbered.test(line) ? numbered : null;
    if (kind) {
      const items: string[] = [];
      while (i < lines.length && kind.test(lines[i])) items.push(kind.exec(lines[i++])![1]);
      const List = kind === bullet ? 'ul' : 'ol';
      out.push(
        <List key={out.length} className={kind === bullet ? 'list-disc space-y-1 pl-5' : 'list-decimal space-y-1 pl-5'}>
          {items.map((item, k) => <li key={k}>{inline(item)}</li>)}
        </List>,
      );
      continue;
    }
    // A paragraph: lines up to a blank one or another block; a # heading reads as bold.
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !bullet.test(lines[i]) && !numbered.test(lines[i]) && !isTableRow(lines[i])) para.push(lines[i++]);
    const heading = /^#{1,6}\s+(.*)$/.exec(para[0] ?? '');
    out.push(
      <p key={out.length} className={heading ? 'font-semibold' : undefined}>
        {para.map((p, k) => (
          <span key={k}>
            {k > 0 && <br />}
            {inline(k === 0 && heading ? heading[1] : p)}
          </span>
        ))}
      </p>,
    );
  }
  return out;
}

/** **bold**, *italic* and `code` inside a line. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g).map((part, k) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={k} className="font-semibold">{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={k} className="rounded bg-secondary px-1 py-0.5 text-xs">{part.slice(1, -1)}</code>;
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={k}>{part.slice(1, -1)}</em>;
    return part;
  });
}
