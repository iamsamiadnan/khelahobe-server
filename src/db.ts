import { Pool } from "pg";
import { config } from "./config";

export const db = new Pool({ connectionString: config.databaseUrl });

// An idle connection dropped by the database would otherwise crash the process
db.on("error", (error) => console.error(error));
