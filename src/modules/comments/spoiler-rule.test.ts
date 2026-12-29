import { describe, expect, it } from 'vitest';
import { calculatePosition, createViewer, isUnlocked } from './spoiler-rule.ts';

const READER = 1;
const AUTHOR = 2;

const commentAt = (page: number, numberOfPages: number, authorId = AUTHOR) => ({
  authorId,
  position: calculatePosition(page, numberOfPages),
  isReportedByViewer: false,
});

describe('calculatePosition', () => {
  it('applies (page - 1) / number of pages', () => {
    expect(calculatePosition(1, 256)).toBe(0);
    expect(calculatePosition(129, 256)).toBe(0.5);
    expect(calculatePosition(142, 256)).toBe(0.55078);
  });

  it('never reaches 1, not even on the last page', () => {
    expect(calculatePosition(256, 256)).toBe(0.99609);
    expect(calculatePosition(1, 1)).toBe(0);
  });

  it('rounds to the five decimal places stored by the database', () => {
    expect(calculatePosition(2, 3)).toBe(0.33333);
    expect(calculatePosition(3, 3)).toBe(0.66667);
  });
});

describe('isUnlocked', () => {
  it('unlocks the comment made on the exact page the reader is on, and not on the next one', () => {
    const viewer = createViewer(READER, { currentPage: 142, numberOfPages: 256 });

    expect(isUnlocked(commentAt(141, 256), viewer)).toBe(true);
    expect(isUnlocked(commentAt(142, 256), viewer)).toBe(true);
    expect(isUnlocked(commentAt(143, 256), viewer)).toBe(false);
  });

  it('keeps that limit exact on every page of editions of any size', () => {
    for (let numberOfPages = 1; numberOfPages <= 400; numberOfPages++) {
      for (let page = 1; page <= numberOfPages; page++) {
        const viewer = createViewer(READER, { currentPage: page, numberOfPages });

        if (!isUnlocked(commentAt(page, numberOfPages), viewer)) {
          expect.fail(`page ${page} of ${numberOfPages} should be unlocked`);
        }
        if (page < numberOfPages && isUnlocked(commentAt(page + 1, numberOfPages), viewer)) {
          expect.fail(`page ${page + 1} of ${numberOfPages} should be locked`);
        }
      }
    }
  });

  it('compares editions of different sizes by position, not by page number', () => {
    const halfwayThroughShortEdition = createViewer(READER, {
      currentPage: 101,
      numberOfPages: 200,
    });

    expect(isUnlocked(commentAt(201, 400), halfwayThroughShortEdition)).toBe(true);
    expect(isUnlocked(commentAt(202, 400), halfwayThroughShortEdition)).toBe(false);
  });

  it('always shows readers their own comments, even ahead of their progress', () => {
    const viewer = createViewer(READER, { currentPage: 1, numberOfPages: 256 });

    expect(isUnlocked(commentAt(256, 256, READER), viewer)).toBe(true);
  });
});
