import type { SalaryResult } from '@/lib/domain/salary';
import type { EditableEmployee } from '@/components/modals/EmployeeSalaryModal';

export interface EmployeeDetailResponse {
  employee: EditableEmployee & {
    avatarInitials: string;
    avatarColor: string;
    isActive: boolean;
    computedSalary: SalaryResult;
  };
  live: {
    status: 'working' | 'break' | 'out';
    workedTodaySec: number;
    breakTodaySec: number;
    lastBreakReason: string | null;
    sessions: Array<{
      sessionId: string;
      inAt: string;
      outAt: string | null;
      workedSec: number;
      breakReason: string | null;
      breakDurationSec: number;
      source: string;
      operatorName: string | null;
    }>;
  };
  month: string;
  monthMetrics: {
    daysPresentMonth: number;
    daysAbsentMonth: number;
    priorMonthWorkedSec: number;
    priorMonthBreakSec: number;
    monthWorkedSec: number;
    monthBreakSec: number;
  };
  dailyLogs: Array<{
    dayId: string;
    dateKey: string;
    dayStatus: string;
    punches: number;
    totalWorkedSec: number;
    totalUnavailableSec: number;
    missingPunchFlag: boolean;
    correctionNote: string | null;
    sessions: Array<{
      sessionId: string;
      inAt: string;
      outAt: string | null;
    }>;
  }>;
}
