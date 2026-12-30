import { finished } from 'node:stream';
import type { Response } from 'express';

/**
 * Vercel sits between the browser and the API, and gives up after 120 seconds of silence. The
 * browser also counts on it to notice a connection that has died without a warning.
 */
const HEARTBEAT_IN_MS = 30_000;

/**
 * Tells who has a book open that its discussion has changed. The notice carries no content: each
 * browser asks for the comments again, so the spoiler rule stays in a single place.
 *
 * The connections are kept in memory, which only works while the API runs on a single instance.
 */
export function createDiscussionChannel() {
  const openBooks = new Map<Response, number>();

  return {
    /** Keeps the response open, as Server-Sent Events, until the reader leaves. */
    connect(bookId: number, res: Response): void {
      const beat = () => res.write('data: alive\n\n');

      res.set({
        'Content-Type': 'text/event-stream',
        // A proxy that compresses the answer could hold the notices back.
        'Cache-Control': 'no-store, no-transform',
        // Nothing else uses this connection, so it does not delay the shutdown.
        Connection: 'close',
      });
      beat();

      const heartbeat = setInterval(beat, HEARTBEAT_IN_MS);
      openBooks.set(res, bookId);
      finished(res, () => {
        clearInterval(heartbeat);
        openBooks.delete(res);
      });
    },

    notify(bookId: number): void {
      for (const [res, openBookId] of openBooks) {
        if (openBookId === bookId) res.write('data: changed\n\n');
      }
    },

    /** The connections never end by themselves, and the server waits for them to shut down. */
    close(): void {
      for (const res of openBooks.keys()) res.end();
    },
  };
}

export type DiscussionChannel = ReturnType<typeof createDiscussionChannel>;
