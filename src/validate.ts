import { z } from "zod";
import { HttpError } from "./errors";

export function validate<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;

  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    errors[issue.path.join(".") || "body"] = issue.message;
  }
  throw new HttpError(400, "Invalid input", errors);
}

// Shared so that sign-up and the admin forms reject input with the same messages
export const userFields = {
  name: z.string().trim().min(1, "Enter your name").max(100, "Name is too long"),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  // bcrypt ignores everything after 72 bytes
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password is too long"),
  phone: z.string().trim().min(6, "Enter a valid phone number").max(20, "Phone number is too long"),
};

// Escaped so that % and _ are searched for literally
export const likePattern = (search: string) => `%${search.replace(/[\\%_]/g, "\\$&")}%`;

export const idSchema = z.object({ id: z.coerce.number().int().positive().max(2147483647) });

export const pageFields = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
};
