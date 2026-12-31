import {
  addDaysEAT, dateKeyEAT, endOf, firstIssue, firstName, formatDateShort, formatKes, formatPhone, formatTime12, formatTime24,
  fromDateKey, intervalsOverlap, LOCATION_LABEL, MAX_GALLERY_IMAGE_BYTES, MAX_WEB_BOOKING_IMAGES, OVERLAP_LOOKBACK_MS, shortName,
  startOfDayEAT, toEAT, WEB_BOOKING_DAYS, WEB_PLACES, webBookingSchema, type Interval, type WebPlace,
} from "@drink/shared";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { fail } from "./lib/errors";
import { artistFor, queueMessage } from "./lib/messaging";
import { getPricing } from "./lib/pricing";
import { rateLimit } from "./lib/rateLimit";
import { getSettings } from "./lib/settings";

/**
 * PUBLIC. The landing page's booking form. A request never becomes a booking by itself (those need a
 * price and a deposit): it lands as a lead with a requested slot, shown in blue on the calendar.
 */

const HOUR_MS = 60 * 60_000;
const DEFAULT_HOURS = { startMin: 10 * 60, endMin: 19 * 60 };
const AFTERNOON_MIN = 14 * 60;
const placeV = v.union(...WEB_PLACES.map((p) => v.literal(p)));

/** What decides whether a slot is open between two instants. */
async function loadDiary(ctx: QueryCtx, from: number, to: number) {
  const [rows, bookings, requests] = await Promise.all([
    ctx.db.query("availability").collect(),
    ctx.db
      .query("bookings")
      .withIndex("by_status_start", (q) => q.eq("status", "confirmed").gte("startAt", from - OVERLAP_LOOKBACK_MS).lt("startAt", to))
      .collect(),
    ctx.db
      .query("leads")
      .withIndex("by_web_start", (q) => q.gte("web.startAt", from - OVERLAP_LOOKBACK_MS).lt("web.startAt", to))
      .collect(),
  ]);
  const busy: Interval[] = [
    ...bookings,
    ...requests.filter((l) => l.status === "new" || l.status === "contacted").map((l) => l.web!),
  ];
  return { rows, busy };
}

function openStarts(day: number, place: WebPlace, durationMin: number, { rows, busy }: { rows: Doc<"availability">[]; busy: Interval[] }) {
  const covers = (r: Doc<"availability">) => (r.from ?? 0) <= day && day < (r.to ?? 0);
  if (rows.some((r) => r.kind === "block" && covers(r))) return [];

  const tour = rows.find((r) => r.kind === "tour" && covers(r));
  if (place === "kericho" || place === "watamu") {
    // Tour towns are only open on the tour dates set in Settings > Availability.
    if (tour?.location !== place) return [];
  } else if (tour && tour.location !== "nairobi") {
    return [];
  }

  const weekly = rows.filter((r) => r.kind === "weekly");
  const windows = weekly.length ? weekly.filter((w) => w.weekday === toEAT(day).weekday) : [DEFAULT_HOURS];
  const starts = new Set<number>();
  for (const w of windows) {
    const from = w.startMin ?? DEFAULT_HOURS.startMin;
    const to = w.endMin ?? DEFAULT_HOURS.endMin;
    for (const s of [from, AFTERNOON_MIN]) if (s >= from && s + durationMin <= to) starts.add(s);
    // A full-day piece is longer than the working day: offer the morning start.
    if (durationMin > to - from) starts.add(from);
  }
  return [...starts]
    .sort((a, b) => a - b)
    .map((min) => day + min * 60_000)
    .filter((startAt) => !busy.some((b) => intervalsOverlap({ startAt, durationMin }, b)));
}

async function tierFor(ctx: QueryCtx, key: string) {
  const { page } = await getPricing(ctx);
  const tier = page.tiers.find((t) => t.key === key && t.visible);
  return tier ? { tier, showPrice: page.visible } : null;
}

/** Open start times per place and day ("YYYY-MM-DD" → ["10:00", …]), from tomorrow. Nothing about why a time is taken. */
export const openSlots = query({
  args: { sizeKey: v.string() },
  handler: async (ctx, { sizeKey }) => {
    const found = await tierFor(ctx, sizeKey);
    const out: Record<WebPlace, Record<string, string[]>> = { studio: {}, kericho: {}, watamu: {}, house: {} };
    if (!found) return out;
    const first = addDaysEAT(startOfDayEAT(Date.now()), 1);
    const diary = await loadDiary(ctx, first, addDaysEAT(first, WEB_BOOKING_DAYS));
    for (let i = 0; i < WEB_BOOKING_DAYS; i++) {
      const day = addDaysEAT(first, i);
      for (const place of WEB_PLACES) {
        const starts = openStarts(day, place, found.tier.durationMin, diary);
        if (starts.length) out[place][dateKeyEAT(day)] = starts.map(formatTime24);
      }
    }
    return out;
  },
});

const BUSY = "We're getting a lot of requests right now. Try again in an hour, or message us on Instagram.";

export const uploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await rateLimit(ctx, "web-upload", 80, HOUR_MS, BUSY);
    return await ctx.storage.generateUploadUrl();
  },
});

