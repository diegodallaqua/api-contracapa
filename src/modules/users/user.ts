export const USER_TYPES = ['admin', 'reader', 'demo'] as const;

/** Values of `user_type.name`. The demo account only browses the example shelf. */
export type UserType = (typeof USER_TYPES)[number];

export interface User {
  id: number;
  name: string;
  email: string;
  type: UserType;
  createdAt: Date;
  passwordHash: string;
}
