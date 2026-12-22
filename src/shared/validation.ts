import { z } from 'zod';
import { AppError } from './app-error.ts';

const MAX_INTEGER = 2_147_483_647; // Upper bound of the PostgreSQL INTEGER type.
const MAX_NUMBER_OF_PAGES = 50_000;

z.config(z.locales.pt());

/** Trimmed text that PostgreSQL can store: it rejects the NUL character. */
export const text = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength, `Use no máximo ${maxLength} caracteres.`)
    .refine((value) => !value.includes('\0'), 'O texto contém caracteres inválidos.');

export const requiredText = (maxLength: number, message: string) => text(maxLength).min(1, message);

export const id = z.int().positive().max(MAX_INTEGER);

export const idParam = z.object({ id: z.coerce.number().pipe(id) });

export const pageNumber = z
  .int('Informe um número inteiro.')
  .min(1, 'Informe uma página a partir de 1.')
  .max(MAX_NUMBER_OF_PAGES, `Informe no máximo ${MAX_NUMBER_OF_PAGES} páginas.`);

export const listQuery = z.object({
  search: text(100).default(''),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export type ListQuery = z.infer<typeof listQuery>;

export const PAGE_SIZE = 20;

export const paginated = <Item extends z.ZodType>(item: Item) =>
  z.object({ items: z.array(item), total: z.int(), page: z.int(), pageSize: z.int() });

/** Validates external input, reporting only the first problem of each field. */
export function parse<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;

  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[issue.path.join('.')] ??= issue.message;

  throw new AppError('validation', 'VALIDATION_ERROR', 'Confira os dados informados.', { fields });
}
