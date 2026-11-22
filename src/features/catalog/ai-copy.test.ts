import { describe, expect, it } from "vitest";
import {
  AI_COPY_FIELDS,
  buildProductCopyMessages,
  findClaimTerms,
  needsNotes,
  toPlainText,
} from "./ai-copy";

describe("toPlainText", () => {
  it("strips Markdown the model lets through, keeping line breaks", () => {
    const raw = "## الوصف\n\n**كريم** مرطب *خفيف*.\n\n- خطوة أولى\n2. خطوة تانية\n`code`";
    expect(toPlainText(raw, 1000)).toBe("الوصف\n\nكريم مرطب خفيف.\n\nخطوة أولى\nخطوة تانية\ncode");
  });

  it("removes code fences, links and quotes around the whole reply", () => {
    expect(toPlainText('```\n"نص [هنا](https://x.y)"\n```', 100)).toBe("نص هنا");
    expect(toPlainText("«نص كامل»", 100)).toBe("نص كامل");
  });

  it("collapses blank lines and caps the length", () => {
    expect(toPlainText("أ\n\n\n\nب", 100)).toBe("أ\n\nب");
    expect(toPlainText("abcdef", 3)).toBe("abc");
  });

  it("keeps INCI names, hyphens and asterisks inside words", () => {
    const list = "Aqua\nGlycerin\nPEG-40 Hydrogenated Castor Oil\nCI 77891";
    expect(toPlainText(list, 1000)).toBe(list);
  });
});

describe("findClaimTerms", () => {
  it("finds therapeutic words regardless of hamza or diacritics", () => {
    expect(findClaimTerms("كريم يُعالج حَبّ الشباب ويقضي على الأمراض")).toEqual([
      "يعالج",
      "امراض",
      "يقضي علي",
    ]);
    expect(findClaimTerms("مناسب لمرضى السكري")).toEqual(["مرض"]);
  });

  it("returns nothing for cosmetic copy", () => {
    expect(findClaimTerms("مرطب خفيف للبشرة الجافة، يمنح نعومة")).toEqual([]);
  });
});

describe("buildProductCopyMessages", () => {
  it("puts the rules in the system message and the data in tags", () => {
    const [system, user] = buildProductCopyMessages("description", {
      name: "Hydra Cream",
      brand: "La Roche",
      category: null,
      notes: "  ",
    });
    expect(system!.role).toBe("system");
    expect(system!.content).toMatch(/No Markdown/);
    expect(system!.content).toMatch(/medical or therapeutic claims/);
    expect(user!.content).toContain(
      "<product>\nProduct name: Hydra Cream\nBrand: La Roche\nCategory: unknown",
    );
    expect(user!.content).toContain("<notes>\n(none)\n</notes>");
  });

  it("has a task for every field; only ingredients needs notes", () => {
    for (const field of AI_COPY_FIELDS) {
      const [, user] = buildProductCopyMessages(field, {
        name: "x",
        brand: null,
        category: null,
        notes: "n",
      });
      expect(user!.content.length).toBeGreaterThan(50);
    }
    expect(AI_COPY_FIELDS.filter(needsNotes)).toEqual(["ingredients"]);
  });
});
