import { describe, it, expect } from 'vitest';
import { parseCsv } from '@/lib/imports/csv-parse';
import {
  readPunchRows,
  readRevenueRows,
  findOverlaps,
  type PunchRow,
} from '@/lib/imports/history-rows';
import { SAMPLE_CSV } from '@/lib/imports/samples';

const H = 'employee_code,date,punch_in,punch_out,break_reason';
const punches = (...lines: string[]) => readPunchRows(parseCsv([H, ...lines].join('\n')));

describe('readPunchRows', () => {
  it('parses a valid row, normalising code and times', () => {
    const r = punches(' apx-101 ,2026-12-10,9:02,13:00,lunch break');
    expect(r.errors).toEqual([]);
    expect(r.rows).toEqual([
      {
        row: 2,
        employeeCode: 'APX-101',
        dateKey: '2026-12-10',
        punchIn: '09:02',
        punchOut: '13:00',
        breakReason: 'Lunch Break',
      },
    ]);
  });
  it('allows empty break reason as null', () => {
    expect(punches('A,2026-12-10,09:00,10:00,').rows[0].breakReason).toBeNull();
  });
  it('rejects punch_out <= punch_in', () => {
    const r = punches('A,2026-12-10,09:00,09:00,');
    expect(r.rows).toEqual([]);
    expect(r.errors).toEqual([{ row: 2, message: 'Punch out must be after punch in' }]);
  });
  it('rejects invalid time, date, break reason', () => {
    expect(punches('A,2026-12-10,25:00,26:00,').errors[0].message).toBe('Invalid time (use 24-hour HH:MM)');
    expect(punches('A,2026-12-10,09:00,9:5,').errors[0].message).toBe('Invalid time (use 24-hour HH:MM)');
    expect(punches('A,2026-02-30,09:00,10:00,').errors[0].message).toBe('Invalid date (use YYYY-MM-DD)');
    expect(punches('A,12/10/2026,09:00,10:00,').errors[0].message).toBe('Invalid date (use YYYY-MM-DD)');
    expect(punches('A,2026-12-10,09:00,10:00,Coffee').errors[0].message).toBe(
      'Unknown break reason',
    );
  });
  it('rejects missing employee code', () => {
    expect(punches(' ,2026-12-10,09:00,10:00,').errors[0].message).toBe(
      'Employee code is required',
    );
  });
  it('accepts reordered columns and extra columns', () => {
    const t = parseCsv(
      'notes,break_reason,Punch_Out ,punch_in,DATE,employee_code\nhi,,17:00,09:00,2026-12-10,a',
    );
    const r = readPunchRows(t);
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({ employeeCode: 'A', punchIn: '09:00', punchOut: '17:00' });
  });
  it('parses without the optional break_reason column', () => {
    const r = readPunchRows(parseCsv('employee_code,date,punch_in,punch_out\nA,2026-12-10,09:00,10:00'));
    expect(r.errors).toEqual([]);
    expect(r.rows[0].breakReason).toBeNull();
  });
  it('ignores Excel trailing empty rows', () => {
    const r = punches('A,2026-12-10,09:00,10:00,', ',,,,\r', ',,,,');
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(1);
  });
  it('reports a missing column', () => {
    const r = readPunchRows(parseCsv('employee_code,date,punch_in,break_reason\nA,2026-12-10,09:00,'));
    expect(r.headerError).toBe('Missing column: punch_out');
    expect(r.rows).toEqual([]);
  });
  it('handles empty and header-only tables', () => {
    expect(readPunchRows([])).toEqual({ rows: [], errors: [], headerError: 'File is empty' });
    expect(punches()).toEqual({ rows: [], errors: [] });
  });
  it('numbers rows by parsed line, header is row 1 (blank lines not counted)', () => {
    const r = punches('A,2026-12-10,09:00,10:00,', '', 'A,2026-12-10,bad,10:00,');
    expect(r.errors).toEqual([{ row: 3, message: 'Invalid time (use 24-hour HH:MM)' }]);
  });
});

