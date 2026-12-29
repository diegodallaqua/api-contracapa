import { z } from 'zod';
import { FICTIONAL_EMAIL_SUFFIX } from '../users/user.ts';
import { emailField, nameField, passwordField, userSchema } from '../users/users.schemas.ts';

export const registerSchema = z.object({
  name: nameField,
  // The public demo shows the comments of these accounts, so readers cannot sign up as one.
  email: emailField.refine(
    (value) => !value.endsWith(FICTIONAL_EMAIL_SUFFIX),
    'Informe um e-mail válido.',
  ),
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
