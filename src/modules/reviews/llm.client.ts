import { z } from 'zod';
import type { LlmSettings } from '../../config/env.ts';
import type { Prompt } from './review-prompt.ts';

const TIMEOUT_IN_MS = 240_000;
/** What a model thinks before it answers also counts: Gemma used up to 9,200 in one review. */
const MAX_TOKENS = 16_000;
const MAX_ERROR_LENGTH = 300;

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }) })).min(1),
});

interface LlmClientOptions {
  settings: LlmSettings;
  fetch?: typeof fetch;
}

/** Speaks the protocol of OpenAI, which Cloudflare Workers AI and most other services accept. */
export function createLlmClient({ settings, fetch = globalThis.fetch }: LlmClientOptions) {
  const { LLM_BASE_URL: baseUrl, LLM_API_KEY: apiKey, LLM_MODEL: model } = settings;

  return {
    model,

    /** The answer is empty when the model spends every token before giving one. */
    async ask({ rules, data }: Prompt, signal: AbortSignal): Promise<string> {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          max_tokens: MAX_TOKENS,
          messages: [
            { role: 'system', content: rules },
            { role: 'user', content: data },
          ],
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_IN_MS)]),
      });

      if (!response.ok) {
        // The reason, such as the end of the free quota, only comes in the text.
        const reason = (await response.text()).slice(0, MAX_ERROR_LENGTH);
        throw new Error(`The LLM answered with status ${response.status}: ${reason}`);
      }

      const { choices } = completionSchema.parse(await response.json());
      return choices[0]?.message.content ?? '';
    },
  };
}

export type LlmClient = ReturnType<typeof createLlmClient>;
