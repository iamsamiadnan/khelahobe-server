import { Router } from "express";
import {
  createUser,
  deleteMe,
  deleteUser,
  getUser,
  listUsers,
  updateMe,
  updateUser,
} from "../controllers/users";
import { requireRole, verifyToken } from "../middleware/auth";

export const userRoutes = Router();

// Above the admin guard, which would otherwise block everyone else
userRoutes.patch("/me", verifyToken, updateMe);
userRoutes.delete("/me", verifyToken, deleteMe);

userRoutes.use(verifyToken, requireRole("admin"));
userRoutes.get("/", listUsers);
userRoutes.get("/:id", getUser);
userRoutes.post("/", createUser);
userRoutes.patch("/:id", updateUser);
userRoutes.delete("/:id", deleteUser);
