import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { prepareCover } from './cover-image.ts';

const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#2f5d46' } });

describe('prepareCover', () => {
  it('shrinks the photo to a WebP with the same proportions', async () => {
    const cover = await prepareCover(await photo(1500, 2000).jpeg().toBuffer());

    expect(await sharp(cover).metadata()).toMatchObject({
      format: 'webp',
      width: 400,
      height: 533,
    });
  });

  it('does not enlarge small images', async () => {
    const cover = await prepareCover(await photo(60, 90).png().toBuffer());

    expect(await sharp(cover).metadata()).toMatchObject({ width: 60, height: 90 });
  });

  it('turns the photo upright and forgets where it was taken', async () => {
    const taken = await photo(300, 200)
      .withExif({ IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '23/1 33/1 0/1' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    expect((await sharp(taken).metadata()).exif).toBeDefined();

    const metadata = await sharp(await prepareCover(taken)).metadata();

    expect(metadata).toMatchObject({ width: 200, height: 300 });
    expect(metadata.exif).toBeUndefined();
  });

  it('refuses everything that is not a JPEG, PNG or WebP image', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"></svg>';
    const files = [
      undefined,
      Buffer.alloc(0),
      Buffer.from('isto não é uma imagem'),
      Buffer.from(svg),
      await photo(10, 10).gif().toBuffer(),
      (await photo(300, 300).jpeg().toBuffer()).subarray(0, 200),
    ];

    for (const file of files) {
      await expect(prepareCover(file)).rejects.toMatchObject({
        kind: 'validation',
        code: 'INVALID_COVER',
      });
    }
  });

  it('refuses images with too many pixels before reading them', async () => {
    const huge = await photo(8_000, 6_300).png().toBuffer();

    await expect(prepareCover(huge)).rejects.toMatchObject({ code: 'INVALID_COVER' });
  });
});
