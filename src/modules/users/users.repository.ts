import type { Prisma, PrismaClient } from '../../generated/prisma/client.ts';
import { PAGE_SIZE, type ListQuery } from '../../shared/validation.ts';
import type { User, UserType } from './user.ts';

type UserRow = Prisma.UserGetPayload<{ include: { userType: true } }>;
type NewUser = Pick<User, 'name' | 'email' | 'passwordHash' | 'type'>;

const include = { userType: true };

const toUser = ({ id, name, email, passwordHash, createdAt, userType }: UserRow): User => ({
  id,
  name,
  email,
  passwordHash,
  createdAt,
  type: userType.name as UserType,
});

export function createUserRepository(prisma: PrismaClient) {
  async function getTypeId(type: UserType): Promise<number> {
    const { id } = await prisma.userType.findFirstOrThrow({ where: { name: type } });
    return id;
  }

  return {
    async findById(id: number): Promise<User | null> {
      const row = await prisma.user.findUnique({ where: { id }, include });
      return row && toUser(row);
    },

    async findByEmail(email: string): Promise<User | null> {
      const row = await prisma.user.findUnique({ where: { email }, include });
      return row && toUser(row);
    },

    async findFirstByType(type: UserType): Promise<User | null> {
      const row = await prisma.user.findFirst({ where: { userType: { name: type } }, include });
      return row && toUser(row);
    },

    countByType(type: UserType): Promise<number> {
      return prisma.user.count({ where: { userType: { name: type } } });
    },

    async list({ search, page }: ListQuery): Promise<{ items: User[]; total: number }> {
      const contains = { contains: search, mode: 'insensitive' } as const;
      const where = { OR: [{ name: contains }, { email: contains }] };

      const [rows, total] = await Promise.all([
        prisma.user.findMany({
          where,
          include,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * PAGE_SIZE,
          take: PAGE_SIZE,
        }),
        prisma.user.count({ where }),
      ]);

      return { items: rows.map(toUser), total };
    },

    async create({ type, ...data }: NewUser): Promise<User> {
      const userTypeId = await getTypeId(type);
      return toUser(await prisma.user.create({ data: { ...data, userTypeId }, include }));
    },

    async update(id: number, { type, ...data }: Partial<NewUser>): Promise<User> {
      const userTypeId = type && (await getTypeId(type));
      return toUser(
        await prisma.user.update({ where: { id }, data: { ...data, userTypeId }, include }),
      );
    },

    /** Removes the user and everything that belongs to them, including reports they received. */
    async remove(id: number): Promise<void> {
      await prisma.$transaction([
        prisma.report.deleteMany({
          where: { OR: [{ userId: id }, { comment: { reading: { userId: id } } }] },
        }),
        prisma.comment.deleteMany({ where: { reading: { userId: id } } }),
        prisma.reading.deleteMany({ where: { userId: id } }),
        prisma.user.delete({ where: { id } }),
      ]);
    },
  };
}

export type UserRepository = ReturnType<typeof createUserRepository>;
