/**
 * Context budget. Caps are configurable constants: anything beyond them is omitted and
 * the omission is recorded on the source and on the run, so no output can describe
 * truncated material as fully reviewed.
 */
export interface BudgetConfig {
  maxSourceChars: number;
  maxRunChars: number;
}

export const DEFAULT_BUDGET: BudgetConfig = {
  maxSourceChars: 24_000,
  maxRunChars: 120_000,
};

export interface TruncationRecord {
  truncated: boolean;
  originalLength: number;
  includedLength: number;
  omittedLength: number;
  note: string | null;
}

export function applySourceCap(content: string, maxSourceChars: number): { text: string; record: TruncationRecord } {
  const originalLength = content.length;
  if (originalLength <= maxSourceChars) {
    return {
      text: content,
      record: { truncated: false, originalLength, includedLength: originalLength, omittedLength: 0, note: null },
    };
  }
  const text = content.slice(0, maxSourceChars);
  const omittedLength = originalLength - maxSourceChars;
  return {
    text,
    record: {
      truncated: true,
      originalLength,
      includedLength: maxSourceChars,
      omittedLength,
      note: `First ${maxSourceChars.toLocaleString('en-GB')} of ${originalLength.toLocaleString('en-GB')} characters stored for analysis; ${omittedLength.toLocaleString('en-GB')} characters were omitted (per-source cap).`,
    },
  };
}

export interface BudgetedSource {
  id: string;
  title: string;
  content: string;
}

export interface BudgetedSourceResult extends BudgetedSource {
  record: TruncationRecord;
  /** True when the source was dropped entirely because the run cap was already reached. */
  excluded: boolean;
}

export interface RunBudgetResult {
  sources: BudgetedSourceResult[];
  totalChars: number;
  omittedChars: number;
  notes: string[];
}

/**
 * Apply the per-source cap, then the per-run cap in the order sources are supplied.
 * A source that cannot be admitted at all is marked excluded rather than silently dropped.
 */
export function applyRunBudget(sources: BudgetedSource[], config: BudgetConfig = DEFAULT_BUDGET): RunBudgetResult {
  const out: BudgetedSourceResult[] = [];
  const notes: string[] = [];
  let used = 0;
  let omitted = 0;

  for (const source of sources) {
    const capped = applySourceCap(source.content, config.maxSourceChars);
    if (capped.record.truncated) {
      notes.push(`${source.title} (${source.id}): ${capped.record.note}`);
      omitted += capped.record.omittedLength;
    }
    const remaining = config.maxRunChars - used;
    if (remaining <= 0) {
      out.push({ ...source, content: '', record: capped.record, excluded: true });
      omitted += capped.text.length;
      notes.push(
        `${source.title} (${source.id}) was excluded from this run: the per-run context cap of ${config.maxRunChars.toLocaleString('en-GB')} characters was already reached.`,
      );
      continue;
    }
    if (capped.text.length > remaining) {
      const text = capped.text.slice(0, remaining);
      const extraOmitted = capped.text.length - remaining;
      omitted += extraOmitted;
      used += text.length;
      notes.push(
        `${source.title} (${source.id}) was cut to ${remaining.toLocaleString('en-GB')} characters by the per-run context cap; ${extraOmitted.toLocaleString('en-GB')} further characters were omitted.`,
      );
      out.push({
        ...source,
        content: text,
        excluded: false,
        record: {
          truncated: true,
          originalLength: capped.record.originalLength,
          includedLength: text.length,
          omittedLength: capped.record.originalLength - text.length,
          note: `${text.length.toLocaleString('en-GB')} of ${capped.record.originalLength.toLocaleString('en-GB')} characters included in this run.`,
        },
      });
      continue;
    }
    used += capped.text.length;
    out.push({ ...source, content: capped.text, record: capped.record, excluded: false });
  }

  return { sources: out, totalChars: used, omittedChars: omitted, notes };
}
