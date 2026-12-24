import { Router } from "express";
import { getStats } from "../controllers/stats";
import { requireRole, verifyToken } from "../middleware/auth";

export const statsRoutes = Router();

statsRoutes.get("/", verifyToken, requireRole("player", "owner", "admin"), getStats);
