import { PutObjectCommand, type DeleteObjectCommand } from '@aws-sdk/client-s3';
import type { Logger } from 'pino';
import { vi } from 'vitest';
import { createCoverStorage } from '../../src/modules/books/cover-storage.ts';
import { fake } from './fake.ts';

interface StoredFile {
  content: Buffer;
  type: string | undefined;
}

/** The real storage of covers over a bucket in memory, whose files are found by their address. */
export function createFakeBucket() {
  const publicUrl = 'https://capas.example.com';
  const files = new Map<string, StoredFile>();
  const warn = vi.fn();

  const send = vi.fn((command: PutObjectCommand | DeleteObjectCommand) => {
    const coverUrl = `${publicUrl}/${command.input.Key}`;
    if (command instanceof PutObjectCommand) {
      const { Body, ContentType } = command.input;
      files.set(coverUrl, { content: Body as Buffer, type: ContentType });
    } else {
      files.delete(coverUrl);
    }
    return Promise.resolve();
  });

  const storage = createCoverStorage({
    client: { send },
    bucket: 'contracapa',
    publicUrl,
    logger: fake<Logger>({ warn }),
  });

  return { files, send, storage, warn };
}