describe('findOverlaps', () => {
  const mk = (row: number, code: string, d: string, i: string, o: string): PunchRow => ({
    row,
    employeeCode: code,
    dateKey: d,
    punchIn: i,
    punchOut: o,
    breakReason: null,
  });
  it('flags the later overlapping row', () => {
    const errs = findOverlaps([
      mk(2, 'A', '2026-12-10', '09:00', '13:00'),
      mk(3, 'a', '2026-12-10', '12:30', '17:00'),
    ]);
    expect(errs).toHaveLength(1);
    expect(errs[0].row).toBe(3);
  });
  it('ignores different dates, other employees and touching sessions', () => {
    expect(
      findOverlaps([
        mk(2, 'A', '2026-12-10', '09:00', '13:00'),
        mk(3, 'A', '2026-12-11', '09:00', '13:00'),
        mk(4, 'B', '2026-12-10', '09:00', '13:00'),
        mk(5, 'A', '2026-12-10', '13:00', '14:00'),
      ]),
    ).toEqual([]);
  });
});

describe('readRevenueRows', () => {
  const rv = (...lines: string[]) =>
    readRevenueRows(parseCsv(['employee_code,date,amount,remark', ...lines].join('\n')));
  it('parses valid rows', () => {
    const r = rv('a,2026-12-10, 5000 ,Walk-in');
    expect(r.rows).toEqual([
      { row: 2, employeeCode: 'A', dateKey: '2026-12-10', time: null, amount: 5000, remark: 'Walk-in' },
    ]);
  });
  it('reads an optional time column', () => {
    const t = (line: string) =>
      readRevenueRows(parseCsv(['employee_code,date,time,amount,remark', line].join('\n')));
    expect(t('A,2026-12-10,9:05,100,x').rows[0].time).toBe('09:05');
    expect(t('A,2026-12-10,,100,x').rows[0].time).toBeNull();
    expect(t('A,2026-12-10,25:00,100,x').errors[0].message).toBe('Invalid time (use 24-hour HH:MM)');
  });
  it('rejects bad amounts', () => {
    for (const a of ['abc', '0', '-5', '10.005', '"1,500"', '']) {
      const r = rv(`A,2026-12-10,${a},x`);
      expect(r.rows, a).toEqual([]);
      expect(r.errors, a).toHaveLength(1);
    }
  });
  it('accepts quoted decimal', () => {
    expect(rv('A,2026-12-10,"1500.50",').rows[0].amount).toBe(1500.5);
  });
  it('rejects remark over 500 chars and bad date', () => {
    expect(rv(`A,2026-12-10,5,${'x'.repeat(501)}`).errors[0].message).toMatch(/500/);
    expect(rv(`A,2026-12-10,5,${'x'.repeat(500)}`).errors).toEqual([]);
    expect(rv('A,2026-02-30,5,').errors[0].message).toBe('Invalid date (use YYYY-MM-DD)');
  });
  it('parses without the optional remark column', () => {
    const r = readRevenueRows(parseCsv('employee_code,date,amount\nA,2026-12-10,5'));
    expect(r.errors).toEqual([]);
    expect(r.rows[0].remark).toBe('');
  });
  it('ignores Excel trailing empty rows', () => {
    expect(readRevenueRows(parseCsv('employee_code,date,amount,remark\r\nA,2026-12-10,5,x\r\n,,,\r\n,,,')).errors).toEqual([]);
  });
  it('reports missing column', () => {
    expect(readRevenueRows(parseCsv('employee_code,date,remark\nA,2026-12-10,')).headerError).toBe(
      'Missing column: amount',
    );
  });
});

describe('SAMPLE_CSV', () => {
  it('round-trips with zero errors', () => {
    const p = readPunchRows(parseCsv(SAMPLE_CSV.punches));
    expect(p.errors).toEqual([]);
    expect(p.headerError).toBeUndefined();
    expect(p.rows).toHaveLength(2);
    expect(findOverlaps(p.rows)).toEqual([]);
    const r = readRevenueRows(parseCsv(SAMPLE_CSV.revenue));
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(2);
  });
  it('matches the spec exactly', () => {
    expect(SAMPLE_CSV.punches).toBe(
      'employee_code,date,punch_in,punch_out,break_reason\nEMP001,2026-12-10,09:02,13:00,Lunch Break\nEMP001,2026-12-10,13:45,18:10,End of Shift\n',
    );
    expect(SAMPLE_CSV.revenue).toBe(
      'employee_code,date,time,amount,remark\nEMP001,2026-12-10,11:30,5000,Walk-in customer\nEMP001,2026-12-10,16:45,4500,Repeat order\n',
    );
  });
});
