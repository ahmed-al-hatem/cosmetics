import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // "server-only" بيرمي خطأ برا react-server — بالاختبارات منستبدله بملف فاضي
      "server-only": fileURLToPath(new URL("./src/test/server-only.ts", import.meta.url)),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts"],
          exclude: ["src/**/*.int.test.ts"],
        },
      },
      {
        // على Neon branch الـ test — ملف ورا ملف حتى ما تتداخل الـ transactions والـ locks
        extends: true,
        test: {
          name: "int",
          include: ["src/**/*.int.test.ts"],
          setupFiles: ["./src/db/test-setup.int.ts"],
          fileParallelism: false,
          // انقطاع شبكة عابر لـ Neon ما يفشّل الـ suite. ما بيشمل beforeAll/afterAll
          retry: 1,
          testTimeout: 30_000,
          // الـ hooks فيها أثقل تجهيز وما إلها retry، فمهلتها أطول
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
