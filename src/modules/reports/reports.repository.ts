import type { PrismaClient } from '../../generated/prisma/client.ts';

export function createReportRepository(prisma: PrismaClient) {
  return {
    async create(commentId: number, userId: number): Promise<void> {
      await prisma.report.create({ data: { commentId, userId } });
    },

    async removeByComment(commentId: number): Promise<void> {
      await prisma.report.deleteMany({ where: { commentId } });
    },
  };
}

export type ReportRepository = ReturnType<typeof createReportRepository>;
