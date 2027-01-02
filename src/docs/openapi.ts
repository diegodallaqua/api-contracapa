import { z } from 'zod';
import { loginSchema, registerSchema, sessionSchema } from '../modules/auth/auth.schemas.ts';
import {
  bookListSchema,
  bookResultSchema,
  bookSchema,
  createBookSchema,
  importBookSchema,
  openLibraryQuery,
  saveBookSchema,
  searchQuery,
  updateBookSchema,
  uploadedCoverSchema,
} from '../modules/books/books.schemas.ts';
import { COVER_TYPES } from '../modules/books/cover-image.ts';
import {
  commentListQuery,
  commentSchema,
  createAnyCommentSchema,
  discussionSchema,
  moderatedCommentListSchema,
  saveCommentSchema,
} from '../modules/comments/comments.schemas.ts';
import {
  createReadingSchema,
  readingOptionSchema,
  readingOptionsQuery,
  readingSchema,
  updateProgressSchema,
} from '../modules/readings/readings.schemas.ts';
import { reviewSchema } from '../modules/reviews/reviews.schemas.ts';
import {
  createUserSchema,
  updateUserSchema,
  userListSchema,
  userSchema,
} from '../modules/users/users.schemas.ts';
import { listQuery } from '../shared/validation.ts';
import { buildDocument, describe } from './openapi-builder.ts';

const AUTH = 'Autenticação';
const ACCOUNT = 'Conta';
const BOOKS = 'Livros';
const SHELF = 'Estante';
const COMMENTS = 'Comentários';
const ADMIN = 'Administração';

