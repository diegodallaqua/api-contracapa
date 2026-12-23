import { z } from 'zod';
import { paginated, requiredText, text } from '../../shared/validation.ts';
import { USER_TYPES, type User } from './user.ts';

const BCRYPT_MAX_BYTES = 72; // bcrypt silently ignores everything after this point.

export const nameField = requiredText(100, 'Informe seu nome para aparecer nos comentários.');

export const emailField = text(255).toLowerCase().pipe(z.email('Informe um e-mail válido.'));

export const passwordField = z
  .string()
  .min(8, 'A senha precisa ter pelo menos 8 caracteres.')
  .refine((value) => Buffer.byteLength(value) <= BCRYPT_MAX_BYTES, 'Esta senha é longa demais.');

const assignableType = z.enum(['admin', 'reader'], 'Escolha administrador ou leitor.');

export const createUserSchema = z.object({
  name: nameField,
  email: emailField,
  password: passwordField,
  type: assignableType,
});

export const updateUserSchema = createUserSchema.partial();

export const userSchema = z.object({
  id: z.int(),
  name: z.string(),
  email: z.string(),
  type: z.enum(USER_TYPES),
  createdAt: z.date(),
});

export const userListSchema = paginated(userSchema);

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type UserDto = z.infer<typeof userSchema>;

/** Keeps the password hash from ever reaching a response. */
export const toUserDto = ({ id, name, email, type, createdAt }: User): UserDto => ({
  id,
  name,
  email,
  type,
  createdAt,
});
