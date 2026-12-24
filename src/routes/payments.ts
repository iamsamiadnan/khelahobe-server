import express, { Router } from "express";
import {
  listPayments,
  paymentCancel,
  paymentFail,
  paymentIpn,
  paymentSuccess,
} from "../controllers/payments";
import { requireRole, verifyToken } from "../middleware/auth";

export const paymentRoutes = Router();

paymentRoutes.get("/", verifyToken, requireRole("owner", "admin"), listPayments);

// Public: the gateway posts forms here and has no login cookie
paymentRoutes.use(express.urlencoded({ extended: false }));
paymentRoutes.post("/success", paymentSuccess);
paymentRoutes.post("/fail", paymentFail);
paymentRoutes.post("/cancel", paymentCancel);
paymentRoutes.post("/ipn", paymentIpn);