export const openApiDocument = buildDocument({
  '/auth/register': {
    post: describe({
      tag: AUTH,
      summary: 'Cria uma conta de leitor e abre a sessão',
      access: 'public',
      body: registerSchema,
      response: sessionSchema,
      status: 201,
      errors: [400, 409, 429],
    }),
  },
  '/auth/login': {
    post: describe({
      tag: AUTH,
      summary: 'Abre a sessão com e-mail e senha',
      access: 'public',
      body: loginSchema,
      response: sessionSchema,
      errors: [400, 401, 429],
    }),
  },
  '/auth/demo': {
    post: describe({
      tag: AUTH,
      summary: 'Abre a estante de demonstração',
      description: 'A conta é compartilhada e só permite ler e atualizar o progresso.',
      access: 'public',
      response: sessionSchema,
      errors: [404, 429],
    }),
  },
  '/auth/logout': {
    post: describe({
      tag: AUTH,
      summary: 'Encerra a sessão neste navegador',
      access: 'public',
      status: 204,
    }),
  },
  '/auth/session': {
    get: describe({
      tag: AUTH,
      summary: 'Devolve a sessão atual, ou valores nulos quando não há sessão',
      access: 'public',
      response: sessionSchema,
    }),
  },

  '/users/me': {
    delete: describe({
      tag: ACCOUNT,
      summary: 'Exclui a própria conta com leituras, comentários e denúncias',
      access: 'member',
      status: 204,
      errors: [409],
    }),
  },

  '/books': {
    get: describe({
      tag: BOOKS,
      summary: 'Busca no catálogo local por título ou autor',
      description: 'Sem texto de busca, sugere os livros mais lidos do clube.',
      access: 'session',
      query: searchQuery,
      response: z.array(bookSchema),
      errors: [400],
    }),
    post: describe({
      tag: BOOKS,
      summary: 'Cadastra um livro manualmente',
      description:
        'Se já existir um livro com o mesmo título e autor, devolve o existente. A capa enviada ' +
        'só é usada quando o livro existente não tem nenhuma.',
      access: 'member',
      body: createBookSchema,
      response: bookSchema,
      status: 201,
      errors: [400, 429],
    }),
  },
  '/books/covers': {
    post: describe({
      tag: BOOKS,
      summary: 'Guarda a imagem de uma capa',
      description:
        'O corpo da requisição é a própria imagem, com até 10 MB. O endereço devolvido deve ser ' +
        'enviado como `coverUrl` ao salvar o livro.',
      access: 'member',
      upload: COVER_TYPES,
      response: uploadedCoverSchema,
      status: 201,
      errors: [400, 413, 429, 503],
    }),
  },
  '/books/open-library': {
    get: describe({
      tag: BOOKS,
      summary: 'Busca na Open Library por título ou autor',
      description: 'Só devolve obras com título, autor, total de páginas e capa.',
      access: 'session',
      query: openLibraryQuery,
      response: z.array(bookResultSchema),
      errors: [400, 503],
    }),
    post: describe({
      tag: BOOKS,
      summary: 'Copia uma obra da Open Library para o catálogo local',
      access: 'member',
      body: importBookSchema,
      response: bookSchema,
      status: 201,
      errors: [400, 404, 429, 503],
    }),
  },

  '/readings': {
    get: describe({
      tag: SHELF,
      summary: 'Lista a estante com o progresso de cada livro',
      access: 'session',
      response: z.array(readingSchema),
    }),
    post: describe({
      tag: SHELF,
      summary: 'Adiciona um livro à estante',
      access: 'member',
      body: createReadingSchema,
      response: readingSchema,
      status: 201,
      errors: [400, 404, 409],
    }),
  },
  '/readings/{id}': {
    get: describe({
      tag: SHELF,
      summary: 'Mostra uma leitura da própria estante',
      access: 'session',
      response: readingSchema,
      errors: [404],
    }),
    patch: describe({
      tag: SHELF,
      summary: 'Atualiza a página atual',
      access: 'session',
      body: updateProgressSchema,
      response: readingSchema,
      errors: [400, 404],
    }),
  },

  '/readings/{id}/comments': {
    get: describe({
      tag: COMMENTS,
      summary: 'Traz a resenha do livro, lista os comentários liberados e conta os bloqueados',
      description:
        'O filtro usa o progresso salvo no banco. Nada sobre os comentários bloqueados é enviado ' +
        'além da quantidade. A conta de demonstração só recebe comentários de contas fictícias. ' +
        'A resenha, escrita por uma LLM e sem spoilers, é nula enquanto não estiver pronta.',
      access: 'session',
      response: discussionSchema,
      errors: [404],
    }),
    post: describe({
      tag: COMMENTS,
      summary: 'Publica um comentário associado a uma página',
      access: 'member',
      body: saveCommentSchema,
      response: commentSchema,
      status: 201,
      errors: [400, 404],
    }),
  },
  '/readings/{id}/comments/events': {
    get: describe({
      tag: COMMENTS,
      summary: 'Avisa em tempo real que a discussão mudou',
      description:
        'A conexão fica aberta e usa Server-Sent Events. O aviso não diz o que mudou, para não ' +
        'revelar nada: quem o recebe lista os comentários de novo. A cada 30 segundos chega ' +
        'também `data: alive`, sinal de que a conexão continua de pé.',
      access: 'session',
      event: 'data: changed\n\n',
      errors: [404],
    }),
  },
  '/comments/{id}': {
    patch: describe({
      tag: COMMENTS,
      summary: 'Edita o próprio comentário',
      access: 'member',
      body: saveCommentSchema,
      response: commentSchema,
      errors: [400, 404],
    }),
    delete: describe({
      tag: COMMENTS,
      summary: 'Exclui o próprio comentário',
      access: 'member',
      status: 204,
      errors: [404],
    }),
  },
  '/comments/{id}/reports': {
    post: describe({
      tag: COMMENTS,
      summary: 'Denuncia um spoiler e oculta o comentário para quem denunciou',
      access: 'member',
      status: 204,
      errors: [404, 409],
    }),
  },

  '/admin/users': {
    get: describe({
      tag: ADMIN,
      summary: 'Lista usuários',
      access: 'admin',
      query: listQuery,
      response: userListSchema,
      errors: [400],
    }),
    post: describe({
      tag: ADMIN,
      summary: 'Cria um usuário',
      access: 'admin',
      body: createUserSchema,
      response: userSchema,
      status: 201,
      errors: [400, 409],
    }),
  },
  '/admin/users/{id}': {
    patch: describe({
      tag: ADMIN,
      summary: 'Edita um usuário',
      access: 'admin',
      body: updateUserSchema,
      response: userSchema,
      errors: [400, 404, 409],
    }),
    delete: describe({
      tag: ADMIN,
      summary: 'Exclui um usuário e tudo o que pertence a ele',
      access: 'admin',
      status: 204,
      errors: [404, 409],
    }),
  },
  '/admin/books': {
    get: describe({
      tag: ADMIN,
      summary: 'Lista livros',
      access: 'admin',
      query: listQuery,
      response: bookListSchema,
      errors: [400],
    }),
    post: describe({
      tag: ADMIN,
      summary: 'Cria um livro',
      access: 'admin',
      body: saveBookSchema,
      response: bookSchema,
      status: 201,
      errors: [400, 409],
    }),
  },
  '/admin/books/{id}': {
    patch: describe({
      tag: ADMIN,
      summary: 'Edita um livro',
      access: 'admin',
      body: updateBookSchema,
      response: bookSchema,
      errors: [400, 404, 409],
    }),
    delete: describe({
      tag: ADMIN,
      summary: 'Exclui um livro, com as leituras e os comentários dele',
      access: 'admin',
      status: 204,
      errors: [404],
    }),
  },
  '/admin/books/{id}/review': {
    get: describe({
      tag: ADMIN,
      summary: 'Mostra a resenha de um livro e a situação dela',
      description:
        '`pending` está na fila, `ready` aparece para os leitores, `unavailable` não pôde ser ' +
        'escrita, porque a LLM não conhece o livro ou não passou na revisão, e `hidden` foi ' +
        'ocultada.',
      access: 'admin',
      response: reviewSchema,
      errors: [404],
    }),
    post: describe({
      tag: ADMIN,
      summary: 'Pede outra resenha à LLM',
      description: 'A atual deixa de aparecer na hora, e a nova é escrita em segundo plano.',
      access: 'admin',
      status: 204,
      errors: [404],
    }),
    delete: describe({
      tag: ADMIN,
      summary: 'Oculta a resenha dos leitores',
      access: 'admin',
      status: 204,
      errors: [404],
    }),
  },
  '/admin/readings': {
    get: describe({
      tag: ADMIN,
      summary: 'Busca leituras por leitor ou livro',
      access: 'admin',
      query: readingOptionsQuery,
      response: z.array(readingOptionSchema),
      errors: [400],
    }),
  },
  '/admin/comments': {
    get: describe({
      tag: ADMIN,
      summary: 'Lista comentários com a quantidade de denúncias',
      access: 'admin',
      query: commentListQuery,
      response: moderatedCommentListSchema,
      errors: [400],
    }),
    post: describe({
      tag: ADMIN,
      summary: 'Cria um comentário em uma leitura',
      access: 'admin',
      body: createAnyCommentSchema,
      response: commentSchema,
      status: 201,
      errors: [400, 404],
    }),
  },
  '/admin/comments/{id}': {
    patch: describe({
      tag: ADMIN,
      summary: 'Edita um comentário',
      access: 'admin',
      body: saveCommentSchema,
      response: commentSchema,
      errors: [400, 404],
    }),
    delete: describe({
      tag: ADMIN,
      summary: 'Exclui um comentário e as denúncias dele',
      access: 'admin',
      status: 204,
      errors: [404],
    }),
  },
  '/admin/comments/{id}/reports': {
    delete: describe({
      tag: ADMIN,
      summary: 'Descarta as denúncias, devolvendo o comentário a quem denunciou',
      access: 'admin',
      status: 204,
    }),
  },
});
