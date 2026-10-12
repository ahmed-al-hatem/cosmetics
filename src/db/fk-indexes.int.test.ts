import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * كل foreign key لازم يكون إله index بيبلّش بنفس أعمدة الـ FK —
 * وإلا ON DELETE والـ joins بيعملوا seq scan.
 */
describe("schema: foreign key indexes", () => {
  it("every foreign key has a covering index", async () => {
    const { rows } = await db.execute<{ table: string; fk: string }>(sql`
      SELECT c.conrelid::regclass::text AS "table", c.conname AS fk
      FROM pg_constraint c
      WHERE c.contype = 'f'
        AND c.connamespace = 'public'::regnamespace
        AND NOT EXISTS (
          SELECT 1 FROM pg_index i
          WHERE i.indrelid = c.conrelid
            AND (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey
            AND (i.indkey::int2[])[0:cardinality(c.conkey) - 1] <@ c.conkey
        )
      ORDER BY 1, 2
    `);
    expect(rows).toEqual([]);
  });
});
