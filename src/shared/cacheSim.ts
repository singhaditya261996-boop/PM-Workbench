/**
 * A model of how prefix caching applies to a sequence of calls, used to estimate what a
 * run will cost before spending anything. It is an estimate, not a measurement: the real
 * counters come back from the provider and are recorded on the run.
 */
export interface SimulatedCall {
  stageKey: string;
  /** The prompt as ordered blocks; `cacheable` marks the end of a prefix worth caching. */
  blocks: { text: string; cacheable: boolean }[];
  outputChars: number;
}

export interface CacheSimulation {
  calls: number;
  inputChars: number;
  outputChars: number;
  /** Characters served from a prefix an earlier call in the same run already wrote. */
  cacheReadChars: number;
  /** Characters written to the cache for a later call to reuse. */
  cacheWriteChars: number;
  /** Characters that are neither read from nor written to the cache. */
  uncachedChars: number;
  perCall: { stageKey: string; inputChars: number; cacheReadChars: number; cacheWriteChars: number }[];
}

/**
 * A call reads the longest prefix that an earlier call stored, writes the remainder of its
 * own longest cacheable prefix, and pays full price for everything after its last
 * breakpoint. Prefixes are compared exactly, as the provider compares them.
 */
export function simulatePrefixCache(calls: SimulatedCall[]): CacheSimulation {
  const stored = new Set<string>();
  const perCall: CacheSimulation['perCall'] = [];
  let inputChars = 0;
  let outputChars = 0;
  let cacheReadChars = 0;
  let cacheWriteChars = 0;
  let uncachedChars = 0;

  for (const call of calls) {
    const blocks = call.blocks.filter((block) => block.text.trim() !== '');
    const prefixes: string[] = [];
    let running = '';
    for (const block of blocks) {
      running += block.text;
      if (block.cacheable) prefixes.push(running);
    }
    const total = running.length;

    let read = 0;
    for (const prefix of prefixes) {
      if (stored.has(prefix) && prefix.length > read) read = prefix.length;
    }
    const longest = prefixes.length > 0 ? Math.max(...prefixes.map((p) => p.length)) : 0;
    const write = Math.max(0, longest - read);

    for (const prefix of prefixes) stored.add(prefix);

    inputChars += total;
    outputChars += call.outputChars;
    cacheReadChars += read;
    cacheWriteChars += write;
    uncachedChars += total - read - write;
    perCall.push({ stageKey: call.stageKey, inputChars: total, cacheReadChars: read, cacheWriteChars: write });
  }

  return { calls: calls.length, inputChars, outputChars, cacheReadChars, cacheWriteChars, uncachedChars, perCall };
}

/** A rough conversion. The exact figure comes from the provider's token counter. */
export const CHARS_PER_TOKEN_ESTIMATE = 4;

export function charsToTokens(chars: number): number {
  return Math.round(chars / CHARS_PER_TOKEN_ESTIMATE);
}
