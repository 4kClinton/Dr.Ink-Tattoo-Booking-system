import { DAY_MS, LEAD_ARCHIVE_DAYS } from "@drink/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { NOW, setup } from "./helpers.testutil";

afterEach(() => vi.useRealTimers());

type Ctx = Awaited<ReturnType<typeof setup>>;
const paginationOpts = { numItems: 50, cursor: null };
const names = async (c: Ctx, args: { archived?: boolean; status?: "new" | "lost" } = {}) =>
  (await c.artist.query(api.leads.list, { paginationOpts, ...args })).page.map((l) => l.name).sort();
const add = (c: Ctx, name: string, over: Record<string, unknown> = {}) =>
  c.artist.mutation(api.leads.create, { name, phone: "0722000111", ...over });
async function runAt(c: Ctx, days: number) {
  vi.setSystemTime(NOW + days * DAY_MS);
  await c.t.mutation(internal.leads.archiveStale, {});
}

describe("lead archive", () => {
  it("archives unconverted leads after a month, and nothing else", async () => {
    const c = await setup();
    await add(c, "Stale", { price: 5000 });
    const lost = await add(c, "Lost");
    await c.artist.mutation(api.leads.setStatus, { leadId: lost, status: "lost" });
    const won = await add(c, "Won");
    await c.artist.mutation(api.leads.convert, { leadId: won });
    await add(c, "Promised", { remindAt: NOW + 45 * DAY_MS });

    await runAt(c, LEAD_ARCHIVE_DAYS - 1);
    expect(await names(c, { archived: true })).toEqual([]);

    vi.setSystemTime(NOW + 20 * DAY_MS);
    await add(c, "Fresh");
    await runAt(c, LEAD_ARCHIVE_DAYS + 1);
    expect(await names(c, { archived: true })).toEqual(["Lost", "Stale"]);
    expect(await names(c)).toEqual(["Fresh", "Promised", "Won"]);
    expect(await names(c, { status: "new" })).toEqual(["Fresh", "Promised"]);
    expect(await names(c, { status: "lost" })).toEqual([]);
    expect(await c.artist.query(api.leads.counts, {})).toEqual({
      all: 3, new: 2, contacted: 0, converted: 1, lost: 0, archived: 2,
    });

    await runAt(c, 47); // the promised date has passed
    expect(await names(c, { archived: true })).toEqual(["Lost", "Promised", "Stale"]);
  });

  it("restoring gives a lead a fresh month", async () => {
    const c = await setup();
    const leadId = await add(c, "Stale");
    await runAt(c, 31);
    await c.artist.mutation(api.leads.restore, { leadId });
    await runAt(c, 60);
    expect(await names(c)).toEqual(["Stale"]);
    await runAt(c, 62);
    expect(await names(c, { archived: true })).toEqual(["Stale"]);
  });

  it("comes back when contacted, re-dated or converted", async () => {
    const c = await setup();
    const contacted = await add(c, "Contacted");
    const dated = await add(c, "Dated");
    const converted = await add(c, "Converted");
    const edited = await add(c, "Edited");
    await runAt(c, 31);
    expect(await names(c)).toEqual([]);
    await c.artist.mutation(api.leads.setStatus, { leadId: contacted, status: "contacted" });
    await c.artist.mutation(api.leads.update, { leadId: dated, remindAt: NOW + 40 * DAY_MS });
    await c.artist.mutation(api.leads.convert, { leadId: converted });
    await c.artist.mutation(api.leads.update, { leadId: edited, note: "Just a note" });
    expect(await names(c)).toEqual(["Contacted", "Converted", "Dated"]);
    expect(await names(c, { archived: true })).toEqual(["Edited"]);
  });
});
