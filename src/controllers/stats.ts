import type { RequestHandler } from "express";
import { db } from "../db";

type Card = { label: string; value: number };

const upcoming = `
  bookings.status <> 'cancelled'
  AND bookings.booking_date + make_interval(hours => bookings.start_hour) > now() AT TIME ZONE 'Asia/Dhaka'
`;

const paidTotal = `
  SELECT COALESCE(sum(payments.amount), 0)::int
  FROM payments
  JOIN bookings ON bookings.id = payments.booking_id
  JOIN turfs ON turfs.id = bookings.turf_id
  WHERE payments.status = 'paid'
`;

// $1 is always the logged-in user's id, taken from the token
const queries: Record<string, { cards: string; byStatus: string }> = {
  player: {
    cards: `
      SELECT
        (SELECT count(*)::int FROM bookings WHERE player_id = $1) AS "Total bookings",
        (SELECT count(*)::int FROM bookings WHERE player_id = $1 AND ${upcoming}) AS "Upcoming",
        (${paidTotal} AND bookings.player_id = $1) AS "Total spent"
    `,
    byStatus: "WHERE bookings.player_id = $1",
  },
  owner: {
    cards: `
      SELECT
        (SELECT count(*)::int FROM turfs WHERE owner_id = $1) AS "Turfs",
        (SELECT count(*)::int FROM bookings JOIN turfs ON turfs.id = bookings.turf_id
          WHERE turfs.owner_id = $1) AS "Bookings",
        (SELECT count(*)::int FROM bookings JOIN turfs ON turfs.id = bookings.turf_id
          WHERE turfs.owner_id = $1 AND bookings.status = 'paid') AS "Awaiting approval",
        (${paidTotal} AND turfs.owner_id = $1) AS "Revenue"
    `,
    byStatus: "WHERE turfs.owner_id = $1",
  },
  admin: {
    cards: `
      SELECT
        (SELECT count(*)::int FROM users) AS "Users",
        (SELECT count(*)::int FROM turfs) AS "Turfs",
        (SELECT count(*)::int FROM bookings) AS "Bookings",
        (${paidTotal}) AS "Revenue"
    `,
    byStatus: "",
  },
};

export const getStats: RequestHandler = async (req, res) => {
  const { id, role } = req.user!;
  const query = queries[role];
  const params = role === "admin" ? [] : [id];

  const [cards, byStatus] = await Promise.all([
    db.query<Record<string, number>>(query.cards, params),
    db.query(
      `SELECT bookings.status, count(*)::int AS count
       FROM bookings JOIN turfs ON turfs.id = bookings.turf_id
       ${query.byStatus}
       GROUP BY bookings.status`,
      params,
    ),
  ]);

  res.json({
    cards: Object.entries(cards.rows[0]).map(([label, value]): Card => ({ label, value })),
    bookingsByStatus: byStatus.rows,
  });
};
