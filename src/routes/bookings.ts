import { Router } from "express";
import { createBooking, listBookings, updateBookingStatus } from "../controllers/bookings";
import { startPayment } from "../controllers/payments";
import { requireRole, verifyToken } from "../middleware/auth";

export const bookingRoutes = Router();

bookingRoutes.get("/", verifyToken, requireRole("player", "owner", "admin"), listBookings);
bookingRoutes.post("/", verifyToken, requireRole("player"), createBooking);
bookingRoutes.post("/:id/pay", verifyToken, requireRole("player"), startPayment);
bookingRoutes.patch(
  "/:id/status",
  verifyToken,
  requireRole("player", "owner"),
  updateBookingStatus,
);
