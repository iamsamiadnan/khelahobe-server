import bcrypt from "bcryptjs";
import type { RequestHandler } from "express";
import { z } from "zod";
import { db } from "../db";
import { HttpError } from "../errors";
import { verifyGoogleToken } from "../firebase";
import { clearAuthCookie, setAuthCookie } from "../middleware/auth";
import { selectUsers, type User } from "../users";
import { validate } from "../validate";

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email"));

// Admins cannot sign themselves up
const signUpRole = z.enum(["player", "owner"], "Choose player or owner");

const registerSchema = z.strictObject({
  name: z.string().trim().min(1, "Enter your name").max(100, "Name is too long"),
  email,
  // bcrypt ignores everything after 72 bytes
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password is too long"),
  phone: z.string().trim().min(6, "Enter a valid phone number").max(20, "Phone number is too long"),
  role: signUpRole,
});

const loginSchema = z.strictObject({
  email,
  password: z.string().min(1, "Enter your password").max(72, "Password is too long"),
});

const googleSchema = z.strictObject({
  credential: z.string().min(1, "Missing Google credential").max(4096, "Credential is too long"),
  // Only for a first-time sign-up; an existing account keeps its role
  role: signUpRole.default("player"),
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

export const googleLogin: RequestHandler = async (req, res) => {
  const { credential, role } = validate(googleSchema, req.body);
  const { googleId, email, name } = await verifyGoogleToken(credential);

  // A linked Google account wins over an email match
  const { rows } = await db.query<{ id: number; google_id: string | null; is_blocked: boolean }>(
    `SELECT id, google_id, is_blocked FROM users
     WHERE google_id = $1 OR email = $2
     ORDER BY google_id = $1 DESC NULLS LAST
     LIMIT 1`,
    [googleId, email],
  );
  let account = rows[0];

  if (!account) {
    const created = await db.query(
      `INSERT INTO users (name, email, google_id, role_id)
       SELECT $1, $2, $3, id FROM roles WHERE name = $4
       ON CONFLICT DO NOTHING
       RETURNING id, google_id, is_blocked`,
      [name, email, googleId, role],
    );
    account = created.rows[0];
    if (!account) throw new HttpError(409, "Please try again");
  }

  if (account.is_blocked) throw new HttpError(403, "Your account is blocked");

  if (account.google_id !== googleId) {
    // Link only where Google itself runs the mailbox. Elsewhere "verified" may be out of date.
    // Firebase tokens carry no Workspace domain claim, so Gmail is the only case we can tell
    if (account.google_id || !email.endsWith("@gmail.com")) {
      throw new HttpError(409, "This email is already registered. Log in with your password");
    }
    await db.query("UPDATE users SET google_id = $2 WHERE id = $1", [account.id, googleId]);
  }

  setAuthCookie(res, account.id);
  res.json(await findUser(account.id));
};

export const logout: RequestHandler = (_req, res) => {
  clearAuthCookie(res);
  res.status(204).end();
};

export const me: RequestHandler = (req, res) => {
  res.json(req.user);
};
