import type { ImportKind } from './history-rows';

export const SAMPLE_CSV: Record<ImportKind, string> = {
  punches:
    'employee_code,date,punch_in,punch_out,break_reason\n' +
    'EMP001,2026-12-10,09:02,13:00,Lunch Break\n' +
    'EMP001,2026-12-10,13:45,18:10,End of Shift\n',
  revenue:
    'employee_code,date,time,amount,remark\n' +
    'EMP001,2026-12-10,11:30,5000,Walk-in customer\n' +
    'EMP001,2026-12-10,16:45,4500,Repeat order\n',
};
