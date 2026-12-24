import cookieParser from "cookie-parser";
import type { IncomingMessage, Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { config } from "./config";
import { db } from "./db";
import { readUserId } from "./middleware/auth";

let io: Server | undefined;

export function attachRealtime(server: HttpServer) {
  io = new Server(server, { cors: { origin: config.clientUrl, credentials: true } });
  io.engine.use(cookieParser());

  io.use(async (socket, next) => {
    try {
      const { cookies } = socket.request as IncomingMessage & { cookies?: { token?: string } };
      const userId = readUserId(cookies?.token);
      const { rowCount } = await db.query("SELECT 1 FROM users WHERE id = $1 AND NOT is_blocked", [
        userId,
      ]);
      if (!rowCount) return next(new Error("Please log in"));
      await socket.join(`user:${userId}`);
      next();
    } catch {
      next(new Error("Please log in"));
    }
  });
}

export function emitToUser(userId: number, event: string, payload: unknown) {
  io?.to(`user:${userId}`).emit(event, payload);
}
