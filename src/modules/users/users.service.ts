import { AppError } from '../../shared/app-error.ts';
import type { PasswordHasher } from '../../shared/password-hasher.ts';
import type { ListQuery } from '../../shared/validation.ts';
import type { User } from './user.ts';
import type { UserRepository } from './users.repository.ts';
import type { CreateUserInput, UpdateUserInput } from './users.schemas.ts';

interface Dependencies {
  userRepository: UserRepository;
  passwordHasher: PasswordHasher;
}

export function createUserService({ userRepository, passwordHasher }: Dependencies) {
  async function getUser(id: number): Promise<User> {
    const user = await userRepository.findById(id);
    if (!user) throw new AppError('notFound', 'USER_NOT_FOUND', 'Usuário não encontrado.');
    return user;
  }

  async function ensureEmailIsFree(email: string): Promise<void> {
    if (await userRepository.findByEmail(email)) {
      const message = 'Já existe uma conta com este e-mail.';
      throw new AppError('conflict', 'EMAIL_IN_USE', message, { fields: { email: message } });
    }
  }

  /** Without any administrator, nobody could open the admin panel again. */
  async function ensureIsNotLastAdmin(user: User): Promise<void> {
    if (user.type === 'admin' && (await userRepository.countByType('admin')) <= 1) {
      throw new AppError(
        'conflict',
        'LAST_ADMIN',
        'Esta é a única conta de administrador. Promova outra pessoa antes de continuar.',
      );
    }
  }

  /** Anyone can open the demo account, so every visitor would get what a new type allows. */
  function ensureIsNotDemo(user: User): void {
    if (user.type === 'demo') {
      throw new AppError(
        'conflict',
        'DEMO_TYPE_LOCKED',
        'O tipo da conta de demonstração não pode ser alterado.',
      );
    }
  }

  return {
    list(query: ListQuery): Promise<{ items: User[]; total: number }> {
      return userRepository.list(query);
    },

    async create({ password, ...data }: CreateUserInput): Promise<User> {
      await ensureEmailIsFree(data.email);
      return userRepository.create({ ...data, passwordHash: await passwordHasher.hash(password) });
    },

    async update(id: number, { password, ...changes }: UpdateUserInput): Promise<User> {
      const user = await getUser(id);

      if (changes.type) ensureIsNotDemo(user);
      if (changes.email && changes.email !== user.email) await ensureEmailIsFree(changes.email);
      if (changes.type && changes.type !== 'admin') await ensureIsNotLastAdmin(user);

      return userRepository.update(id, {
        ...changes,
        ...(password && { passwordHash: await passwordHasher.hash(password) }),
      });
    },

    async remove(id: number): Promise<void> {
      await ensureIsNotLastAdmin(await getUser(id));
      await userRepository.remove(id);
    },
  };
}

export type UserService = ReturnType<typeof createUserService>;
