import { Router } from "express";
import { listMyTurfs } from "../controllers/turfs";
import { requireRole, verifyToken } from "../middleware/auth";

export const turfRoutes = Router();

turfRoutes.get("/mine", verifyToken, requireRole("owner"), listMyTurfs);
