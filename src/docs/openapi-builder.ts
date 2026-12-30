import { z } from 'zod';

type Access = 'public' | 'session' | 'member' | 'admin';

interface OperationOptions {
  tag: string;
  summary: string;
  description?: string;
  access: Access;
  /** Error statuses specific to the operation. The ones implied by `access` are added here. */
  errors?: number[];
  body?: z.ZodType;
  /** Media types accepted by an endpoint that receives a file instead of JSON. */
  upload?: string[];
  query?: z.ZodObject;
  response?: z.ZodType;
  /** The endpoint answers with Server-Sent Events, and this is what one of them looks like. */
  event?: string;
  status?: 200 | 201 | 204;
}

const ERROR_DESCRIPTIONS: Record<number, string> = {
  400: 'Dados inválidos. O campo `fields` traz uma mensagem por campo.',
  401: 'Sessão ausente ou expirada, ou credenciais incorretas.',
  403: 'Sem permissão, conta de demonstração ou token CSRF inválido.',
  404: 'Recurso não encontrado.',
  409: 'Conflito com o estado atual dos dados.',
  413: 'Arquivo grande demais.',
  429: 'Limite de requisições atingido.',
  503: 'Serviço externo indisponível: a Open Library ou o armazenamento das capas.',
};

export const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
});

function toJsonSchema(schema: z.ZodType, io: 'input' | 'output'): Record<string, unknown> {
  const { $schema: _dialect, ...jsonSchema } = z.toJSONSchema(schema, {
    io,
    unrepresentable: 'any',
    override: ({ zodSchema, jsonSchema: json }) => {
      if (zodSchema._zod.def.type === 'date')
        Object.assign(json, { type: 'string', format: 'date-time' });
    },
  });
  return jsonSchema;
}

const jsonContent = (schema: z.ZodType, io: 'input' | 'output') => ({
  'application/json': { schema: toJsonSchema(schema, io) },
});

const fileContent = (mediaTypes: string[]) =>
  Object.fromEntries(
    mediaTypes.map((type) => [type, { schema: { type: 'string', format: 'binary' } }]),
  );

const eventContent = (example: string) => ({
  'text/event-stream': { schema: { type: 'string' }, example },
});

function queryParameters(query: z.ZodObject) {
  return Object.entries(query.shape).map(([name, schema]) => ({
    name,
    in: 'query',
    required: !z.safeParse(schema as z.ZodType, undefined).success,
    schema: toJsonSchema(schema as z.ZodType, 'input'),
  }));
}

/** Describes an endpoint, reusing the Zod schemas that validate it. */
export function describe({
  tag,
  summary,
  description,
  access,
  errors = [],
  body,
  upload,
  query,
  response,
  event,
  status = 200,
}: OperationOptions) {
  const isPublic = access === 'public';
  const allErrors = [...new Set([...errors, ...(isPublic ? [] : [401, 403])])].sort();
  const content = upload ? fileContent(upload) : body && jsonContent(body, 'input');

  return {
    tags: [tag],
    summary,
    description,
    security: isPublic ? [] : [{ session: [], csrfToken: [] }],
    parameters: query && queryParameters(query),
    requestBody: content && { required: true, content },
    responses: {
      [status]: {
        description: status === 204 ? 'Concluído, sem conteúdo.' : 'Sucesso.',
        ...(response && { content: jsonContent(response, 'output') }),
        ...(event && { content: eventContent(event) }),
      },
      ...Object.fromEntries(
        allErrors.map((error) => [
          error,
          {
            description: ERROR_DESCRIPTIONS[error],
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        ]),
      ),
    },
  };
}

type Operation = ReturnType<typeof describe>;
export type Paths = Record<string, Partial<Record<'get' | 'post' | 'patch' | 'delete', Operation>>>;

/** Adds the `{id}` parameter that every path with an identifier shares. */
export function buildDocument(paths: Paths) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'API do Contracapa',
      version: '1.0.0',
      description:
        'Clube do livro à prova de spoiler. A sessão fica em um cookie HttpOnly; toda escrita ' +
        'autenticada precisa do cabeçalho `X-CSRF-Token`, com o valor devolvido ao abrir a sessão.',
    },
    servers: [{ url: '/api' }],
    components: {
      securitySchemes: {
        session: { type: 'apiKey', in: 'cookie', name: 'contracapa_session' },
        csrfToken: { type: 'apiKey', in: 'header', name: 'X-CSRF-Token' },
      },
      schemas: { Error: toJsonSchema(errorSchema, 'output') },
    },
    paths: Object.fromEntries(
      Object.entries(paths).map(([path, operations]) => [
        path,
        path.includes('{id}')
          ? {
              parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
              ...operations,
            }
          : operations,
      ]),
    ),
  };
}
