import { Router } from "express";
import { authRoutes } from "./auth";
import { userRoutes } from "./users";

export const routes = Router();

routes.use("/auth", authRoutes);
routes.use("/users", userRoutes);
