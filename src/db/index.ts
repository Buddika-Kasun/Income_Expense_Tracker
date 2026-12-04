import "dotenv/config"; // ← NEW: load .env before anything reads process.env
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.ts";

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const password = process.env.SQL_ADMIN_PASSWORD;
    if (!password) {
      throw new Error(
        "SQL_ADMIN_PASSWORD is missing. Add it to .env at the project root.",
      );
    }

    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      port: Number(process.env.SQL_PORT ?? 5432),
      user: process.env.SQL_ADMIN_USER,
      password,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
