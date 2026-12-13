import { z } from 'zod';

export const importRequestSchema = z.object({
  csv: z.string({ message: 'csv must be a string' }),
  mode: z.enum(['preview', 'commit']),
  conflictMode: z.enum(['skip', 'replace']).optional(),
});

export type ImportRequestInput = z.infer<typeof importRequestSchema>;
