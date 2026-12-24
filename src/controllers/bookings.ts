import type { RequestHandler } from "express";
import { z } from "zod";
import { db } from "../db";
import { pageFields, validate } from "../validate";

const listSchema = z.strictObject({
  status: z.enum(["pending", "paid", "approved", "completed", "cancelled"]).optional(),
  ...pageFields,
});

// Which bookings each role may see. $1 is the logged-in user's id
const visibleTo: Record<string, string> = {
  player: "bookings.player_id = $1",
  owner: "turfs.owner_id = $1",
  admin: "$1::int IS NOT NULL",
};

export const listBookings: RequestHandler = async (req, res) => {
  const { status, page, limit } = validate(listSchema, req.query);
  const { id, role } = req.user!;

  const from = `
    FROM bookings
    JOIN turfs ON turfs.id = bookings.turf_id
    JOIN users AS player ON player.id = bookings.player_id
    WHERE ${visibleTo[role]} AND ($2::text IS NULL OR bookings.status = $2)
  `;
  const params = [id, status ?? null];

  const [items, count] = await Promise.all([
    db.query(
      `SELECT bookings.id, bookings.turf_id AS "turfId", turfs.name AS "turfName", turfs.city,
              player.name AS "playerName", player.phone AS "playerPhone",
              to_char(bookings.booking_date, 'YYYY-MM-DD') AS date,
              bookings.start_hour AS "startHour", bookings.amount, bookings.status,
              (SELECT payments.status FROM payments WHERE payments.booking_id = bookings.id
                ORDER BY payments.id DESC LIMIT 1) AS "paymentStatus",
              bookings.created_at AS "createdAt"
       ${from}
       ORDER BY bookings.booking_date DESC, bookings.start_hour DESC, bookings.id DESC
       LIMIT $3 OFFSET $4`,
      [...params, limit, (page - 1) * limit],
    ),
    db.query<{ total: number }>(`SELECT count(*)::int AS total ${from}`, params),
  ]);

  res.json({ items: items.rows, total: count.rows[0].total, page, limit });
};
