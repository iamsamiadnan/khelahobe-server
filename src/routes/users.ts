import { Router } from "express";
import { listUsers, updateUser } from "../controllers/users";
import { requireRole, verifyToken } from "../middleware/auth";

export const userRoutes = Router();

userRoutes.use(verifyToken, requireRole("admin"));
userRoutes.get("/", listUsers);
userRoutes.patch("/:id", updateUser);
