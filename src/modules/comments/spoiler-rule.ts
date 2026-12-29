/** Same precision as the `comment.position` column, NUMERIC(6,5). */
const PRECISION = 100_000;

export interface Viewer {
  userId: number;
  position: number;
}

export interface PlacedComment {
  authorId: number;
  position: number;
  isReportedByViewer: boolean;
}

/**
 * Point of the book where a page is, from 0 to 1, so that editions of different sizes can be
 * compared. Readers and comments must be rounded alike: otherwise a comment on page 3 of 3 would be
 * stored as 0.66667 and stay locked for someone who is on that very page, at 0.666666…
 */
export function calculatePosition(page: number, numberOfPages: number): number {
  return Math.round(((page - 1) / numberOfPages) * PRECISION) / PRECISION;
}

export function createViewer(
  userId: number,
  { currentPage, numberOfPages }: { currentPage: number; numberOfPages: number },
): Viewer {
  return { userId, position: calculatePosition(currentPage, numberOfPages) };
}

/** Readers see their own comments and the ones made up to the point they have reached. */
export function isUnlocked(comment: PlacedComment, viewer: Viewer): boolean {
  return comment.authorId === viewer.userId || comment.position <= viewer.position;
}
