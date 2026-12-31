import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { bookingArgs, setup } from "./helpers.testutil";
import { formatTime24, fromEATParts } from "@drink/shared";

afterEach(() => vi.useRealTimers());

async function expectCode(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toSatisfy((e: any) => e?.data?.code === code);
}

// NOW is Wed 14 Oct 2026; default hours are Mon–Sat 10:00–19:00.
const req = (over: Record<string, unknown> = {}) => ({
  fullName: "Amina Odhiambo", phone: "0722 000 111", placement: "Forearm", sizeKey: "small",
  place: "studio" as const, date: "2026-10-20", time: "10:00", adult: true, ...over,
});
type Ctx = Awaited<ReturnType<typeof setup>>;
const slots = (c: Ctx, sizeKey = "small") => c.t.query(api.webBookings.openSlots, { sizeKey });
const DAY = { from: fromEATParts(2026, 10, 20), to: fromEATParts(2026, 10, 21) };

describe("website bookings", () => {
  it("offers real openings only", async () => {
    const c = await setup();
    const open = await slots(c);
    expect(open.studio["2026-10-14"]).toBeUndefined(); // today
    expect(open.studio["2026-10-18"]).toBeUndefined(); // Sunday, closed
    expect(open.studio["2026-10-20"]).toEqual(["10:00", "14:00"]);
    expect(open.kericho).toEqual({}); // only once a tour is set
    expect(open.watamu).toEqual({});
    expect((await slots(c, "statement")).studio["2026-10-20"]).toEqual(["10:00"]);

    await c.artist.mutation(api.availability.addRange, { kind: "block", from: DAY.from, to: DAY.from });
    await c.artist.mutation(api.availability.addRange, {
      kind: "tour", from: fromEATParts(2026, 10, 22), to: fromEATParts(2026, 10, 23), location: "kericho",
    });
    const after = await slots(c);
    expect(after.studio["2026-10-20"]).toBeUndefined();
    expect(after.studio["2026-10-22"]).toBeUndefined();
    expect(after.kericho).toEqual({ "2026-10-22": ["10:00", "14:00"], "2026-10-23": ["10:00", "14:00"] });
    expect(after.watamu).toEqual({});
    await c.artist.mutation(api.availability.addRange, {
      kind: "tour", from: fromEATParts(2026, 11, 3), to: fromEATParts(2026, 11, 4), location: "watamu",
    });
    expect(Object.keys((await slots(c)).watamu)).toEqual(["2026-11-03", "2026-11-04"]);
  });

  it("puts a request on the calendar, holds the slot and texts both sides", async () => {
    const c = await setup();
    await c.t.mutation(api.webBookings.request, req({ idea: "A small fern", pieceTitle: "Garden rose" }));
    const [r] = await c.artist.query(api.leads.webRange, DAY);
    expect(r).toMatchObject({ name: "Amina Odhiambo", durationMin: 120, summary: "Garden rose · Small, 5–10 cm · Forearm" });
    expect(formatTime24(r!.startAt)).toBe("10:00");
    expect((await slots(c)).studio["2026-10-20"]).toEqual(["14:00"]);
    expect((await slots(c)).house["2026-10-20"]).toEqual(["14:00"]);
    await expectCode(c.t.mutation(api.webBookings.request, req({ phone: "0722000222" })), "SLOT_OVERLAP");
    await expectCode(c.t.query(api.leads.webRange, DAY), "UNAUTHENTICATED");

    const sms = await c.t.run((ctx) => ctx.db.query("messages").collect());
    expect(sms.map((m) => [m.templateKey, m.to])).toEqual([
      ["web_request_client", "+254722000111"], ["web_request_artist", "+254711000001"],
    ]);
    expect(sms[0]!.body).toContain("Tue 20 Oct 10:00 AM");
    expect(sms.every((m) => !/\{\w+\}/.test(m.body))).toBe(true);
    // Not a booking yet: no deposit, nothing in the books.
    expect(await c.t.run((ctx) => ctx.db.query("bookings").collect())).toEqual([]);

    // Declining frees the slot.
    await c.artist.mutation(api.leads.setStatus, { leadId: r!._id, status: "lost" });
    expect((await slots(c)).studio["2026-10-20"]).toEqual(["10:00", "14:00"]);
  });

  it("replies to the client at night but lets the studio sleep", async () => {
    const c = await setup();
    const late = fromEATParts(2026, 10, 14, 23, 30);
    vi.setSystemTime(late);
    await c.t.mutation(api.webBookings.request, req());
    const [client, artist] = await c.t.run((ctx) => ctx.db.query("messages").collect());
    expect(client!.sendAt).toBe(late);
    expect(artist!.sendAt).toBe(fromEATParts(2026, 10, 15, 7));
  });

  it("confirming with a booking closes the request and carries its photos over", async () => {
    const c = await setup();
    const img = await c.t.run(async (ctx) => {
      const id = await ctx.storage.store(new Blob(["x"], { type: "image/jpeg" }));
      await ctx.db.patch(id as any, { contentType: "image/jpeg" } as any);
      return id as Id<"_storage">;
    });
    await c.t.mutation(api.webBookings.request, req({ images: [img] }));
    const [r] = await c.artist.query(api.leads.webRange, DAY);
    const slot = { startAt: r!.startAt, durationMin: r!.durationMin };
    expect((await c.artist.query(api.availability.checkSlot, slot)).warnings).toEqual(["Amina Odhiambo asked for 10:00 on the website."]);
    expect((await c.artist.query(api.availability.checkSlot, { ...slot, leadId: r!._id })).warnings).toEqual([]);

    await c.artist.mutation(api.bookings.create, {
      ...bookingArgs(), ...slot, client: { fullName: "Amina Odhiambo", phone: "0722000111" }, leadId: r!._id,
    } as any);
    expect(await c.artist.query(api.leads.webRange, DAY)).toEqual([]);
    const lead = await c.artist.query(api.leads.get, { leadId: r!._id });
    expect(lead).toMatchObject({ status: "converted" });
    const client = await c.t.run((ctx) => ctx.db.get(lead!.convertedClientId!));
    expect(client!.images).toEqual([img]);
  });

  it("rejects bad input and floods", async () => {
    const c = await setup();
    const send = (over: Record<string, unknown>) => c.t.mutation(api.webBookings.request, req(over));
    await expectCode(send({ adult: false }), "CLIENT_UNDERAGE");
    await expectCode(send({ phone: "12" }), "INVALID");
    await expectCode(send({ sizeKey: "huge" }), "INVALID");
    await expectCode(send({ date: "2026-10-18" }), "SLOT_OVERLAP"); // closed
    await expectCode(send({ date: "2026-10-14" }), "SLOT_OVERLAP"); // today
    await expectCode(send({ date: "nope" }), "SLOT_OVERLAP");
    await expectCode(send({ time: "11:15" }), "SLOT_OVERLAP");
    for (const date of ["2026-10-20", "2026-10-21", "2026-10-22"]) await send({ date });
    await expectCode(send({ date: "2026-10-23" }), "RATE_LIMITED");
    vi.setSystemTime(Date.now() + 2 * 3600_000);
    await expectCode(send({ date: "2026-10-23" }), "LIMIT_REACHED");
  });
});

