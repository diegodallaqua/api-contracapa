import { describe, expect, it, vi } from 'vitest';
import { buildUser } from '../../../tests/support/builders.ts';
import { fake } from '../../../tests/support/fake.ts';
import { createPasswordHasher } from '../../shared/password-hasher.ts';
import type { User } from './user.ts';
import type { UserRepository } from './users.repository.ts';
import { createUserService } from './users.service.ts';

const passwordHasher = createPasswordHasher(4);

const createService = (users: Partial<UserRepository>) =>
  createUserService({ userRepository: fake<UserRepository>(users), passwordHasher });

const input = {
  name: 'Clara Mendes',
  email: 'clara@example.com',
  password: 'uma senha longa',
  type: 'reader',
} as const;

describe('create', () => {
  it('stores the password only as a bcrypt hash', async () => {
    const create = vi.fn<UserRepository['create']>().mockResolvedValue(buildUser());
    const service = createService({ findByEmail: vi.fn().mockResolvedValue(null), create });

    await service.create(input);

    const [saved] = create.mock.calls[0] ?? [];
    expect(saved).not.toHaveProperty('password');
    expect(saved?.passwordHash).toMatch(/^\$2b\$/);
    await expect(passwordHasher.matches(input.password, saved?.passwordHash ?? '')).resolves.toBe(
      true,
    );
  });

  it('refuses an e-mail that is already in use, pointing at the field', async () => {
    const service = createService({ findByEmail: vi.fn().mockResolvedValue(buildUser()) });

    await expect(service.create(input)).rejects.toMatchObject({
      kind: 'conflict',
      code: 'EMAIL_IN_USE',
      fields: { email: 'Já existe uma conta com este e-mail.' },
    });
  });
});

describe('update', () => {
  it('keeps the current password when no other is given', async () => {
    const update = vi.fn().mockResolvedValue(buildUser());
    const service = createService({ findById: vi.fn().mockResolvedValue(buildUser()), update });

    await service.update(1, { name: 'Clara M.', email: 'clara@example.com' });

    expect(update).toHaveBeenCalledWith(1, { name: 'Clara M.', email: 'clara@example.com' });
  });

  it('refuses the e-mail of another account', async () => {
    const service = createService({
      findById: vi.fn().mockResolvedValue(buildUser()),
      findByEmail: vi.fn().mockResolvedValue(buildUser({ id: 2, email: 'rafael@example.com' })),
    });

    await expect(service.update(1, { email: 'rafael@example.com' })).rejects.toMatchObject({
      code: 'EMAIL_IN_USE',
    });
  });

  it('never changes the type of the demo account, only its other data', async () => {
    const demoUser = buildUser({ type: 'demo' });
    const update = vi.fn().mockResolvedValue(demoUser);
    const service = createService({ findById: vi.fn().mockResolvedValue(demoUser), update });

    for (const type of ['admin', 'reader'] as const) {
      await expect(service.update(1, { name: 'Clara M.', type })).rejects.toMatchObject({
        kind: 'conflict',
        code: 'DEMO_TYPE_LOCKED',
      });
    }
    expect(update).not.toHaveBeenCalled();

    await service.update(1, { name: 'Clara M.' });
    expect(update).toHaveBeenCalledWith(1, { name: 'Clara M.' });
  });
});

describe('last administrator', () => {
  const admin = buildUser({ type: 'admin' });

  const withAdmins = (total: number, user: User = admin) => ({
    findById: vi.fn().mockResolvedValue(user),
    countByType: vi.fn().mockResolvedValue(total),
    remove: vi.fn().mockResolvedValue(undefined),
  });

  it('cannot be deleted or become a reader', async () => {
    const users = withAdmins(1);
    const service = createService(users);

    await expect(service.remove(1)).rejects.toMatchObject({ code: 'LAST_ADMIN' });
    await expect(service.update(1, { type: 'reader' })).rejects.toMatchObject({
      code: 'LAST_ADMIN',
    });
    expect(users.remove).not.toHaveBeenCalled();
  });

  it('does not stop the removal of other accounts', async () => {
    const anotherAdmin = withAdmins(2);
    await createService(anotherAdmin).remove(1);
    expect(anotherAdmin.remove).toHaveBeenCalledWith(1);

    const reader = withAdmins(1, buildUser());
    await createService(reader).remove(1);
    expect(reader.remove).toHaveBeenCalledWith(1);
  });
});
