import express, { Router } from "express";
import { paymentCancel, paymentFail, paymentIpn, paymentSuccess } from "../controllers/payments";

export const paymentRoutes = Router();

// Public: the gateway posts forms here and has no login cookie
paymentRoutes.use(express.urlencoded({ extended: false }));
paymentRoutes.post("/success", paymentSuccess);
paymentRoutes.post("/fail", paymentFail);
paymentRoutes.post("/cancel", paymentCancel);
paymentRoutes.post("/ipn", paymentIpn);
