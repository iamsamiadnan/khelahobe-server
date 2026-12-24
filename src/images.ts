import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { RequestHandler } from "express";
import multer from "multer";
import { HttpError } from "./errors";

// Vercel's filesystem is read-only apart from the temp folder.
// Elsewhere it is server/uploads, found from both src/ and dist/
export const uploadDir = process.env.VERCEL
  ? path.join(tmpdir(), "uploads")
  : path.join(__dirname, "..", "uploads");
mkdirSync(uploadDir, { recursive: true });

function imageError(message: string) {
  return new HttpError(400, "Invalid input", { image: message });
}

// The file stays in memory until every check has passed, so a rejected request leaves nothing on disk
const parse = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 20, fieldSize: 10 * 1024 },
}).single("image");

export const readImage: RequestHandler = (req, res, next) => {
  parse(req, res, (error: unknown) => {
    if (!error) return next();
    if (!(error instanceof multer.MulterError)) {
      return next(new HttpError(400, "Invalid request"));
    }
    if (error.code === "LIMIT_FILE_SIZE") return next(imageError("Image must be 2 MB or smaller"));
    if (error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE") {
      return next(imageError('Send one file, in the "image" field'));
    }
    next(new HttpError(400, "Invalid request"));
  });
};

// The file name and Content-Type come from the client, so only the first bytes are trusted
function detectExtension(data: Buffer) {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpg";
  if (data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return "png";
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") {
    return "webp";
  }
  throw imageError("Image must be JPG, PNG or WebP");
}

export async function saveImage(file: Express.Multer.File): Promise<string> {
  const name = `${randomUUID()}.${detectExtension(file.buffer)}`;
  await writeFile(path.join(uploadDir, name), file.buffer);
  return `/uploads/${name}`;
}

export async function deleteImage(url: string | null) {
  if (!url?.startsWith("/uploads/")) return;
  // The request has already succeeded, so a failed clean-up is only logged
  await rm(path.join(uploadDir, path.basename(url)), { force: true }).catch(console.error);
}
