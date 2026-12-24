import { Router } from "express";
import { createTurf, deleteTurf, listMyTurfs, updateTurf } from "../controllers/turfs";
import { readImage } from "../images";
import { requireRole, verifyToken } from "../middleware/auth";

export const turfRoutes = Router();

// Access is checked before readImage, so strangers cannot make the server parse uploads
const ownerOnly = [verifyToken, requireRole("owner")];

turfRoutes.get("/mine", ownerOnly, listMyTurfs);
turfRoutes.post("/", ownerOnly, readImage, createTurf);
turfRoutes.patch("/:id", ownerOnly, readImage, updateTurf);
turfRoutes.delete("/:id", ownerOnly, deleteTurf);
