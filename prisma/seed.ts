/**
 * Creates the administrator defined in the environment and the content of the demo shelf.
 * It can run more than once: what already exists is left as it is.
 */
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { DEMO_SHELF } from '../src/modules/auth/demo-shelf.ts';
import { calculatePosition } from '../src/modules/comments/spoiler-rule.ts';
import { FICTIONAL_EMAIL_SUFFIX, type UserType } from '../src/modules/users/user.ts';
import { emailField, nameField, passwordField } from '../src/modules/users/users.schemas.ts';
import { createPrismaClient } from '../src/shared/database.ts';
import { createPasswordHasher } from '../src/shared/password-hasher.ts';

const { DATABASE_URL } = z.object({ DATABASE_URL: z.string().min(1) }).parse(process.env);

const prisma = createPrismaClient(DATABASE_URL);
const passwordHasher = createPasswordHasher(12);

const DEMO_BOOKS = [
  {
    openLibraryId: 'OL1003040W',
    title: 'Dom Casmurro',
    author: 'Machado de Assis',
    coverUrl: '/covers/dom-casmurro.webp',
    suggestedNumberOfPages: 256,
  },
  {
    openLibraryId: 'OL1003017W',
    title: 'Memórias Póstumas de Brás Cubas',
    author: 'Machado de Assis',
    coverUrl: '/covers/memorias-postumas-de-bras-cubas.webp',
    suggestedNumberOfPages: 240,
  },
  {
    openLibraryId: 'OL7058886W',
    title: 'O Cortiço',
    author: 'Aluísio Azevedo',
    coverUrl: '/covers/o-cortico.webp',
    suggestedNumberOfPages: 224,
  },
  {
    openLibraryId: 'OL1270267W',
    title: 'A Moreninha',
    author: 'Joaquim Manuel de Macedo',
    coverUrl: '/covers/a-moreninha.webp',
    suggestedNumberOfPages: 184,
  },
];

const DEMO_COMMENTS = [
  {
    author: 'Rafael Nogueira',
    page: 34,
    createdAt: '2026-10-12T12:00:00-03:00',
    text: 'A conversa inicial de José Dias com Dona Glória já mostra como o agregado mede cada palavra para manter seu lugar na casa.',
  },
  {
    author: 'Helena Vasconcelos',
    page: 98,
    createdAt: '2026-10-18T12:00:00-03:00',
    text: 'A forma como Bentinho descreve os olhos de ressaca de Capitu deixa no ar uma dúvida que parece nascer muito mais da memória dele do que dos fatos.',
  },
  {
    author: 'Beatriz Alencar',
    page: 136,
    createdAt: '2026-10-22T12:00:00-03:00',
    text: 'No seminário, a amizade entre Bentinho e Escobar cresce num ritmo sereno, quase como um refúgio diante das promessas antigas.',
  },
  {
    author: 'Lucas Ferraz',
    page: 178,
    createdAt: '2026-10-25T12:00:00-03:00',
    text: 'Depois da saída do seminário, a mudança de tom da narrativa fica evidente: a pressa de Bentinho contrasta com a calma calculada de Capitu.',
  },
  {
    author: 'Marina Prado',
    page: 226,
    createdAt: '2026-10-29T12:00:00-03:00',
    text: 'Nos capítulos finais, a solidão do narrador na casa do Engenho Novo transforma cada lembrança em acusação silenciosa.',
  },
];

async function createUser(type: UserType, name: string, email: string, password: string) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing;

  const userType = await prisma.userType.findFirstOrThrow({ where: { name: type } });
  const passwordHash = await passwordHasher.hash(password);
  return prisma.user.create({ data: { name, email, passwordHash, userTypeId: userType.id } });
}

/** Nobody signs in to the fictional accounts, so their passwords are random and never shown. */
function createFictionalUser(type: UserType, name: string) {
  const email = `${name.toLowerCase().replace(' ', '.')}${FICTIONAL_EMAIL_SUFFIX}`;
  return createUser(type, name, email, randomBytes(24).toString('base64url'));
}

async function createReading(
  userId: number,
  bookId: number,
  pages: [current: number, total: number],
) {
  const [currentPage, numberOfPages] = pages;
  return prisma.reading.upsert({
    where: { userId_bookId: { userId, bookId } },
    create: { userId, bookId, currentPage, numberOfPages },
    update: {},
    include: { comments: true },
  });
}

async function seedAdmin() {
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
    console.log(
      'Skipping the administrator: ADMIN_NAME, ADMIN_EMAIL or ADMIN_PASSWORD is not set.',
    );
    return;
  }

  const admin = await createUser(
    'admin',
    nameField.parse(ADMIN_NAME),
    emailField.parse(ADMIN_EMAIL),
    passwordField.parse(ADMIN_PASSWORD),
  );
  console.log(`Administrator ready (user ${admin.id}).`);
}

async function seedDemo() {
  const books = [];
  for (const data of DEMO_BOOKS) {
    const { openLibraryId } = data;
    const book = await prisma.book.upsert({
      where: { openLibraryId },
      create: { ...data, review: { create: {} } },
      update: {},
    });
    books.push(book);
  }

  const demoReader = await createFictionalUser('demo', 'Clara Mendes');
  for (const { openLibraryId, currentPage } of DEMO_SHELF) {
    const book = books.find((candidate) => candidate.openLibraryId === openLibraryId);
    if (book) {
      const numberOfPages = book.suggestedNumberOfPages ?? currentPage;
      await createReading(demoReader.id, book.id, [currentPage, numberOfPages]);
    }
  }

  const [domCasmurro] = books;
  if (!domCasmurro) return;

  const numberOfPages = 256;
  for (const { author, page, text, createdAt } of DEMO_COMMENTS) {
    const reader = await createFictionalUser('reader', author);
    const reading = await createReading(reader.id, domCasmurro.id, [page, numberOfPages]);
    if (reading.comments.length > 0) continue;

    const position = calculatePosition(page, numberOfPages);
    await prisma.comment.create({
      data: { readingId: reading.id, page, position, text, createdAt: new Date(createdAt) },
    });
  }
  console.log(`Demo shelf ready with ${books.length} books and ${DEMO_COMMENTS.length} comments.`);
}

try {
  await seedAdmin();
  await seedDemo();
} finally {
  await prisma.$disconnect();
}
