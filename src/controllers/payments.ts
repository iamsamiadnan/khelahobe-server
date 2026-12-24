import { randomBytes } from "node:crypto";
import type { RequestHandler } from "express";
import { z } from "zod";
import { config } from "../config";
import { db } from "../db";
import { HttpError } from "../errors";
import { createSession, isPaymentValid } from "../sslcommerz";
import { idSchema, pageFields, userFields, validate } from "../validate";

const listSchema = z.strictObject(pageFields);

export const listPayments: RequestHandler = async (req, res) => {
  const { page, limit } = validate(listSchema, req.query);

  // An owner sees payments for their own turfs only, the admin sees all
  const { id, role } = req.user!;
  const ownerId = role === "owner" ? id : null;

  const [items, count] = await Promise.all([
    db.query(
      `SELECT payments.id, payments.tran_id AS "tranId", turfs.name AS "turfName",
              player.name AS "playerName", payments.amount, payments.status,
              payments.created_at AS "createdAt"
       FROM payments
       JOIN bookings ON bookings.id = payments.booking_id
       JOIN turfs ON turfs.id = bookings.turf_id
       JOIN users AS player ON player.id = bookings.player_id
       WHERE $3::int IS NULL OR turfs.owner_id = $3
       ORDER BY payments.id DESC
       LIMIT $1 OFFSET $2`,
      [limit, (page - 1) * limit, ownerId],
    ),
    db.query<{ total: number }>(
      `SELECT count(*)::int AS total
       FROM payments
       JOIN bookings ON bookings.id = payments.booking_id
       JOIN turfs ON turfs.id = bookings.turf_id
       WHERE $1::int IS NULL OR turfs.owner_id = $1`,
      [ownerId],
    ),
  ]);

  res.json({ items: items.rows, total: count.rows[0].total, page, limit });
};

const paySchema = z.strictObject({ phone: userFields.phone.optional() });

export const startPayment: RequestHandler = async (req, res) => {
  const { id } = validate(idSchema, req.params);
  const { phone } = validate(paySchema, req.body);
  if (!config.sslcommerz.storeId || !config.sslcommerz.storePassword) {
    throw new HttpError(503, "Online payment is not set up on this server");
  }

  const { rows } = await db.query<{ amount: number; status: string; turfName: string }>(
    `SELECT bookings.amount, bookings.status, turfs.name AS "turfName"
     FROM bookings JOIN turfs ON turfs.id = bookings.turf_id
     WHERE bookings.id = $1 AND bookings.player_id = $2`,
    [id, req.user!.id],
  );
  const booking = rows[0];
  if (!booking) throw new HttpError(404, "Booking not found");
  if (booking.status !== "pending") {
    throw new HttpError(409, "Only a pending booking can be paid");
  }

  const contact = phone ?? req.user!.phone;
  if (!contact) {
    throw new HttpError(400, "Invalid input", { phone: "Enter your phone number" });
  }
  if (phone) await db.query("UPDATE users SET phone = $2 WHERE id = $1", [req.user!.id, phone]);

  // At most 30 characters, the gateway's limit
  const tranId = `KH${id}-${randomBytes(8).toString("hex")}`;
  await db.query("INSERT INTO payments (booking_id, tran_id, amount) VALUES ($1, $2, $3)", [
    id,
    tranId,
    booking.amount,
  ]);

  const callback = `${config.serverUrl}/api/payments`;
  try {
    const url = await createSession({
      tran_id: tranId,
      total_amount: String(booking.amount),
      currency: "BDT",
      success_url: `${callback}/success`,
      fail_url: `${callback}/fail`,
      cancel_url: `${callback}/cancel`,
      ipn_url: `${callback}/ipn`,
      emi_option: "0",
      cus_name: req.user!.name,
      cus_email: req.user!.email,
      cus_phone: contact,
      // The gateway requires an address, which the app does not collect
      cus_add1: "Dhaka",
      cus_city: "Dhaka",
      cus_postcode: "1000",
      cus_country: "Bangladesh",
      shipping_method: "NO",
      num_of_item: "1",
      product_name: booking.turfName,
      product_category: "turf booking",
      product_profile: "general",
    });
    res.json({ url });
  } catch (error) {
    console.error(error);
    await db.query("UPDATE payments SET status = 'failed' WHERE tran_id = $1", [tranId]);
    throw new HttpError(502, "Could not start the payment. Please try again");
  }
};

async function markPaid(paymentId: number, bookingId: number, valId: string) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const { rowCount } = await client.query(
      `UPDATE payments SET status = 'paid', val_id = $2, paid_at = now()
       WHERE id = $1 AND status <> 'paid'`,
      [paymentId, valId],
    );
    // A booking cancelled in the meantime stays cancelled; the paid row records the money
    if (rowCount) {
      await client.query("UPDATE bookings SET status = 'paid' WHERE id = $1 AND status = 'pending'", [
        bookingId,
      ]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Anyone can post to these URLs, so only the gateway's own answer marks a payment paid
async function confirmPayment(body: unknown): Promise<boolean> {
  const { tran_id: tranId, val_id: valId } = (body ?? {}) as Record<string, unknown>;
  if (typeof tranId !== "string") return false;

  const { rows } = await db.query<{ id: number; booking_id: number; amount: number; status: string }>(
    "SELECT id, booking_id, amount, status FROM payments WHERE tran_id = $1",
    [tranId],
  );
  const payment = rows[0];
  if (!payment) return false;
  if (payment.status === "paid") return true;

  if (typeof valId !== "string" || !(await isPaymentValid(valId, tranId, payment.amount))) {
    return false;
  }
  await markPaid(payment.id, payment.booking_id, valId);
  return true;
}

function resultPage(result: "success" | "failed" | "cancelled") {
  return `${config.clientUrl}/dashboard/player?payment=${result}`;
}

export const paymentSuccess: RequestHandler = async (req, res) => {
  // The payer's browser is waiting, so an error still sends them back to the app
  const paid = await confirmPayment(req.body).catch((error) => {
    console.error(error);
    return false;
  });
  res.redirect(303, resultPage(paid ? "success" : "failed"));
};

export const paymentIpn: RequestHandler = async (req, res) => {
  await confirmPayment(req.body);
  res.sendStatus(200);
};

function endPayment(status: "failed" | "cancelled"): RequestHandler {
  return async (req, res) => {
    await db.query("UPDATE payments SET status = $2 WHERE tran_id = $1 AND status = 'initiated'", [
      String(req.body?.tran_id ?? ""),
      status,
    ]);
    res.redirect(303, resultPage(status));
  };
}

export const paymentFail = endPayment("failed");
export const paymentCancel = endPayment("cancelled");
