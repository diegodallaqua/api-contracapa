import bcrypt from 'bcrypt';

export function createPasswordHasher(cost: number) {
  return {
    hash: (password: string): Promise<string> => bcrypt.hash(password, cost),
    matches: (password: string, hash: string): Promise<boolean> => bcrypt.compare(password, hash),
  };
}

export type PasswordHasher = ReturnType<typeof createPasswordHasher>;
