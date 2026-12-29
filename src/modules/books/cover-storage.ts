import { randomUUID } from 'node:crypto';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { Logger } from 'pino';
import type { R2Settings } from '../../config/env.ts';
import { AppError } from '../../shared/app-error.ts';

const TIMEOUT_IN_MS = 15_000;
const COVER_KEY = /^covers\/[\da-f-]{36}\.webp$/;

/** The part of the S3 client that covers need. */
interface BucketClient {
  send(
    command: PutObjectCommand | DeleteObjectCommand,
    options: { abortSignal: AbortSignal },
  ): Promise<unknown>;
}

interface CoverStorageOptions {
  client: BucketClient;
  bucket: string;
  /** Address from which anyone can read the files of the bucket, without a slash at the end. */
  publicUrl: string;
  logger: Logger;
}

/** Cloudflare R2 speaks the same protocol as Amazon S3. */
export const createR2Client = (settings: R2Settings): S3Client =>
  new S3Client({
    region: 'auto',
    endpoint: `https://${settings.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: settings.R2_ACCESS_KEY_ID,
      secretAccessKey: settings.R2_SECRET_ACCESS_KEY,
    },
    // The checksums that the SDK adds by default are not part of what R2 documents as supported.
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });

export function createCoverStorage({ client, bucket, publicUrl, logger }: CoverStorageOptions) {
  const timeout = () => ({ abortSignal: AbortSignal.timeout(TIMEOUT_IN_MS) });
  const keyOf = (coverUrl: string) => coverUrl.slice(publicUrl.length + 1);

  return {
    /**
     * Other covers come from the Open Library or are published with the front end. The whole name
     * is checked, so no address leads to another folder of the bucket.
     */
    owns: (coverUrl: string): boolean =>
      coverUrl.startsWith(`${publicUrl}/`) && COVER_KEY.test(keyOf(coverUrl)),

    /** Returns the public address. A new name for each file lets browsers keep it forever. */
    async save(image: Buffer): Promise<string> {
      const key = `covers/${randomUUID()}.webp`;

      try {
        await client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            Body: image,
            ContentType: 'image/webp',
            CacheControl: 'public, max-age=31536000, immutable',
          }),
          timeout(),
        );
      } catch (cause) {
        throw new AppError(
          'unavailable',
          'COVER_STORAGE_UNAVAILABLE',
          'Não foi possível guardar a capa agora. Tente novamente ou continue sem ela.',
          { cause },
        );
      }

      return `${publicUrl}/${key}`;
    },

    /** A forgotten file does no harm, so a failure here does not undo what was already saved. */
    async remove(coverUrl: string): Promise<void> {
      const key = keyOf(coverUrl);

      try {
        await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), timeout());
      } catch (error) {
        logger.warn({ err: error, key }, 'Could not delete a cover');
      }
    },
  };
}

export type CoverStorage = ReturnType<typeof createCoverStorage>;

/** Used while the bucket is not set up: everything else in the API keeps working. */
export const disabledCoverStorage: CoverStorage = {
  owns: () => false,
  save: () =>
    Promise.reject(
      new AppError(
        'unavailable',
        'COVER_STORAGE_DISABLED',
        'O envio de capas ainda não foi configurado. Continue sem a capa.',
      ),
    ),
  remove: () => Promise.resolve(),
};
