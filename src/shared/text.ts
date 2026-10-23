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

export type ExcerptVerification = 'verified' | 'not_verified' | 'no_excerpt';

export interface ExcerptCheckResult {
  result: ExcerptVerification;
  /** Character offset of the match in the normalised source text, when verified. */
  index: number | null;
  reason?: string;
}

/**
 * An excerpt counts as verified when it is an exact substring of the cited source
 * after whitespace normalisation. Typographic folding is applied as a second pass so a
 * curly-quote substitution does not masquerade as a fabricated quote; the first pass is
 * the authoritative exact check.
 */
export function verifyExcerpt(excerpt: string | null | undefined, sourceContent: string | null | undefined): ExcerptCheckResult {
  if (excerpt === null || excerpt === undefined || excerpt.trim() === '') {
    return { result: 'no_excerpt', index: null };
  }
  if (sourceContent === null || sourceContent === undefined) {
    return { result: 'not_verified', index: null, reason: 'cited source content is unavailable' };
  }
  const needle = normalizeWhitespace(excerpt);
  const haystack = normalizeWhitespace(sourceContent);
  if (needle.length < 12) {
    return {
      result: 'not_verified',
      index: null,
      reason: 'excerpt is too short to verify (minimum 12 characters after normalisation)',
    };
  }
  const exact = haystack.indexOf(needle);
  if (exact >= 0) return { result: 'verified', index: exact };

  const loose = normalizeForComparison(sourceContent).indexOf(normalizeForComparison(excerpt));
  if (loose >= 0) {
    return {
      result: 'verified',
      index: loose,
      reason: 'matched after folding typographic quotes and dashes',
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