export const request = mutation({
  args: {
    fullName: v.string(),
    phone: v.string(),
    instagram: v.optional(v.string()),
    idea: v.optional(v.string()),
    notes: v.optional(v.string()),
    style: v.optional(v.string()),
    placement: v.string(),
    sizeKey: v.string(),
    place: placeV,
    date: v.string(), // YYYY-MM-DD, EAT
    time: v.string(), // HH:MM
    pieceId: v.optional(v.string()), // a gallery piece; the original line drawings only have a title
    pieceTitle: v.optional(v.string()),
    images: v.optional(v.array(v.id("_storage"))),
    adult: v.boolean(),
  },
  handler: async (ctx, args) => {
    if (!args.adult) fail("CLIENT_UNDERAGE", "You must be 18 or older to book.");
    const parsed = webBookingSchema.safeParse(args);
    if (!parsed.success) fail("INVALID", firstIssue(parsed.error));
    const d = parsed.data;

    await rateLimit(ctx, `web-booking:${d.phone}`, 3, HOUR_MS, "You've already sent us a few requests. We'll be in touch soon.");
    await rateLimit(ctx, "web-booking", 30, HOUR_MS, BUSY);
    const open = (await ctx.db.query("leads").withIndex("by_phone", (q) => q.eq("phone", d.phone)).collect()).filter(
      (l) => l.web && l.web.startAt > Date.now() && (l.status === "new" || l.status === "contacted"),
    );
    if (open.length >= 3) fail("LIMIT_REACHED", "You already have requests waiting with us. We'll be in touch soon.");

    const found = await tierFor(ctx, args.sizeKey);
    if (!found) fail("INVALID", "Pick a size again. Our sizes just changed.");
    const { tier, showPrice } = found;

    // The slot must be one we'd offer right now.
    const day = /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? fromDateKey(args.date) : NaN;
    const first = addDaysEAT(startOfDayEAT(Date.now()), 1);
    const inRange = day >= first && day < addDaysEAT(first, WEB_BOOKING_DAYS);
    const starts = inRange ? openStarts(day, args.place, tier.durationMin, await loadDiary(ctx, day, addDaysEAT(day, 1))) : [];
    const startAt = starts.find((s) => formatTime24(s) === args.time);
    if (startAt === undefined) fail("SLOT_OVERLAP", "That time has just been taken. Pick another one.");

    const images = [...new Set(args.images ?? [])];
    if (images.length > MAX_WEB_BOOKING_IMAGES) fail("LIMIT_REACHED", `Up to ${MAX_WEB_BOOKING_IMAGES} photos.`);
    for (const id of images) {
      const meta = await ctx.db.system.get(id);
      // Only fresh uploads, so nobody can attach (and later get deleted) a file that belongs elsewhere.
      const ok = meta && meta.contentType === "image/jpeg" && meta.size <= MAX_GALLERY_IMAGE_BYTES && meta._creationTime > Date.now() - HOUR_MS;
      if (!ok) fail("INVALID", "One of your photos didn't upload. Remove it and try again.");
    }

    const pieceId = args.pieceId ? ctx.db.normalizeId("galleryItems", args.pieceId) : null;
    const piece = pieceId ? await ctx.db.get(pieceId) : null;
    const pieceTitle = piece?.title ?? d.pieceTitle;
    const artist = await artistFor(ctx);
    if (!artist) fail("INVALID", "Online booking isn't open yet.");
    const client = await ctx.db.query("clients").withIndex("by_phone", (q) => q.eq("phone", d.phone)).first();

    const house = args.place === "house";
    const location = args.place === "kericho" || args.place === "watamu" ? args.place : ("nairobi" as const);
    const web = {
      startAt,
      durationMin: tier.durationMin,
      location,
      venue: house ? ("house_call" as const) : ("studio" as const),
      placement: d.placement,
      sizeKey: tier.key,
      size: `${tier.name}, ${tier.size}`,
      style: d.style,
      idea: d.idea,
      pieceId: piece && pieceId ? pieceId : undefined,
      pieceTitle,
      estimate: !showPrice ? undefined : tier.maxKes ? `${formatKes(tier.minKes)} to ${formatKes(tier.maxKes)}` : `From ${formatKes(tier.minKes)}`,
    };
    const leadId = await ctx.db.insert("leads", {
      name: d.fullName,
      phone: d.phone,
      instagram: d.instagram,
      source: "website",
      note: d.notes,
      status: "new",
      clientId: client && !client.archived ? client._id : undefined,
      images: images.length ? images : undefined,
      web,
      createdBy: artist._id,
    });
    await audit(ctx, artist._id, "leads", leadId, "created", { via: "website" });

    const settings = await getSettings(ctx);
    const vars = {
      firstName: firstName(d.fullName),
      clientName: shortName(d.fullName),
      phone: formatPhone(d.phone),
      date: formatDateShort(startAt),
      time: formatTime12(startAt),
      location: house ? "house call in Nairobi" : LOCATION_LABEL[location],
      whatsapp: settings.businessWhatsapp,
      tattooShort: [pieceTitle && `Like "${pieceTitle}"`, d.style, tier.name, d.placement].filter(Boolean).join(", ").slice(0, 80),
    };
    // They've just pressed Send, so this reply goes out at any hour. The studio's copy waits for quiet hours.
    await queueMessage(ctx, { templateKey: "web_request_client", to: d.phone, recipient: "client", vars, anyHour: true }, settings);
    await queueMessage(
      ctx,
      { templateKey: "web_request_artist", to: artist.phone, recipient: "artist", vars: { ...vars, time: formatTime24(startAt) } },
      settings,
    );
    return { startAt, endAt: endOf(web) };
  },
});
