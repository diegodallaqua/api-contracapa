import { describe, expect, it, vi } from 'vitest';
import { buildComment, buildReading } from '../../../tests/support/builders.ts';
import { fake } from '../../../tests/support/fake.ts';
import type { CommentRepository, StoredComment } from '../comments/comments.repository.ts';
import type { ReadingRepository } from '../readings/readings.repository.ts';
import type { Reading } from '../readings/readings.schemas.ts';
import type { ReportRepository } from './reports.repository.ts';
import { createReportService } from './reports.service.ts';

const READER = 1;
const COMMENT = 1000;

function setUp(comment: StoredComment | null, reading: Reading | null = buildReading()) {
  const create = vi.fn().mockResolvedValue(undefined);
  const service = createReportService({
    reportRepository: fake<ReportRepository>({ create }),
    commentRepository: fake<CommentRepository>({ findById: vi.fn().mockResolvedValue(comment) }),
    readingRepository: fake<ReadingRepository>({
      findByUserAndBook: vi.fn().mockResolvedValue(reading),
    }),
  });

  return { service, create };
}

describe('reportSpoiler', () => {
  it('registers the report of an unlocked comment', async () => {
    const { service, create } = setUp(buildComment({ page: 142 }));

    await service.reportSpoiler(READER, COMMENT);

    expect(create).toHaveBeenCalledWith(COMMENT, READER);
  });

  it.each([
    ['is still locked', buildComment({ page: 143 }), buildReading()],
    ['is about a book outside the shelf', buildComment(), null],
    ['does not exist', null, buildReading()],
  ])('answers the same way when the comment %s', async (_case, comment, reading) => {
    const { service, create } = setUp(comment, reading);

    await expect(service.reportSpoiler(READER, COMMENT)).rejects.toMatchObject({
      kind: 'notFound',
      code: 'COMMENT_NOT_FOUND',
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses a report on the own comment', async () => {
    const { service } = setUp(buildComment({ authorId: READER }));

    await expect(service.reportSpoiler(READER, COMMENT)).rejects.toMatchObject({
      code: 'OWN_COMMENT',
    });
  });

  it('refuses a second report on the same comment', async () => {
    const { service, create } = setUp(buildComment({ isReportedByViewer: true }));

    await expect(service.reportSpoiler(READER, COMMENT)).rejects.toMatchObject({
      kind: 'conflict',
      code: 'ALREADY_REPORTED',
    });
    expect(create).not.toHaveBeenCalled();
  });
});
