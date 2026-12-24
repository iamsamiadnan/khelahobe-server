import type { RequestHandler } from "express";
import { z } from "zod";
import { db } from "../db";
import { HttpError } from "../errors";
import { deleteImage, saveImage } from "../images";
import { idSchema, likePattern, pageFields, validate } from "../validate";

function text(missing: string, max: number, tooLong: string) {
  return z.string(missing).trim().min(1, missing).max(max, tooLong);
}

// Multipart fields arrive as strings, and an empty string must not turn into 0
function wholeNumber(min: number, max: number, message: string, tooHigh = message) {
  return z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.coerce.number(message).int(message).min(min, message).max(max, tooHigh),
  );
}

const turfFields = {
  name: text("Enter the turf name", 100, "Name is too long"),
  city: text("Enter the city", 100, "City is too long"),
  address: text("Enter the address", 200, "Address is too long"),
  sport: z.enum(["football", "cricket", "badminton"], "Choose football, cricket or badminton"),
  description: z.string().trim().max(1000, "Description is too long").optional(),
  pricePerHour: wholeNumber(1, 1000000, "Enter a price above 0", "Price is too high"),
  openHour: wholeNumber(0, 23, "Opening hour must be between 0 and 23"),
  closeHour: wholeNumber(1, 24, "Closing hour must be between 1 and 24"),
};

// Accepted and then ignored: only an uploaded file can set the image.
// A browser form with no file chosen sends "image" as an empty text field
const ignored = {
  imageUrl: z.unknown().optional(),
  image: z.literal("", 'Send one file, in the "image" field').optional(),
};

const createSchema = z.strictObject({ ...turfFields, ...ignored });

const updateSchema = z
  .strictObject({ ...turfFields, ...ignored, removeImage: z.enum(["true", "false"]) })
  .partial();

// A filter left empty in the search form means "any"
function filter<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === "" ? undefined : value), schema.optional());
}

const price = z.coerce
  .number("Enter a price")
  .int("Enter a price")
  .min(0, "Enter a price")
  .max(1000000, "Price is too high");

const listSchema = z.strictObject({
  search: filter(z.string().trim().max(100, "Search is too long")),
  city: filter(z.string().trim().max(100, "City is too long")),
  sport: filter(turfFields.sport),
  minPrice: filter(price),
  maxPrice: filter(price),
  sort: filter(z.enum(["newest", "price_asc", "price_desc", "name"], "Unknown sort order")),
  ...pageFields,
});

// Only these fixed strings reach ORDER BY
const orderBy = {
  newest: "turfs.created_at DESC, turfs.id DESC",
  price_asc: "turfs.price_per_hour, turfs.id",
  price_desc: "turfs.price_per_hour DESC, turfs.id",
  name: "turfs.name, turfs.id",
};

const slotsSchema = z.strictObject({ date: z.iso.date("Choose a date") });

const selectTurfs = `
  SELECT turfs.id, turfs.owner_id AS "ownerId", users.name AS "ownerName", turfs.name,
         turfs.city, turfs.address, turfs.sport, turfs.description,
         turfs.price_per_hour AS "pricePerHour", turfs.open_hour AS "openHour",
         turfs.close_hour AS "closeHour", turfs.image_url AS "imageUrl"
  FROM turfs
  JOIN users ON users.id = turfs.owner_id
`;

type Turf = {
  name: string;
  city: string;
  address: string;
  sport: string;
  description: string;
  pricePerHour: number;
  openHour: number;
  closeHour: number;
  imageUrl: string | null;
};

// Someone else's turf is reported as missing, so ids cannot be probed
const notFound = () => new HttpError(404, "Turf not found");

async function findTurf(id: number, ownerId: number): Promise<Turf> {
  const { rows } = await db.query<Turf>(
    `${selectTurfs} WHERE turfs.id = $1 AND turfs.owner_id = $2`,
    [id, ownerId],
  );
  if (!rows[0]) throw notFound();
  return rows[0];
}

function checkHours({ openHour, closeHour }: { openHour: number; closeHour: number }) {
  if (closeHour <= openHour) {
    throw new HttpError(400, "Invalid input", {
      closeHour: "Closing hour must be later than opening hour",
    });
  }
}

function columns(turf: Turf) {
  return [
    turf.name,
    turf.city,
    turf.address,
    turf.sport,
    turf.description,
    turf.pricePerHour,
    turf.openHour,
    turf.closeHour,
    turf.imageUrl,
  ];
}

