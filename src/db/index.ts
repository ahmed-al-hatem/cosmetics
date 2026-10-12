import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import ws from "ws";
import * as schema from "./schema";

/**
 * ⚠️ neon-serverless (WebSocket Pool) وليس neon-http:
 * إنشاء الطلب يحتاج transaction تفاعلية (SELECT ... FOR UPDATE ثم INSERT/UPDATE)
 * و neon-http لا يدعمها.
 */
neonConfig.webSocketConstructor = ws;

const pool = new Pool({ connectionString: process.env.DATABASE_URL! });

export const db = drizzle({ client: pool, schema });

export type DB = typeof db;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
/** أي دالة تقبل db أو transaction */
export type Executor = DB | Tx;
