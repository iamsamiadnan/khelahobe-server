import cookieParser from "cookie-parser";
import express from "express";
import { config } from "./config";
import { uploadDir } from "./images";
import { errorHandler, notFound } from "./middleware/errors";
import { attachRealtime } from "./realtime";
import { routes } from "./routes";

const app = express();

app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());
app.use("/api", routes);
app.use(
  "/uploads",
  express.static(uploadDir, {
    // Stops a browser from reading an upload as anything but its declared image type
    setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
  }),
);
app.use(notFound);
app.use(errorHandler);

const server = app.listen(config.port, () => console.log(`API listening on port ${config.port}`));

// Vercel functions cannot hold a socket open
if (!process.env.VERCEL) attachRealtime(server);
