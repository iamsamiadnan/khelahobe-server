import type { RequestHandler } from "express";
import { z } from "zod";
import { db } from "../db";
import { HttpError } from "../errors";
import { idSchema, pageFields, validate } from "../validate";

const listSchema = z.strictObject({
  status: z.enum(["pending", "paid", "approved", "completed", "cancelled"]).optional(),
  ...pageFields,
});

const hour = (message: string) => z.number(message).int(message).min(0, message).max(24, message);

const createSchema = z.strictObject({
  turfId: z.number("Choose a turf").int("Choose a turf").positive("Choose a turf").max(2147483647),
  date: z.iso.date("Choose a date"),
  startHour: hour("Choose a start time"),
  endHour: hour("Choose an end time"),
});

const statusSchema = z.strictObject({
  status: z.literal("cancelled", "A booking can only be cancelled"),
});

const selectBookings = `
  SELECT bookings.id, bookings.turf_id AS "turfId", turfs.name AS "turfName", turfs.city,
         player.name AS "playerName", player.phone AS "playerPhone",
         to_char(bookings.booking_date, 'YYYY-MM-DD') AS date,
         bookings.start_hour AS "startHour", bookings.end_hour AS "endHour",
         bookings.amount, bookings.status,
         (SELECT payments.status FROM payments WHERE payments.booking_id = bookings.id
           ORDER BY payments.status = 'paid' DESC, payments.id DESC LIMIT 1) AS "paymentStatus",
         bookings.created_at AS "createdAt"
  FROM bookings
  JOIN turfs ON turfs.id = bookings.turf_id
  JOIN users AS player ON player.id = bookings.player_id
`;

async function findBooking(id: number) {
  const { rows } = await db.query(`${selectBookings} WHERE bookings.id = $1`, [id]);
  return rows[0];
}

const hourInMs = 60 * 60 * 1000;

// Dates and hours are Bangladesh time, which is UTC+6 all year
function checkTime(date: string, startHour: number) {
  const today = new Date(Date.now() + 6 * hourInMs).toISOString().slice(0, 10);
  const daysAhead = (Date.parse(date) - Date.parse(today)) / (24 * hourInMs);
  if (daysAhead < 0 || daysAhead > 30) {
    throw new HttpError(400, "Invalid input", { date: "Choose a date within the next 30 days" });
  }
  if (Date.parse(`${date}T00:00:00+06:00`) + startHour * hourInMs <= Date.now()) {
    throw new HttpError(400, "Invalid input", { startHour: "That time has already passed" });
  }
}

// Which bookings each role may see. $1 is the logged-in user's id
const visibleTo: Record<string, string> = {
  player: "bookings.player_id = $1",
  owner: "turfs.owner_id = $1",
  admin: "$1::int IS NOT NULL",
};

export const listBookings: RequestHandler = async (req, res) => {
  const { status, page, limit } = validate(listSchema, req.query);
  const { id, role } = req.user!;

  const where = `WHERE ${visibleTo[role]} AND ($2::text IS NULL OR bookings.status = $2)`;
  const params = [id, status ?? null];

  const [items, count] = await Promise.all([
    db.query(
      `${selectBookings} ${where}
       ORDER BY bookings.booking_date DESC, bookings.start_hour DESC, bookings.id DESC
       LIMIT $3 OFFSET $4`,
      [...params, limit, (page - 1) * limit],
    ),
    db.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM bookings JOIN turfs ON turfs.id = bookings.turf_id ${where}`,
      params,
    ),
  ]);

  res.json({ items: items.rows, total: count.rows[0].total, page, limit });
};

export const createBooking: RequestHandler = async (req, res) => {
  const { turfId, date, startHour, endHour } = validate(createSchema, req.body);
  if (endHour <= startHour) {
    throw new HttpError(400, "Invalid input", { endHour: "End time must be after start time" });
  }

  const { rows } = await db.query<{ price: number; open: number; close: number }>(
    `SELECT price_per_hour AS price, open_hour AS open, close_hour AS close
     FROM turfs WHERE id = $1`,
    [turfId],
  );
  const turf = rows[0];
  if (!turf) throw new HttpError(404, "Turf not found");

  if (startHour < turf.open || endHour > turf.close) {
    throw new HttpError(400, "Invalid input", {
      startHour: "Choose hours between the opening and closing time",
    });
  }
  checkTime(date, startHour);

  let id: number;
  try {
    // The price comes from the turf, never from the client
    const created = await db.query<{ id: number }>(
      `INSERT INTO bookings (turf_id, player_id, booking_date, start_hour, end_hour, amount)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [turfId, req.user!.id, date, startHour, endHour, (endHour - startHour) * turf.price],
    );
    id = created.rows[0].id;
  } catch (error) {
    // 23P01: the database found an overlapping booking, even one made a moment ago
    if ((error as { code?: string }).code === "23P01") {
      throw new HttpError(409, "That time is already booked");
    }
    throw error;
  }

  res.status(201).json(await findBooking(id));
};

export const updateBookingStatus: RequestHandler = async (req, res) => {
  const { id } = validate(idSchema, req.params);
  const { status } = validate(statusSchema, req.body);

  const { rowCount } = await db.query(
    "UPDATE bookings SET status = $3 WHERE id = $1 AND player_id = $2 AND status = 'pending'",
    [id, req.user!.id, status],
  );
  if (!rowCount) {
    const { rows } = await db.query("SELECT 1 FROM bookings WHERE id = $1 AND player_id = $2", [
      id,
      req.user!.id,
    ]);
    if (!rows.length) throw new HttpError(404, "Booking not found");
    throw new HttpError(409, "Only a pending booking can be cancelled");
  }

  res.json(await findBooking(id));
};
