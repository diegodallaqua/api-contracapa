import { describe, expect, it, vi } from 'vitest';
import { createLlmClient } from './llm.client.ts';

const PROMPT = { rules: 'Escreva uma resenha.', data: '{"titulo":"Dom Casmurro"}' };
const { signal: running } = new AbortController();

const createClient = (fetch: typeof globalThis.fetch) =>
  createLlmClient({
    settings: {
      LLM_BASE_URL: 'https://llm.example.com/v1',
      LLM_API_KEY: 'secret',
      LLM_MODEL: '@cf/google/gemma',
    },
    fetch,
  });

const answering = (content: string | null) =>
  vi.fn<typeof fetch>().mockResolvedValue(Response.json({ choices: [{ message: { content } }] }));

describe('ask', () => {
  it('sends the rules apart from the data, and returns what the model wrote', async () => {
    const fetch = answering('Uma resenha.');

    await expect(createClient(fetch).ask(PROMPT, running)).resolves.toBe('Uma resenha.');

    const [url, request] = fetch.mock.calls[0] ?? [];
    expect(url).toBe('https://llm.example.com/v1/chat/completions');
    expect(request?.headers).toMatchObject({ Authorization: 'Bearer secret' });
    expect(JSON.parse(request?.body as string)).toMatchObject({
      model: '@cf/google/gemma',
      messages: [
        { role: 'system', content: PROMPT.rules },
        { role: 'user', content: PROMPT.data },
      ],
    });
  });

  it('returns an empty text when the model spends every token thinking', async () => {
    await expect(createClient(answering(null)).ask(PROMPT, running)).resolves.toBe('');
  });

  it('tells why the service has refused, such as the end of the free quota', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response('you have used up your daily allocation', { status: 429 }));

    await expect(createClient(fetch).ask(PROMPT, running)).rejects.toThrow(
      'The LLM answered with status 429: you have used up your daily allocation',
    );
  });

  it('gives up when the API stops', async () => {
    const shutdown = new AbortController();
    const neverAnswers: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });

    const answer = createClient(neverAnswers).ask(PROMPT, shutdown.signal);
    shutdown.abort();

    await expect(answer).rejects.toThrow('aborted');
  });
});
