import bcrypt from "bcryptjs";
import type { RequestHandler } from "express";
import { z } from "zod";
import { db } from "../db";
import { HttpError } from "../errors";
import { clearAuthCookie } from "../middleware/auth";
import { selectUsers, type User } from "../users";
import { idSchema, likePattern, pageFields, userFields, validate } from "../validate";

const listSchema = z.strictObject({
  search: z.string().trim().max(100).default(""),
  role: z.string().default(""),
  ...pageFields,
});

const createSchema = z.strictObject({ ...userFields, role: z.string("Choose a role") });

const updateSchema = z
  .strictObject({
    name: userFields.name.optional(),
    email: userFields.email.optional(),
    phone: userFields.phone.optional(),
    role: z.string().optional(),
    isBlocked: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing to update" });

const profileSchema = z.strictObject({
  name: userFields.name,
  // A blank field counts as not sent, which only an account without a phone may do
  phone: z.preprocess((value) => (value === "" ? undefined : value), userFields.phone.optional()),
});

const emailTaken = new HttpError(409, "Email already registered", { email: "Already registered" });

async function findRoleId(name: string): Promise<number> {
  const { rows } = await db.query<{ id: number }>("SELECT id FROM roles WHERE name = $1", [name]);
  if (!rows[0]) throw new HttpError(400, "Invalid input", { role: "Unknown role" });
  return rows[0].id;
}

async function findUser(id: number): Promise<User> {
  const { rows } = await db.query<User>(`${selectUsers} WHERE users.id = $1`, [id]);
  return rows[0];
}

export const listUsers: RequestHandler = async (req, res) => {
  const { search, role, page, limit } = validate(listSchema, req.query);

  const pattern = likePattern(search);
  const where = `
    WHERE (users.name ILIKE $1 OR users.email ILIKE $1)
      AND ($2 = '' OR roles.name = $2)
  `;

  const [items, count] = await Promise.all([
    db.query<User>(`${selectUsers} ${where} ORDER BY users.id DESC LIMIT $3 OFFSET $4`, [
      pattern,
      role,
      limit,
      (page - 1) * limit,
    ]),
    db.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM users JOIN roles ON roles.id = users.role_id ${where}`,
      [pattern, role],
    ),
  ]);

  res.json({ items: items.rows, total: count.rows[0].total, page, limit });
};

export const getUser: RequestHandler = async (req, res) => {
  const { id } = validate(idSchema, req.params);
  const user = await findUser(id);
  if (!user) throw new HttpError(404, "User not found");
  res.json(user);
};

export const createUser: RequestHandler = async (req, res) => {
  const { name, email, phone, role, password } = validate(createSchema, req.body);
  const roleId = await findRoleId(role);
  const passwordHash = await bcrypt.hash(password, 10);

  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO users (name, email, password_hash, phone, role_id)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO NOTHING
     RETURNING id`,
    [name, email, passwordHash, phone, roleId],
  );
  if (!rows[0]) throw emailTaken;

  res.status(201).json(await findUser(rows[0].id));
};

export const updateUser: RequestHandler = async (req, res) => {
  const { id } = validate(idSchema, req.params);
  const { name, email, phone, role, isBlocked } = validate(updateSchema, req.body);

  // Stops an admin from locking themselves out
  if (id === req.user!.id) throw new HttpError(403, "You cannot change your own account");

  const roleId = role === undefined ? null : await findRoleId(role);

  try {
    // A field that was not sent arrives as NULL and keeps its current value
    const { rowCount } = await db.query(
      `UPDATE users
       SET name = COALESCE($2, name), email = COALESCE($3, email), phone = COALESCE($4, phone),
           role_id = COALESCE($5, role_id), is_blocked = COALESCE($6, is_blocked)
       WHERE id = $1`,
      [id, name ?? null, email ?? null, phone ?? null, roleId, isBlocked ?? null],
    );
    if (!rowCount) throw new HttpError(404, "User not found");
  } catch (error) {
    // 23505: unique violation, and email is the only unique column changed here
    if ((error as { code?: string }).code === "23505") throw emailTaken;
    throw error;
  }

  res.json(await findUser(id));
};

export const deleteUser: RequestHandler = async (req, res) => {
  const { id } = validate(idSchema, req.params);
  if (id === req.user!.id) throw new HttpError(403, "You cannot delete your own account");

  try {
    const { rowCount } = await db.query("DELETE FROM users WHERE id = $1", [id]);
    if (!rowCount) throw new HttpError(404, "User not found");
  } catch (error) {
    // 23503: their turfs or bookings still point at this user
    if ((error as { code?: string }).code === "23503") {
      throw new HttpError(409, "This user has turfs or bookings. Block them instead of deleting");
    }
    throw error;
  }

  res.status(204).end();
};

export const updateMe: RequestHandler = async (req, res) => {
  const { name, phone } = validate(profileSchema, req.body);
  const { id, phone: currentPhone } = req.user!;
  if (!phone && currentPhone) {
    throw new HttpError(400, "Invalid input", { phone: "Enter a valid phone number" });
  }

  await db.query("UPDATE users SET name = $2, phone = COALESCE($3, phone) WHERE id = $1", [
    id,
    name,
    phone ?? null,
  ]);
  res.json(await findUser(id));
};

export const deleteMe: RequestHandler = async (req, res) => {
  const { id, role } = req.user!;
  if (role === "admin") throw new HttpError(403, "Admins cannot delete their own account");

  const hasBookings = new HttpError(409, "You have bookings, so your account cannot be deleted");
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    // Locks hold off new turfs, bookings and payments until the checks and deletes are done
    await client.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [id]);
    await client.query("SELECT 1 FROM bookings WHERE player_id = $1 FOR UPDATE", [id]);

    const turfs = await client.query("SELECT 1 FROM turfs WHERE owner_id = $1 LIMIT 1", [id]);
    if (turfs.rowCount) throw new HttpError(409, "Delete your turfs first");

    const kept = await client.query(
      `SELECT 1 FROM bookings
       WHERE player_id = $1
         AND (status <> 'cancelled' OR EXISTS (
           SELECT 1 FROM payments WHERE booking_id = bookings.id AND payments.status = 'paid'
         ))
       LIMIT 1`,
      [id],
    );
    if (kept.rowCount) throw hasBookings;

    await client.query("DELETE FROM bookings WHERE player_id = $1", [id]);
    await client.query("DELETE FROM users WHERE id = $1", [id]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  clearAuthCookie(res);
  res.status(204).end();
};
