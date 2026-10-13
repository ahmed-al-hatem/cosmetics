import { Pool, neonConfig, type PoolClient } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import ws from "ws";
import { serverEnv } from "@/config/env";
import * as schema from "./schema";

/**
 * ⚠️ neon-serverless (WebSocket Pool) وليس neon-http:
 * إنشاء الطلب يحتاج transaction تفاعلية (SELECT ... FOR UPDATE ثم INSERT/UPDATE)
 * و neon-http لا يدعمها.
 */
neonConfig.webSocketConstructor = ws;

const pool = new Pool({ connectionString: serverEnv.DATABASE_URL });

// اتصال انقطع (Neon سكّره، أو الشبكة): بدون listener، الـ "error" بيصير
// uncaught exception وبيوقع الـ process.
// - الـ Pool بيسمع بس للاتصالات الخاملة، وبيشيلها لحاله → pool "error"
// - الاتصال المحجوز (جوّا transaction) ما إله listener → منضيف واحد لكل اتصال.
//   الـ query الشغّالة عليه بترجع الخطأ لصاحبها بشكل طبيعي.
pool.on("error", (err: Error) => {
  console.error("db pool: idle client error", err.message);
});
pool.on("connect", (client: PoolClient) => {
  client.on("error", (err: Error) => {
    console.error("db pool: client error", err.message);
  });
});

export const db = drizzle({ client: pool, schema });

export type DB = typeof db;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
/** أي دالة تقبل db أو transaction */
export type Executor = DB | Tx;
