import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { generateDuesForCategory, generateDuesForSlots, isJummaDefinition } from "@/lib/dues-generation";
import { createDefaultCollectionDefinitions } from "./helpers";

describe("Jumma is never generated as per-member dues", () => {
  it("is recognised by its base category or name", () => {
    expect(isJummaDefinition({ name: "x", baseCategory: { code: "JUMMA" } })).toBe(true);
    expect(isJummaDefinition({ name: "Jumma Collection" })).toBe(true);
    expect(isJummaDefinition({ name: "Monthly Chanda", baseCategory: { code: "CHANDA" } })).toBe(false);
  });

  it("the generate engine refuses a Jumma definition", async () => {
    const masjid = await prisma.masjid.findFirstOrThrow({ where: { slug: "test-masjid" } });
    await createDefaultCollectionDefinitions(masjid.id);
    const jumma = await prisma.collectionDefinition.findFirstOrThrow({
      where: { masjidId: masjid.id, name: "Jumma Collection" },
    });

    const bySlots = await generateDuesForSlots(masjid.id, jumma.id, { slots: [{ year: 2095, index: 0 }] });
    expect(bySlots.created).toBe(0);
    expect(bySlots.errors[0]).toMatch(/Jumma/);

    const byRange = await generateDuesForCategory(masjid.id, jumma.id, {
      startDate: new Date("2095-01-01"),
      endDate: new Date("2095-03-01"),
      forceRegenerate: true,
    });
    expect(byRange.created).toBe(0);
    expect(byRange.errors[0]).toMatch(/Jumma/);
    expect(await prisma.duesPeriod.count({ where: { masjidId: masjid.id, collectionDefinitionId: jumma.id } })).toBe(0);
  });
});
