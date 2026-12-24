import { Router } from "express";
import { createBooking, listBookings, updateBookingStatus } from "../controllers/bookings";
import { requireRole, verifyToken } from "../middleware/auth";

export const bookingRoutes = Router();

bookingRoutes.get("/", verifyToken, requireRole("player", "owner", "admin"), listBookings);
bookingRoutes.post("/", verifyToken, requireRole("player"), createBooking);
bookingRoutes.patch("/:id/status", verifyToken, requireRole("player"), updateBookingStatus);
