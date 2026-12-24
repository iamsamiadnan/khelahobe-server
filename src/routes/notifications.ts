import { Router } from "express";
import { listNotifications } from "../controllers/notifications";
import { verifyToken } from "../middleware/auth";

export const notificationRoutes = Router();

notificationRoutes.get("/", verifyToken, listNotifications);
