/** Whitespace-insensitive text utilities shared by the deterministic checks and the UI. */

export function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/gu, ' ').trim();
}

/** Loose normalisation also folding the typographic characters models tend to substitute. */
export function normalizeForComparison(value: string): string {
  return normalizeWhitespace(
    value
      .replace(/[‘’‛′]/gu, "'")
      .replace(/[“”‟″]/gu, '"')
      .replace(/[‐‑‒–—―]/gu, '-')
      .replace(/…/gu, '...')
      .replace(/ /gu, ' '),
  ).toLowerCase();
}

export type ExcerptVerification = 'verified' | 'not_verified' | 'unverifiable' | 'no_excerpt';

export interface ExcerptCheckResult {
  result: ExcerptVerification;
  /** Character offset of the match in the normalised source text, when verified. */
  index: number | null;
  reason?: string;
}

export interface VerifyExcerptOptions {
  /**
   * The whole stored source, when the text passed as `sourceContent` is only the portion
   * admitted to a run by the context budget. A quotation found here but not there is
   * `unverifiable`: it exists in the source, but the agent was never shown it, so the
   * check can neither confirm nor condemn it.
   */
  fullContent?: string | null;
}

function findIn(haystack: string, excerpt: string): { index: number; loose: boolean } | null {
  const exact = normalizeWhitespace(haystack).indexOf(normalizeWhitespace(excerpt));
  if (exact >= 0) return { index: exact, loose: false };
  const loose = normalizeForComparison(haystack).indexOf(normalizeForComparison(excerpt));
  return loose >= 0 ? { index: loose, loose: true } : null;
}

/**
 * An excerpt counts as verified when it is an exact substring of the text the agent was
 * actually shown, after whitespace normalisation. Typographic folding is applied as a
 * second pass so a curly-quote substitution does not masquerade as a fabricated quote;
 * the first pass is the authoritative exact check.
 */
export function verifyExcerpt(
  excerpt: string | null | undefined,
  sourceContent: string | null | undefined,
  options: VerifyExcerptOptions = {},
): ExcerptCheckResult {
  if (excerpt === null || excerpt === undefined || excerpt.trim() === '') {
    return { result: 'no_excerpt', index: null };
  }
  if (sourceContent === null || sourceContent === undefined) {
    return { result: 'not_verified', index: null, reason: 'cited source content is unavailable' };
  }
  if (normalizeWhitespace(excerpt).length < 12) {
    return {
      result: 'not_verified',
      index: null,
      reason: 'excerpt is too short to verify (minimum 12 characters after normalisation)',
    };
  }

  const admitted = findIn(sourceContent, excerpt);
  if (admitted) {
    return {
      result: 'verified',
      index: admitted.index,
      ...(admitted.loose ? { reason: 'matched after folding typographic quotes and dashes' } : {}),
    };
  }

  const full = options.fullContent;
  if (full !== null && full !== undefined && full !== sourceContent && findIn(full, excerpt)) {
    return {
      result: 'unverifiable',
      index: null,
      reason:
        'the text is in the stored source but beyond the portion admitted to this run by the context budget, so the agent cannot have read it',
    };
  }

  return { result: 'not_verified', index: null, reason: 'excerpt is not present in the cited source' };
}

/** Locate an excerpt inside the raw source text so the UI can highlight it. */
export function locateExcerpt(excerpt: string, sourceContent: string): { start: number; end: number } | null {
  const direct = sourceContent.indexOf(excerpt);
  if (direct >= 0) return { start: direct, end: direct + excerpt.length };

  // Walk the raw text building a whitespace-normalised projection, then map back.
  const needle = normalizeWhitespace(excerpt);
  if (!needle) return null;
  const offsets: number[] = [];
  let normalised = '';
  let pendingSpace = false;
  for (let i = 0; i < sourceContent.length; i += 1) {
    const ch = sourceContent[i] as string;
    if (/\s/u.test(ch)) {
      pendingSpace = normalised.length > 0;
      continue;
    }
    if (pendingSpace) {
      offsets.push(i);
      normalised += ' ';
      pendingSpace = false;
    }
    offsets.push(i);
    normalised += ch;
  }
  const at = normalised.indexOf(needle);
  if (at < 0) return null;
  const start = offsets[at];
  const lastIndex = at + needle.length - 1;
  const lastStart = offsets[lastIndex];
  if (start === undefined || lastStart === undefined) return null;
  return { start, end: lastStart + 1 };
}
