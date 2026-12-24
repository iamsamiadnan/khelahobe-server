import cookieParser from "cookie-parser";
import express from "express";
import { config } from "./config";
import { errorHandler, notFound } from "./middleware/errors";
import { routes } from "./routes";

const app = express();

app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());
app.use("/api", routes);
app.use(notFound);
app.use(errorHandler);

app.listen(config.port, () => console.log(`API listening on port ${config.port}`));
