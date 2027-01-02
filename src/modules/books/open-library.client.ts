import { z } from 'zod';
import { AppError } from '../../shared/app-error.ts';
import type { BookData } from './books.schemas.ts';

const BASE_URL = 'https://openlibrary.org';
const COVERS_URL = 'https://covers.openlibrary.org/b/id';
const FIELDS =
  'key,title,author_name,cover_i,number_of_pages_median,editions,editions.title,editions.cover_i,editions.language';
/** Most works lack something. Asking only for the others keeps the short list of results full. */
const COMPLETE_WORKS = 'author_name:[* TO *] number_of_pages_median:[1 TO *] cover_i:[1 TO *]';
const RESULT_LIMIT = 10;
const MAX_TEXT_LENGTH = 255;
const MAX_SYNOPSIS_LENGTH = 3_000;
const WORK_KEY = /^\/works\/OL\d+W$/;

const workSchema = z.object({
  key: z.string(),
  title: z.string(),
  author_name: z.array(z.string()).optional(),
  cover_i: z.number().optional(),
  number_of_pages_median: z.number().optional(),
  editions: z
    .object({
      docs: z.array(
        z.object({
          title: z.string().optional(),
          cover_i: z.number().optional(),
          language: z.array(z.string()).optional(),
        }),
      ),
    })
    .optional(),
});

const searchResponseSchema = z.object({ docs: z.array(workSchema) });

const synopsisSchema = z.object({
  description: z.union([z.string(), z.object({ value: z.string() })]).optional(),
});

export type OpenLibraryBook = BookData & { openLibraryId: string };

interface OpenLibraryOptions {
  timeoutInMs: number;
  userAgent: string;
  fetch?: typeof fetch;
}

/** Punctuation and words such as "NOT" are commands in the search of the Open Library. */
const onlyWords = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

/** The search returns the edition closest to the reader's language next to each work. */
function toBook(work: z.infer<typeof workSchema>): OpenLibraryBook {
  const edition = work.editions?.docs.find(({ language }) => language?.includes('por'));
  const coverId = edition?.cover_i ?? work.cover_i;
  const numberOfPages = work.number_of_pages_median;

  return {
    openLibraryId: work.key.replace('/works/', ''),
    title: (edition?.title ?? work.title).trim().slice(0, MAX_TEXT_LENGTH),
    author: work.author_name?.[0]?.trim().slice(0, MAX_TEXT_LENGTH) ?? null,
    coverUrl: coverId && coverId > 0 ? `${COVERS_URL}/${coverId}-M.jpg` : null,
    suggestedNumberOfPages: numberOfPages ? Math.round(numberOfPages) : null,
  };
}

export function createOpenLibraryClient({
  timeoutInMs,
  userAgent,
  fetch = globalThis.fetch,
}: OpenLibraryOptions) {
  async function request(path: string): Promise<unknown> {
    const response = await fetch(`${BASE_URL}${path}`, {
      headers: { Accept: 'application/json', 'User-Agent': userAgent },
      signal: AbortSignal.timeout(timeoutInMs),
    });
    if (!response.ok) throw new Error(`Open Library answered with status ${response.status}`);

    return response.json();
  }

  async function searchWorks(query: string, limit: number): Promise<OpenLibraryBook[]> {
    const params = new URLSearchParams({
      q: query,
      fields: FIELDS,
      limit: String(limit),
      lang: 'pt',
    });

    try {
      const { docs } = searchResponseSchema.parse(
        await request(`/search.json?${params.toString()}`),
      );
      // Some results are loose editions, which have no work that readers could share.
      return docs.filter(({ key }) => WORK_KEY.test(key)).map(toBook);
    } catch (cause) {
      throw new AppError(
        'unavailable',
        'OPEN_LIBRARY_UNAVAILABLE',
        'A Open Library não respondeu. Você pode cadastrar o livro manualmente.',
        { cause },
      );
    }
  }

  return {
    async search(text: string): Promise<OpenLibraryBook[]> {
      const words = onlyWords(text);
      return words ? searchWorks(`${words} ${COMPLETE_WORKS}`, RESULT_LIMIT) : [];
    },

    async findById(openLibraryId: string): Promise<OpenLibraryBook | null> {
      const [book] = await searchWorks(`key:/works/${openLibraryId}`, 1);
      return book ?? null;
    },

    /** Few works have one, and a book can do without it, so a failure is the same as having none. */
    async findSynopsis(openLibraryId: string): Promise<string | null> {
      try {
        const { description } = synopsisSchema.parse(await request(`/works/${openLibraryId}.json`));
        const text = typeof description === 'string' ? description : description?.value;
        return text?.trim().slice(0, MAX_SYNOPSIS_LENGTH) ?? null;
      } catch {
        return null;
      }
    },
  };
}

export type OpenLibraryClient = ReturnType<typeof createOpenLibraryClient>;
