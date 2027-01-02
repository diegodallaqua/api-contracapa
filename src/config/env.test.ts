import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.ts';

const required = {
  DATABASE_URL: 'postgresql://postgres@localhost:5432/contracapa',
  JWT_SECRET: 'x'.repeat(32),
  WEB_ORIGINS: 'http://localhost:5173',
};

const r2 = {
  R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  R2_ACCESS_KEY_ID: 'key',
  R2_SECRET_ACCESS_KEY: 'secret',
  R2_BUCKET: 'contracapa',
  R2_PUBLIC_URL: 'https://capas.example.com/',
};

const llm = {
  LLM_BASE_URL: 'https://llm.example.com/v1/',
  LLM_API_KEY: 'key',
  LLM_MODEL: '@cf/google/gemma',
};

describe('settings of the bucket', () => {
  it('are optional, even when the names are in the file without a value', () => {
    const blank = Object.fromEntries(Object.keys(r2).map((name) => [name, '']));

    expect(loadEnv(required).R2).toBeUndefined();
    expect(loadEnv({ ...required, ...blank }).R2).toBeUndefined();
  });

  it('must be complete once one of them is filled in', () => {
    expect(() => loadEnv({ ...required, ...r2, R2_BUCKET: '' })).toThrow('R2_BUCKET');
  });

  it('accept the public address with or without a slash at the end', () => {
    expect(loadEnv({ ...required, ...r2 }).R2?.R2_PUBLIC_URL).toBe('https://capas.example.com');
  });
});

describe('settings of the LLM', () => {
  it('are optional, and do not depend on the ones of the bucket', () => {
    expect(loadEnv({ ...required, ...r2 }).LLM).toBeUndefined();
    expect(loadEnv({ ...required, ...llm })).toMatchObject({
      LLM: { ...llm, LLM_BASE_URL: 'https://llm.example.com/v1' },
    });
  });

  it('must be complete once one of them is filled in', () => {
    expect(() => loadEnv({ ...required, ...llm, LLM_MODEL: '' })).toThrow('LLM_MODEL');
  });

  it('never send the key through an address without HTTPS', () => {
    const settings = { ...required, ...llm, LLM_BASE_URL: 'http://llm.example.com/v1' };

    expect(() => loadEnv(settings)).toThrow('LLM_BASE_URL');
  });
});
