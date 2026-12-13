import { describe, it, expect } from 'vitest';
import { parseCsv } from '@/lib/imports/csv-parse';

describe('parseCsv', () => {
  it('strips BOM, handles CRLF, quotes and drops blank lines', () => {
    expect(parseCsv('﻿a,b\r\n1,"x, y"\r\n\r\n')).toEqual([
      ['a', 'b'],
      ['1', 'x, y'],
    ]);
  });
  it('handles escaped quotes', () => {
    expect(parseCsv('"he said ""hi"""')).toEqual([['he said "hi"']]);
  });
  it('handles LF endings, no trailing newline and newlines inside quotes', () => {
    expect(parseCsv('a,b\n"l1\nl2",c')).toEqual([
      ['a', 'b'],
      ['l1\nl2', 'c'],
    ]);
  });
  it('keeps empty cells and returns [] for empty input', () => {
    expect(parseCsv('a,,c\n')).toEqual([['a', '', 'c']]);
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('\n\r\n')).toEqual([]);
  });
  it('drops lines whose cells are all empty (Excel trailing commas)', () => {
    expect(parseCsv('a,b\r\n1,2\r\n,,,\r\n , ,\r\n,,,')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});
