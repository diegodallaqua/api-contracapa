import { z } from 'zod';

/** Readers only see the ones that are ready. The unavailable ones were given up. */
export const reviewSchema = z.object({
  status: z.enum(['pending', 'ready', 'unavailable', 'hidden']),
  text: z.string().nullable(),
  llmModel: z.string().nullable(),
});

export type Review = z.infer<typeof reviewSchema>;
