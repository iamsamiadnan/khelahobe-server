import type { CookieOptions, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config";
import { db } from "../db";
import { HttpError } from "../errors";
import { selectUsers, type User } from "../users";

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

const cookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: config.isProduction,
};

const sevenDays = 7 * 24 * 60 * 60 * 1000;

export function setAuthCookie(res: Response, userId: number) {
  const token = jwt.sign({}, config.jwtSecret, { subject: String(userId), expiresIn: "7d" });
  res.cookie("token", token, { ...cookieOptions, maxAge: sevenDays });
}

export function clearAuthCookie(res: Response) {
  res.clearCookie("token", cookieOptions);
}

export function readUserId(token: string | undefined): number {
  try {
    const payload = jwt.verify(token ?? "", config.jwtSecret, { algorithms: ["HS256"] });
    return Number(payload.sub);
  } catch {
    throw new HttpError(401, "Please log in");
  }
}

// The token only says who you are. Role and blocked status come from the database,
// so an admin's change applies on the very next request
export const verifyToken: RequestHandler = async (req, _res, next) => {
  const userId = readUserId(req.cookies.token);
  const { rows } = await db.query<User>(`${selectUsers} WHERE users.id = $1`, [userId]);

  if (!rows[0]) throw new HttpError(401, "Please log in");
  if (rows[0].isBlocked) throw new HttpError(403, "Your account is blocked");

  req.user = rows[0];
  next();
};

export function requireRole(...roles: string[]): RequestHandler {
  return (req, _res, next) => {
    if (!roles.includes(req.user!.role)) {
      throw new HttpError(403, "You do not have access to this");
    }
    next();
  };
}
