import { RangeParseError } from './types';

/**
 * Page-range grammar for split/extract operations: a comma-separated list of
 * single pages ("5") and inclusive ranges ("1-3"), tolerant of whitespace:
 *
 *   "1-3, 5, 8-12"  ->  [[1,2,3], [5], [8,9,10,11,12]]
 *
 * Errors are typed (`RangeParseError`) with actionable UI messages covering
 * every negative case: empty input, junk syntax, page 0, negatives,
 * out-of-bounds pages, and reversed ranges. Duplicates are allowed on
 * purpose (a user asking for "2, 2" wants that page twice — e.g. printing).
 */

const TOKEN_SEPARATOR = /,/;
const RANGE_SEPARATOR = '-';
const WHITESPACE = /\s+/g;

export interface ParsedRange {
  /** 1-based page numbers, in the user's order, duplicates preserved. */
  pages: number[];
  /** Group boundaries aligned with `pages` (one entry per comma token). */
  groups: number[][];
}

export function parsePageRanges(input: string, pageCount: number): ParsedRange {
  const normalized = input.replace(WHITESPACE, '');
  if (normalized.length === 0) {
    throw new RangeParseError('empty', '');
  }

  const rawTokens = normalized.split(TOKEN_SEPARATOR);
  const groups: number[][] = [];
  const pages: number[] = [];

  for (const rawToken of rawTokens) {
    const token = rawToken;
    if (token.length === 0) {
      throw new RangeParseError('syntax', '""');
    }

    const parts = token.split(RANGE_SEPARATOR);
    if (parts[0]!.length === 0) {
      // Leading hyphen: "-5" is a negative page (clearer error than syntax),
      // anything else ("-abc", "1--3") is junk syntax.
      if (parts.length === 2 && /^\d+$/.test(parts[1] ?? '')) {
        throw new RangeParseError('negative', `"${token}"`);
      }
      throw new RangeParseError('syntax', `"${token}"`);
    }
    if (parts.slice(1).some((part) => part.length === 0)) {
      // Trailing or doubled hyphen: "1-", "1--3", "5-".
      throw new RangeParseError('syntax', `"${token}"`);
    }

    let start: number;
    let end: number;
    if (parts.length === 1) {
      start = parsePageNumber(parts[0]!, token);
      end = start;
    } else if (parts.length === 2) {
      start = parsePageNumber(parts[0]!, token);
      end = parsePageNumber(parts[1]!, token);
    } else {
      throw new RangeParseError('syntax', `"${token}"`);
    }

    if (start === 0 || end === 0) {
      throw new RangeParseError('zero', `"${token}"`);
    }
    if (start < 0 || end < 0) {
      throw new RangeParseError('negative', `"${token}"`);
    }
    if (end < start) {
      throw new RangeParseError('reversed', `"${token}"`);
    }
    if (start > pageCount || end > pageCount) {
      throw new RangeParseError('out-of-range', `"${token}"`);
    }

    const group: number[] = [];
    for (let page = start; page <= end; page++) {
      group.push(page);
      pages.push(page);
    }
    groups.push(group);
  }

  return { pages, groups };
}

/** Split the document into `every`-sized chunks; used by "split every N". */
export function chunkedRanges(pageCount: number, every: number): number[][] {
  if (!Number.isInteger(every) || every < 1) {
    throw new RangeParseError('syntax', `${every}`);
  }
  if (pageCount < 1) {
    return [];
  }
  const groups: number[][] = [];
  for (let start = 1; start <= pageCount; start += every) {
    const group: number[] = [];
    for (let page = start; page < start + every && page <= pageCount; page++) {
      group.push(page);
    }
    groups.push(group);
  }
  return groups;
}

export function oddPages(pageCount: number): number[] {
  const pages: number[] = [];
  for (let page = 1; page <= pageCount; page += 2) pages.push(page);
  return pages;
}

export function evenPages(pageCount: number): number[] {
  const pages: number[] = [];
  for (let page = 2; page <= pageCount; page += 2) pages.push(page);
  return pages;
}

function parsePageNumber(part: string, token: string): number {
  if (!/^\d+$/.test(part)) {
    throw new RangeParseError('syntax', `"${token}"`);
  }
  // Guard against absurd magnitudes before parsing (still a syntax error to
  // the user, but avoids float precision surprises for 30-digit inputs).
  if (part.length > 9) {
    throw new RangeParseError('out-of-range', `"${token}"`);
  }
  const value = Number.parseInt(part, 10);
  if (value === 0) {
    throw new RangeParseError('zero', `"${token}"`);
  }
  return value;
}
