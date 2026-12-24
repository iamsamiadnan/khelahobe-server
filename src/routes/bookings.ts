import { Router } from "express";
import { listBookings } from "../controllers/bookings";
import { requireRole, verifyToken } from "../middleware/auth";

export const bookingRoutes = Router();

bookingRoutes.get("/", verifyToken, requireRole("player", "owner", "admin"), listBookings);
