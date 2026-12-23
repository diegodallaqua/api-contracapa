import { z } from 'zod';
import { emailField, nameField, passwordField, userSchema } from '../users/users.schemas.ts';

export const registerSchema = z.object({
  name: nameField,
  email: emailField,
  password: passwordField,
});

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Informe sua senha.'),
});

export const sessionSchema = z.object({
  user: userSchema.nullable(),
  csrfToken: z.string().nullable(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
