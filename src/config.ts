function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 5000),
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
  // Optional: without it only Google login is unavailable
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID,
  isProduction: process.env.NODE_ENV === "production",
};
