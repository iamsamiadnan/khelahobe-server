import { Router } from "express";
import { authRoutes } from "./auth";
import { bookingRoutes } from "./bookings";
import { notificationRoutes } from "./notifications";
import { paymentRoutes } from "./payments";
import { statsRoutes } from "./stats";
import { turfRoutes } from "./turfs";
import { userRoutes } from "./users";

export const routes = Router();

routes.use("/auth", authRoutes);
routes.use("/users", userRoutes);
routes.use("/stats", statsRoutes);
routes.use("/bookings", bookingRoutes);
routes.use("/turfs", turfRoutes);
routes.use("/payments", paymentRoutes);
routes.use("/notifications", notificationRoutes);
