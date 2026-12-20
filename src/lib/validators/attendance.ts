import { z } from 'zod';

// ─── Attendance Schemas ──────────────────────────────────────────────

export const breakReasonEnum = z.enum([
  'Lunch Break',
  'Quick Break',
  'Stepping Out',
  'End of Shift',
]);

export const punchOutSchema = z.object({
  breakReason: breakReasonEnum,
});

export const deskPunchInSchema = z.object({
  employeeId: z.string().min(1, 'Employee ID is required'),
});

export const deskPunchOutSchema = z.object({
  employeeId: z.string().min(1, 'Employee ID is required'),
  breakReason: breakReasonEnum,
});

export const correctionSchema = z.object({
  sessionId: z.string().min(1, 'Session ID is required'),
  outAt: z.string().datetime({ message: 'Valid ISO datetime is required' }),
  breakReason: breakReasonEnum,
  correctionNote: z.string().min(1, 'Correction note is required').max(500),
});

const hhmm = z
  .string()
  .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Time must be HH:mm');

/** One whole punch (in + out) added by an admin to a past day. */
export const addPastPunchSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be in YYYY-MM-DD format'),
  inTime: hhmm,
  outTime: hhmm,
  endsNextDay: z.boolean().optional().default(false),
  breakReason: breakReasonEnum,
  note: z.string().trim().min(1, 'Add a note saying where these times came from').max(500),
});

export type PunchOutInput = z.infer<typeof punchOutSchema>;
export type DeskPunchInInput = z.infer<typeof deskPunchInSchema>;
export type DeskPunchOutInput = z.infer<typeof deskPunchOutSchema>;
export type CorrectionInput = z.infer<typeof correctionSchema>;
export type AddPastPunchInput = z.infer<typeof addPastPunchSchema>;
