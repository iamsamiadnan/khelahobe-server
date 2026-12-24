import type { RequestHandler } from "express";
import { db } from "../db";

export const listMyTurfs: RequestHandler = async (req, res) => {
  const { rows } = await db.query(
    `SELECT turfs.id, turfs.owner_id AS "ownerId", users.name AS "ownerName", turfs.name,
            turfs.city, turfs.address, turfs.sport, turfs.description,
            turfs.price_per_hour AS "pricePerHour", turfs.open_hour AS "openHour",
            turfs.close_hour AS "closeHour", turfs.image_url AS "imageUrl"
     FROM turfs
     JOIN users ON users.id = turfs.owner_id
     WHERE turfs.owner_id = $1
     ORDER BY turfs.id DESC`,
    [req.user!.id],
  );
  res.json(rows);
};
