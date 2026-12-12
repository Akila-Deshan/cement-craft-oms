import { Pool } from "pg";

declare global {
    // Prevents creating multiple connection pools during Next.js hot reloads in dev
    // eslint-disable-next-line no-var
    var pgPool: Pool | undefined;
}

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set in .env.local");
}

export const pool =
    global.pgPool ??
    new Pool({
        connectionString,
        // Supabase requires SSL connections
        ssl: {
            rejectUnauthorized: false,
        },
    });

if (process.env.NODE_ENV !== "production") {
    global.pgPool = pool;
}