import type { RequestHandler } from "express";
import { z } from "zod";
import { db } from "../db";
import { selectNotification } from "../notifications";
import { pageFields, validate } from "../validate";

const listSchema = z.strictObject(pageFields);

export const listNotifications: RequestHandler = async (req, res) => {
  const { page, limit } = validate(listSchema, req.query);
  const { id } = req.user!;

  const [items, count] = await Promise.all([
    db.query(
      `SELECT ${selectNotification} FROM notifications WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
      [id, limit, (page - 1) * limit],
    ),
    db.query<{ total: number }>(
      "SELECT count(*)::int AS total FROM notifications WHERE user_id = $1",
      [id],
    ),
  ]);

  res.json({ items: items.rows, total: count.rows[0].total, page, limit });
};
