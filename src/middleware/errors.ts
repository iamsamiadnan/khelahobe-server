import type { ErrorRequestHandler, RequestHandler } from "express";
import { HttpError } from "../errors";

export const notFound: RequestHandler = () => {
  throw new HttpError(404, "Not found");
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ message: error.message, errors: error.errors });
    return;
  }
  // Body parser errors, such as malformed JSON, carry their own 4xx status
  if (error.status >= 400 && error.status < 500) {
    res.status(error.status).json({ message: "Invalid request" });
    return;
  }
  console.error(error);
  res.status(500).json({ message: "Something went wrong" });
};
