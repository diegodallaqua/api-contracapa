import sharp from 'sharp';
import { AppError } from '../../shared/app-error.ts';

export const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_COVER_SIZE = '10mb';

const FORMATS = new Set<string>(['jpeg', 'png', 'webp']);
const MAX_PIXELS = 50_000_000; // As much as most phone cameras take.
const DIMENSIONS = { width: 400, height: 600 }; // Sharp even on phones with three pixels per point.

/**
 * Turns the chosen file into a small WebP. The metadata is left behind, because photos often carry
 * the place where they were taken and covers are public.
 */
export async function prepareCover(file: unknown): Promise<Buffer> {
  try {
    if (!Buffer.isBuffer(file)) throw new Error('The request has no image.');

    const image = sharp(file, { autoOrient: true, limitInputPixels: MAX_PIXELS });
    const { format } = await image.metadata();
    if (!FORMATS.has(format)) throw new Error(`Unexpected format: ${format}`);

    return await image
      .resize({ ...DIMENSIONS, fit: 'inside', withoutEnlargement: true })
      .webp()
      .toBuffer();
  } catch (cause) {
    const message = 'Não conseguimos ler esta imagem. Escolha outra em JPEG, PNG ou WebP.';
    throw new AppError('validation', 'INVALID_COVER', message, {
      fields: { cover: message },
      cause,
    });
  }
}