export const listTurfs: RequestHandler = async (req, res) => {
  const { search, city, sport, minPrice, maxPrice, sort, page, limit } = validate(
    listSchema,
    req.query,
  );

  const where = `
    WHERE (turfs.name ILIKE $1 OR turfs.city ILIKE $1 OR turfs.address ILIKE $1)
      AND ($2::text IS NULL OR lower(turfs.city) = lower($2))
      AND ($3::text IS NULL OR turfs.sport = $3)
      AND ($4::int IS NULL OR turfs.price_per_hour >= $4)
      AND ($5::int IS NULL OR turfs.price_per_hour <= $5)
  `;
  const params = [
    likePattern(search ?? ""),
    city ?? null,
    sport ?? null,
    minPrice ?? null,
    maxPrice ?? null,
  ];

  const [items, count] = await Promise.all([
    db.query(
      `${selectTurfs} ${where} ORDER BY ${orderBy[sort ?? "newest"]} LIMIT $6 OFFSET $7`,
      [...params, limit, (page - 1) * limit],
    ),
    db.query<{ total: number }>(`SELECT count(*)::int AS total FROM turfs ${where}`, params),
  ]);

  res.json({ items: items.rows, total: count.rows[0].total, page, limit });
};

export const listSlots: RequestHandler = async (req, res) => {
  const { id } = validate(idSchema, req.params);
  const { date } = validate(slotsSchema, req.query);

  const { rows } = await db.query(
    `SELECT hour AS "startHour",
            $2::date + make_interval(hours => hour) > now() AT TIME ZONE 'Asia/Dhaka'
            AND NOT EXISTS (
              SELECT 1 FROM bookings
              WHERE bookings.turf_id = turfs.id AND bookings.booking_date = $2::date
                AND bookings.status <> 'cancelled'
                AND bookings.start_hour <= hour AND bookings.end_hour > hour
            ) AS available
     FROM turfs, generate_series(turfs.open_hour, turfs.close_hour - 1) AS hour
     WHERE turfs.id = $1
     ORDER BY hour`,
    [id, date],
  );
  // Every turf opens for at least one hour, so no rows means no turf
  if (!rows.length) throw notFound();
  res.json(rows);
};

export const listMyTurfs: RequestHandler = async (req, res) => {
  const { rows } = await db.query(
    `${selectTurfs} WHERE turfs.owner_id = $1 ORDER BY turfs.id DESC`,
    [req.user!.id],
  );
  res.json(rows);
};

// Public, so unlike findTurf it does not filter by owner
export const getTurf: RequestHandler = async (req, res) => {
  const { id } = validate(idSchema, req.params);
  const { rows } = await db.query<Turf>(`${selectTurfs} WHERE turfs.id = $1`, [id]);
  if (!rows[0]) throw notFound();
  res.json(rows[0]);
};

export const createTurf: RequestHandler = async (req, res) => {
  const input = validate(createSchema, req.body);
  checkHours(input);

  const imageUrl = req.file ? await saveImage(req.file) : null;

  let id: number;
  try {
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO turfs (name, city, address, sport, description, price_per_hour,
                          open_hour, close_hour, image_url, owner_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [...columns({ ...input, description: input.description ?? "", imageUrl }), req.user!.id],
    );
    id = rows[0].id;
  } catch (error) {
    await deleteImage(imageUrl);
    throw error;
  }

  res.status(201).json(await findTurf(id, req.user!.id));
};

export const updateTurf: RequestHandler = async (req, res) => {
  const { id } = validate(idSchema, req.params);
  const current = await findTurf(id, req.user!.id);

  const { removeImage, imageUrl: _url, image: _field, ...changes } = validate(updateSchema, req.body);
  const file = req.file;
  if (!file && !removeImage && Object.keys(changes).length === 0) {
    throw new HttpError(400, "Invalid input", { body: "Nothing to update" });
  }

  const turf: Turf = { ...current, ...changes };
  // Checked on the merged turf, because only one of the two hours may have been sent
  checkHours(turf);

  if (removeImage === "true") turf.imageUrl = null;
  if (file) turf.imageUrl = await saveImage(file);

  try {
    await db.query(
      `UPDATE turfs
       SET name = $1, city = $2, address = $3, sport = $4, description = $5,
           price_per_hour = $6, open_hour = $7, close_hour = $8, image_url = $9
       WHERE id = $10 AND owner_id = $11`,
      [...columns(turf), id, req.user!.id],
    );
  } catch (error) {
    if (file) await deleteImage(turf.imageUrl);
    throw error;
  }

  if (turf.imageUrl !== current.imageUrl) await deleteImage(current.imageUrl);
  res.json(await findTurf(id, req.user!.id));
};

export const deleteTurf: RequestHandler = async (req, res) => {
  const { id } = validate(idSchema, req.params);
  const current = await findTurf(id, req.user!.id);

  try {
    await db.query("DELETE FROM turfs WHERE id = $1 AND owner_id = $2", [id, req.user!.id]);
  } catch (error) {
    // 23503: a booking still points at this turf
    if ((error as { code?: string }).code === "23503") {
      throw new HttpError(409, "This turf has bookings and cannot be deleted");
    }
    throw error;
  }

  await deleteImage(current.imageUrl);
  res.status(204).end();
};
