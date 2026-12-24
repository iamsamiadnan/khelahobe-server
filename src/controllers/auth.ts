import bcrypt from "bcryptjs";
import type { RequestHandler } from "express";
import { z } from "zod";
import { db } from "../db";
import { HttpError } from "../errors";
import { clearAuthCookie, setAuthCookie } from "../middleware/auth";
import { selectUsers, type User } from "../users";
import { validate } from "../validate";

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email"));

const registerSchema = z.strictObject({
  name: z.string().trim().min(1, "Enter your name").max(100, "Name is too long"),
  email,
  // bcrypt ignores everything after 72 bytes
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password is too long"),
  phone: z.string().trim().min(6, "Enter a valid phone number").max(20, "Phone number is too long"),
  // Admins cannot sign themselves up
  role: z.enum(["player", "owner"], "Choose player or owner"),
});

const loginSchema = z.strictObject({
  email,
  password: z.string().min(1, "Enter your password").max(72, "Password is too long"),
});

async function findUser(id: number): Promise<User> {
  const { rows } = await db.query<User>(`${selectUsers} WHERE users.id = $1`, [id]);
  return rows[0];
}

export const register: RequestHandler = async (req, res) => {
  const { name, email, password, phone, role } = validate(registerSchema, req.body);
  const passwordHash = await bcrypt.hash(password, 10);

  // ON CONFLICT settles two simultaneous sign-ups with the same email
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO users (name, email, password_hash, phone, role_id)
     SELECT $1, $2, $3, $4, id FROM roles WHERE name = $5
     ON CONFLICT (email) DO NOTHING
     RETURNING id`,
    [name, email, passwordHash, phone, role],
  );
  if (!rows[0]) {
    throw new HttpError(409, "Email already registered", { email: "Already registered" });
  }

  setAuthCookie(res, rows[0].id);
  res.status(201).json(await findUser(rows[0].id));
};

export const login: RequestHandler = async (req, res) => {
  const { email, password } = validate(loginSchema, req.body);

  const { rows } = await db.query<{ id: number; password_hash: string | null }>(
    "SELECT id, password_hash FROM users WHERE email = $1",
    [email],
  );
  const account = rows[0];
  const matches = account?.password_hash && (await bcrypt.compare(password, account.password_hash));
  // Same message for both cases, so it does not reveal which emails exist
  if (!matches) throw new HttpError(401, "Wrong email or password");

  const user = await findUser(account.id);
  if (user.isBlocked) throw new HttpError(403, "Your account is blocked");

  setAuthCookie(res, user.id);
  res.json(user);
};

export const logout: RequestHandler = (_req, res) => {
  clearAuthCookie(res);
  res.status(204).end();
};

export const me: RequestHandler = (req, res) => {
  res.json(req.user);
};
