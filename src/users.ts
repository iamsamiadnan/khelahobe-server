export type User = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  isBlocked: boolean;
  createdAt: Date;
};

// The one place that decides which user columns leave the server (never password_hash)
export const selectUsers = `
  SELECT users.id, users.name, users.email, users.phone, roles.name AS role,
         users.is_blocked AS "isBlocked", users.created_at AS "createdAt"
  FROM users
  JOIN roles ON roles.id = users.role_id
`;
