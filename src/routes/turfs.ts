import { Router } from "express";
import {
  createTurf,
  deleteTurf,
  getTurf,
  listMyTurfs,
  listSlots,
  listTurfs,
  updateTurf,
} from "../controllers/turfs";
import { readImage } from "../images";
import { requireRole, verifyToken } from "../middleware/auth";

export const turfRoutes = Router();

// Access is checked before readImage, so strangers cannot make the server parse uploads
const ownerOnly = [verifyToken, requireRole("owner")];

turfRoutes.get("/", listTurfs);
turfRoutes.get("/mine", ownerOnly, listMyTurfs);
// After /mine, which "/:id" would otherwise capture
turfRoutes.get("/:id", getTurf);
turfRoutes.get("/:id/slots", listSlots);
turfRoutes.post("/", ownerOnly, readImage, createTurf);
turfRoutes.patch("/:id", ownerOnly, readImage, updateTurf);
turfRoutes.delete("/:id", ownerOnly, deleteTurf);
