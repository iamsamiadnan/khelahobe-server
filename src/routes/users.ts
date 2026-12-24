import { Router } from "express";
import { createUser, deleteUser, getUser, listUsers, updateUser } from "../controllers/users";
import { requireRole, verifyToken } from "../middleware/auth";

export const userRoutes = Router();

userRoutes.use(verifyToken, requireRole("admin"));
userRoutes.get("/", listUsers);
userRoutes.get("/:id", getUser);
userRoutes.post("/", createUser);
userRoutes.patch("/:id", updateUser);
userRoutes.delete("/:id", deleteUser);
