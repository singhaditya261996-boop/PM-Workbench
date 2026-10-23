export type DiffLine = { kind: 'same' | 'added' | 'removed'; text: string };

/** Small line-level LCS diff, enough to show what changed between two versions. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split('\n');
  const b = after.split('\n');
  const n = a.length;
  const m = b.length;
  const table: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      const row = table[i] as number[];
      const next = table[i + 1] as number[];
      row[j] = a[i] === b[j] ? (next[j + 1] as number) + 1 : Math.max(next[j] as number, row[j + 1] as number);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', text: a[i] as string });
      i += 1;
      j += 1;
    } else if ((table[i + 1]?.[j] ?? 0) >= (table[i]?.[j + 1] ?? 0)) {
      out.push({ kind: 'removed', text: a[i] as string });
      i += 1;
    } else {
      out.push({ kind: 'added', text: b[j] as string });
      j += 1;
    }
  }
  while (i < n) {
    out.push({ kind: 'removed', text: a[i] as string });
    i += 1;
  }
  while (j < m) {
    out.push({ kind: 'added', text: b[j] as string });
    j += 1;
  }
  return out;
}

export function docToText(doc: {
  title: string;
  summary: string;
  sections: { heading: string; body: string }[];
  limitations: string[];
  openQuestions: string[];
}): string {
  const lines = [`# ${doc.title}`, '', doc.summary, ''];
  for (const section of doc.sections) {
    lines.push(`## ${section.heading}`, '', ...section.body.split('\n'), '');
  }
  if (doc.limitations.length > 0) lines.push('## Limitations', '', ...doc.limitations.map((l) => `- ${l}`), '');
  if (doc.openQuestions.length > 0) lines.push('## Open questions', '', ...doc.openQuestions.map((q) => `- ${q}`), '');
  return lines.join('\n');
}
