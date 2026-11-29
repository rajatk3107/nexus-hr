import { describe, expect, it } from 'vitest';
import { generateAttendanceCsv, type CsvAttendanceRow } from '@/lib/exports/csv';

const base: CsvAttendanceRow = {
  employeeCode: 'APX-1',
  employeeName: 'Test',
  department: 'Eng',
  dateKey: '2026-11-01',
  dayStatus: 'CLOCKED_OUT',
  punches: 1,
  workedHours: '8.00',
  unavailableHours: '0.00',
  missingPunchFlag: false,
  correctionNote: '',
};

function firstDataRow(row: Partial<CsvAttendanceRow>) {
  return generateAttendanceCsv([{ ...base, ...row }]).split('\r\n')[1];
}

describe('attendance CSV export', () => {
  it.each(['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)', '\t=1+1', '\r=1+1'])(
    'neutralises spreadsheet formulas in user text: %j',
    (payload) => {
      const row = firstDataRow({ correctionNote: payload });
      const lastCell = row.slice(row.lastIndexOf(',') + 1).replace(/^"/, '');
      expect(lastCell.startsWith("'")).toBe(true);
    }
  );

  it('leaves ordinary text untouched', () => {
    expect(firstDataRow({ correctionNote: 'Verified with manager' })).toMatch(/,Verified with manager$/);
  });
});
