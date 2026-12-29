import { describe, expect, it } from 'vitest';
import { createFakeBucket } from '../../../tests/support/fake-bucket.ts';

const image = Buffer.from('image');

describe('createCoverStorage', () => {
  it('stores each image under a new name and returns its public address', async () => {
    const { files, storage } = createFakeBucket();

    const addresses = [await storage.save(image), await storage.save(image)];

    expect([...files.keys()]).toEqual(addresses);
    expect(files.get(addresses[0] ?? '')).toEqual({ content: image, type: 'image/webp' });
  });

  it('recognizes only the covers that it has stored', async () => {
    const { storage } = createFakeBucket();
    const coverUrl = await storage.save(image);

    expect(storage.owns(coverUrl)).toBe(true);
    expect(storage.owns(coverUrl.replace('.com/', '.com.br/'))).toBe(false);
    expect(storage.owns(coverUrl.replace('/covers/', '/covers/../documents/'))).toBe(false);
    expect(storage.owns('/covers/dom-casmurro.webp')).toBe(false);
  });

  it('explains to the reader that the cover could not be saved', async () => {
    const { send, storage } = createFakeBucket();
    send.mockRejectedValue(new Error('AccessDenied'));

    await expect(storage.save(image)).rejects.toMatchObject({
      kind: 'unavailable',
      code: 'COVER_STORAGE_UNAVAILABLE',
    });
  });

  it('deletes a file, and only leaves a warning in the logs when it cannot', async () => {
    const { files, send, storage, warn } = createFakeBucket();
    const coverUrl = await storage.save(image);

    send.mockRejectedValueOnce(new Error('timeout'));
    await storage.remove(coverUrl);
    expect(files.size).toBe(1);
    expect(warn).toHaveBeenCalledOnce();

    await storage.remove(coverUrl);
    expect(files.size).toBe(0);
  });
});
