import { describe, it, expect } from 'vitest';
import {
  chunkedRanges,
  evenPages,
  oddPages,
  parsePageRanges,
} from '../../src/lib/pdf/rangeParser';
import { RangeParseError } from '../../src/lib/pdf/types';

/** The spec's mandated combinatorial matrix for split-range syntax. */
describe('parsePageRanges — positive cases', () => {
  it('parses a single page', () => {
    expect(parsePageRanges('3', 5).pages).toEqual([3]);
  });

  it('parses a simple range', () => {
    expect(parsePageRanges('1-3', 5).pages).toEqual([1, 2, 3]);
  });

  it('parses the spec example "1-3, 5, 8-12"', () => {
    const parsed = parsePageRanges('1-3, 5, 8-12', 12);
    expect(parsed.pages).toEqual([1, 2, 3, 5, 8, 9, 10, 11, 12]);
    expect(parsed.groups).toEqual([[1, 2, 3], [5], [8, 9, 10, 11, 12]]);
  });

  it('tolerates arbitrary whitespace everywhere', () => {
    expect(parsePageRanges('  1 - 3 ,  5 ,8- 9 ', 10).pages).toEqual([1, 2, 3, 5, 8, 9]);
  });

  it('accepts the full document range', () => {
    expect(parsePageRanges('1-5', 5).pages).toEqual([1, 2, 3, 4, 5]);
  });

  it('accepts duplicates in the user’s requested order', () => {
    expect(parsePageRanges('2, 2, 4', 5).pages).toEqual([2, 2, 4]);
  });

  it('keeps group structure for one-file-per-range splits', () => {
    expect(parsePageRanges('4, 1-2, 5', 5).groups).toEqual([[4], [1, 2], [5]]);
  });

  it('handles single-page documents', () => {
    expect(parsePageRanges('1', 1).pages).toEqual([1]);
  });
});

describe('parsePageRanges — negative cases (typed errors)', () => {
  const expectError = (input: string, pageCount: number, code: string) => {
    try {
      parsePageRanges(input, pageCount);
      expect.fail(`expected "${input}" to throw ${code}`);
    } catch (error) {
      expect(error).toBeInstanceOf(RangeParseError);
      expect((error as RangeParseError).code).toBe(code);
      expect((error as RangeParseError).message.length).toBeGreaterThan(5);
    }
  };

  it('rejects empty input', () => {
    expectError('', 5, 'empty');
    expectError('   ', 5, 'empty');
  });

  it('rejects dangling separators', () => {
    expectError(',', 5, 'syntax');
    expectError('1,', 5, 'syntax');
    expectError(',1', 5, 'syntax');
    expectError('1,,2', 5, 'syntax');
  });

  it.each(['abc', '1.5', '1a', 'a-3', '1-#', '1--3', '1-', '-abc', '--'])(
    'rejects syntax junk: %s',
    (input) => {
      expectError(input, 10, 'syntax');
    },
  );

  it('rejects page 0 (pages start at 1)', () => {
    expectError('0', 5, 'zero');
    expectError('0-3', 5, 'zero');
    expectError('1-0', 5, 'zero');
  });

  it('rejects negative pages', () => {
    expectError('-5', 5, 'negative');
  });

  it.each([
    ['999', 'out-of-range'],
    ['999-1000', 'out-of-range'],
    ['6', 'out-of-range'],
    ['3-999', 'out-of-range'],
    ['1-3, 99', 'out-of-range'],
  ])('rejects out-of-range: %s', (input, code) => {
    expectError(input, 5, code);
  });

  it('rejects reversed ranges', () => {
    expectError('5-2', 5, 'reversed');
    expectError('3-1', 10, 'reversed');
  });

  it('rejects absurd magnitudes before parsing', () => {
    expectError('12345678901', 5, 'out-of-range');
  });

  it('error messages are human-actionable', () => {
    expect(() => parsePageRanges('5-2', 5)).toThrow('reversed range');
    expect(() => parsePageRanges('0', 5)).toThrow('pages start at 1');
  });
});

describe('chunkedRanges (split every N)', () => {
  it('chunks evenly with a remainder group', () => {
    expect(chunkedRanges(5, 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('chunks evenly without remainder', () => {
    expect(chunkedRanges(6, 2)).toEqual([[1, 2], [3, 4], [5, 6]]);
  });

  it('every larger than pageCount yields one group', () => {
    expect(chunkedRanges(3, 10)).toEqual([[1, 2, 3]]);
  });

  it('rejects zero and non-integer N', () => {
    expect(() => chunkedRanges(5, 0)).toThrow(RangeParseError);
    expect(() => chunkedRanges(5, 1.5)).toThrow(RangeParseError);
    expect(() => chunkedRanges(5, -2)).toThrow(RangeParseError);
  });

  it('empty document yields no groups', () => {
    expect(chunkedRanges(0, 2)).toEqual([]);
  });
});

describe('odd/even page selection', () => {
  it('odd pages are 1,3,5…', () => {
    expect(oddPages(5)).toEqual([1, 3, 5]);
    expect(oddPages(6)).toEqual([1, 3, 5]);
  });

  it('even pages are 2,4,6…', () => {
    expect(evenPages(6)).toEqual([2, 4, 6]);
    expect(evenPages(5)).toEqual([2, 4]);
  });
});
