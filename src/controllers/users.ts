import type { RequestHandler } from "express";
import { z } from "zod";
import { db } from "../db";
import { HttpError } from "../errors";
import { selectUsers, type User } from "../users";
import { pageFields, validate } from "../validate";

const listSchema = z.strictObject({
  search: z.string().trim().max(100).default(""),
  role: z.string().default(""),
  ...pageFields,
});

const idSchema = z.object({ id: z.coerce.number().int().positive().max(2147483647) });

const updateSchema = z
  .strictObject({ role: z.string().optional(), isBlocked: z.boolean().optional() })
  .refine((body) => body.role !== undefined || body.isBlocked !== undefined, {
    message: "Send role or isBlocked",
  });

export const listUsers: RequestHandler = async (req, res) => {
  const { search, role, page, limit } = validate(listSchema, req.query);

  // Escaped so that % and _ are searched for literally
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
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

export const updateUser: RequestHandler = async (req, res) => {
  const { id } = validate(idSchema, req.params);
  const { role, isBlocked } = validate(updateSchema, req.body);

  // Stops an admin from locking themselves out
  if (id === req.user!.id) throw new HttpError(403, "You cannot change your own account");

  let roleId: number | null = null;
  if (role !== undefined) {
    const { rows } = await db.query<{ id: number }>("SELECT id FROM roles WHERE name = $1", [role]);
    if (!rows[0]) throw new HttpError(400, "Invalid input", { role: "Unknown role" });
    roleId = rows[0].id;
  }

  const { rowCount } = await db.query(
    `UPDATE users
     SET role_id = COALESCE($2, role_id), is_blocked = COALESCE($3, is_blocked)
     WHERE id = $1`,
    [id, roleId, isBlocked ?? null],
  );
  if (!rowCount) throw new HttpError(404, "User not found");

  const { rows } = await db.query<User>(`${selectUsers} WHERE users.id = $1`, [id]);
  res.json(rows[0]);
};
