import { db } from "./db";
import { emitToUser } from "./realtime";

export const selectNotification = `id, message, created_at AS "createdAt"`;

// Never throws: the action being announced has already succeeded
export async function notify(userId: number, message: string) {
  try {
    const { rows } = await db.query(
      `INSERT INTO notifications (user_id, message) VALUES ($1, $2)
       RETURNING ${selectNotification}`,
      [userId, message],
    );
    emitToUser(userId, "notification", rows[0]);
  } catch (error) {
    console.error(error);
  }
}