describe("landing page pricing", () => {
  const tier = {
    name: "Flash", badge: "", minKes: 2000, maxKes: 2500, priceNote: "", size: "3 cm", session: "20 min",
    durationMin: 30, goodFor: "", hint: "", art: "moon", featured: true, visible: true,
  };

  it("edits, hides every price, and restores", async () => {
    const c = await setup();
    await expectCode(c.manager.mutation(api.website.saveTier, tier), "FORBIDDEN");
    await expectCode(c.t.query(api.website.pricingEditor, {}), "UNAUTHENTICATED");
    expect(await c.t.query(api.website.pricing, {})).toBeNull();
    const original = await c.artist.query(api.website.pricingEditor, {});

    await c.artist.mutation(api.website.saveTier, tier);
    const page = (await c.t.query(api.website.pricing, {})) as any;
    expect(page.tiers.map((t: any) => [t.key, t.featured])).toEqual([
      ["mini", false], ["small", false], ["Realism", false], ["statement", false], ["flash", true],
    ]);
    await expectCode(c.artist.mutation(api.website.saveTier, { ...tier, maxKes: 100 }), "INVALID");

    const { eyebrow, title, lead, note } = original;
    await c.artist.mutation(api.website.updatePricingPage, { eyebrow, title, lead, note, visible: false });
    const hidden = await c.t.query(api.website.pricing, {});
    expect(hidden).toMatchObject({ visible: false });
    expect(JSON.stringify(hidden)).not.toMatch(/Kes|2000|3000/);
    await c.t.mutation(api.webBookings.request, req({ sizeKey: "flash" }));
    const [r] = await c.artist.query(api.leads.webRange, DAY);
    expect(r!.durationMin).toBe(30);
    expect((await c.artist.query(api.leads.get, { leadId: r!._id }))!.web!.estimate).toBeUndefined();

    for (const key of ["mini", "small", "Realism", "statement"]) await c.artist.mutation(api.website.removeTier, { key });
    await expectCode(c.artist.mutation(api.website.removeTier, { key: "flash" }), "INVALID");
    await c.artist.mutation(api.website.restorePricing, {});
    expect(await c.artist.query(api.website.pricingEditor, {})).toEqual(original);
  });
});
