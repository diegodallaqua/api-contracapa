import { Prisma } from '../generated/prisma/client.ts';

/** Lower-cases and removes accents, so that "memorias" and "Memórias" are the same text. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** SQL counterpart of `normalizeText`. */
export function normalizedSql(expression: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`trim(lower(regexp_replace(normalize(${expression}, NFD), '[\\u0300-\\u036f]', '', 'g')))`;
}

/** One LIKE pattern per word, so that "casmurro machado" matches title and author together. */
export function toLikePatterns(search: string): string[] {
  return normalizeText(search)
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`);
}
