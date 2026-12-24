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
  // Optional: without it only online payment is unavailable
  sslcommerz: {
    storeId: process.env.SSLCOMMERZ_STORE_ID,
    storePassword: process.env.SSLCOMMERZ_STORE_PASSWORD,
  },
  // Where the gateway posts results, and where the payer is sent back
  serverUrl: process.env.SERVER_URL || "http://localhost:5000",
  clientUrl: process.env.CLIENT_URL || "http://localhost:3000",
  isProduction: process.env.NODE_ENV === "production",
};
