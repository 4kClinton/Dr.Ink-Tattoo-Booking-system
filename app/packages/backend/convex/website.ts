import {
  firstIssue, galleryCategoryNameSchema, LANDING_ART, MAX_RECENT_WORK, RECENT_WORK_TEMPLATE, recentHeadingSchema, galleryDetailsSchema, GALLERY_IMAGE_TYPES, GALLERY_VIDEO_TYPES,
  MAX_GALLERY_CATEGORIES, MAX_GALLERY_IMAGE_BYTES, MAX_GALLERY_ITEMS, MAX_GALLERY_VIDEO_BYTES, MAX_SITE_STYLES,
  MAX_PRICE_TIERS, pricingHeadingSchema, priceTierSchema, siteStyleSchema, STYLES_PAGE_TEMPLATE, stylesHeadingSchema,
} from "@drink/shared";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { fail } from "./lib/errors";
import { getPricing, type PricingPage } from "./lib/pricing";
import { galleryLayoutV, priceTierFields, siteMediaV, siteStyleFields } from "./schema";

/**
 * Content for the public landing page, managed from Theme in the booking app.
 * `work`, `recent`, `styles` and `pricing` are the only functions here that anyone can call: they return published content only.
 */

async function itemRow(ctx: QueryCtx, i: Doc<"galleryItems">) {
  const [url, thumbUrl] = await Promise.all([
    ctx.storage.getUrl(i.file),
    i.thumb ? ctx.storage.getUrl(i.thumb) : null,
  ]);
  if (!url) return null;
  return {
    _id: i._id,
    kind: i.kind,
    url,
    thumbUrl,
    width: i.width,
    height: i.height,
    title: i.title ?? null,
    placement: i.placement ?? null,
    size: i.size ?? null,
    sessionTime: i.sessionTime ?? null,
    categoryIds: i.categoryIds,
  };
}

const present = <T>(x: T | null): x is T => x !== null;
const allCategories = (ctx: QueryCtx) => ctx.db.query("galleryCategories").withIndex("by_order").collect();
const allItems = (ctx: QueryCtx) => ctx.db.query("galleryItems").withIndex("by_order").collect();

/** What the public may see. Hiding a category also hides pieces that live only in hidden categories. */
async function publicGallery(ctx: QueryCtx) {
  const cats = (await allCategories(ctx)).filter((c) => c.visible);
  const shown = new Set<string>(cats.map((c) => c._id));
  const isPublic = (i: Doc<"galleryItems">) =>
    i.visible && (i.categoryIds.length === 0 || i.categoryIds.some((c) => shown.has(c)));
  const row = async (i: Doc<"galleryItems">) => {
    const r = await itemRow(ctx, i);
    return r && { ...r, categoryIds: r.categoryIds.filter((c) => shown.has(c)) };
  };
  return { cats, isPublic, row };
}

/** PUBLIC. The landing page's Work page. */
export const work = query({
  args: {},
  handler: async (ctx) => {
    const { cats, isPublic, row } = await publicGallery(ctx);
    const items = (await Promise.all((await allItems(ctx)).filter(isPublic).map(row))).filter(present);
    const used = new Set<string>(items.flatMap((i) => i.categoryIds));
    return {
      categories: cats
        .filter((c) => used.has(c._id))
        .map((c) => ({ _id: c._id, name: c.name, slug: c.slug, layout: c.layout })),
      items,
    };
  },
});

/** Everything, including hidden, for the Theme page. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "website.manage");
    const categories = await allCategories(ctx);
    const items = await Promise.all(
      (await allItems(ctx)).map(async (i) => {
        const r = await itemRow(ctx, i);
        return r && { ...r, visible: i.visible };
      }),
    );
    return {
      categories: categories.map((c) => ({
        _id: c._id, name: c.name, slug: c.slug, layout: c.layout, visible: c.visible,
      })),
      items: items.filter(present),
    };
  },
});

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "website.manage");
    return await ctx.storage.generateUploadUrl();
  },
});

/* ---------------- items ---------------- */

async function checkCategories(ctx: MutationCtx, ids: Id<"galleryCategories">[]) {
  const unique = [...new Set(ids)];
  for (const id of unique) if (!(await ctx.db.get(id))) fail("NOT_FOUND", "That category no longer exists.");
  return unique;
}

async function checkFile(ctx: MutationCtx, id: Id<"_storage">, kind: "image" | "video") {
  const meta = await ctx.db.system.get(id);
  const types = kind === "image" ? GALLERY_IMAGE_TYPES : GALLERY_VIDEO_TYPES;
  const max = kind === "image" ? MAX_GALLERY_IMAGE_BYTES : MAX_GALLERY_VIDEO_BYTES;
  if (!meta || !types.includes(meta.contentType ?? "")) {
    fail("INVALID", kind === "image" ? "Only JPEG, PNG or WebP photos." : "Only MP4, MOV or WebM videos.");
  }
  if (meta.size > max) fail("INVALID", `That ${kind} is too large. The limit is ${max / 1024 / 1024} MB.`);
}

/** Add a batch of uploads to the top of the gallery (and of "Recent work", if asked), keeping the order they were picked in. */
export const addItems = mutation({
  args: {
    items: v.array(
      v.object({
        kind: v.union(v.literal("image"), v.literal("video")),
        file: v.id("_storage"),
        thumb: v.optional(v.id("_storage")),
        width: v.number(),
        height: v.number(),
      }),
    ),
    categoryIds: v.array(v.id("galleryCategories")),
    recent: v.optional(v.boolean()),
  },
  handler: async (ctx, { items, categoryIds, recent }) => {
    const staff = await requirePermission(ctx, "website.manage");
    const cats = await checkCategories(ctx, categoryIds);
    const existing = await allItems(ctx);
    if (existing.length + items.length > MAX_GALLERY_ITEMS) {
      fail("LIMIT_REACHED", `The gallery holds up to ${MAX_GALLERY_ITEMS} pieces. Remove some first.`);
    }
    for (const i of items) {
      await checkFile(ctx, i.file, i.kind);
      if (i.thumb) await checkFile(ctx, i.thumb, "image");
      if (!(i.width > 0 && i.height > 0 && Number.isFinite(i.width / i.height))) {
        fail("INVALID", "Couldn't read that file's dimensions.");
      }
    }
    const top = (existing[0]?.order ?? 0) - items.length;
    const ids: string[] = [];
    for (const [n, i] of items.entries()) {
      const id = await ctx.db.insert("galleryItems", {
        ...i, categoryIds: cats, order: top + n, visible: true, createdBy: staff._id,
      });
      await audit(ctx, staff._id, "galleryItems", id, "created");
      ids.push(id);
    }
    if (recent) await editRecent(ctx, (page) => void page.keys.unshift(...ids));
  },
});

export const updateItem = mutation({
  args: {
    itemId: v.id("galleryItems"),
    title: v.optional(v.string()),
    placement: v.optional(v.string()),
    size: v.optional(v.string()),
    sessionTime: v.optional(v.string()),
    categoryIds: v.array(v.id("galleryCategories")),
    visible: v.boolean(),
  },
  handler: async (ctx, { itemId, categoryIds, visible, ...details }) => {
    const staff = await requirePermission(ctx, "website.manage");
    if (!(await ctx.db.get(itemId))) fail("NOT_FOUND", "That piece was already removed.");
    const parsed = galleryDetailsSchema.safeParse(details);
    if (!parsed.success) fail("INVALID", firstIssue(parsed.error));
    await ctx.db.patch(itemId, {
      title: parsed.data.title,
      placement: parsed.data.placement,
      size: parsed.data.size,
      sessionTime: parsed.data.sessionTime,
      categoryIds: await checkCategories(ctx, categoryIds),
      visible,
    });
    await audit(ctx, staff._id, "galleryItems", itemId, "updated");
  },
});

export const removeItem = mutation({
  args: { itemId: v.id("galleryItems") },
  handler: async (ctx, { itemId }) => {
    const staff = await requirePermission(ctx, "website.manage");
    const i = await ctx.db.get(itemId);
    if (!i) return;
    await ctx.storage.delete(i.file);
    if (i.thumb) await ctx.storage.delete(i.thumb);
    await ctx.db.delete(itemId);
    await audit(ctx, staff._id, "galleryItems", itemId, "deleted");
  },
});

/**
 * `itemIds` may be just the pieces in one category: they swap the slots they already hold,
 * so everything outside the list stays where it was.
 */
export const reorderItems = mutation({
  args: { itemIds: v.array(v.id("galleryItems")) },
  handler: async (ctx, { itemIds }) => {
    const staff = await requirePermission(ctx, "website.manage");
    const docs = (await Promise.all([...new Set(itemIds)].map((id) => ctx.db.get(id)))).filter(present);
    const slots = docs.map((d) => d.order).sort((a, b) => a - b);
    for (const [n, d] of docs.entries()) {
      if (d.order !== slots[n]) await ctx.db.patch(d._id, { order: slots[n]! });
    }
    if (docs[0]) await audit(ctx, staff._id, "galleryItems", docs[0]._id, "reordered", { count: docs.length });
  },
});

/* ---------------- categories ---------------- */

const slugify = (name: string, empty = "category") =>
  name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || empty;

function parseName(name: string) {
  const parsed = galleryCategoryNameSchema.safeParse(name);
  if (!parsed.success) fail("INVALID", firstIssue(parsed.error));
  return parsed.data;
}

async function freeSlug(ctx: MutationCtx, name: string, self?: Id<"galleryCategories">) {
  const slug = slugify(name);
  const clash = await ctx.db.query("galleryCategories").withIndex("by_slug", (q) => q.eq("slug", slug)).first();
  if (clash && clash._id !== self) fail("INVALID", `You already have a category called “${clash.name}”.`);
  return slug;
}

export const createCategory = mutation({
  args: { name: v.string(), layout: galleryLayoutV, visible: v.optional(v.boolean()) },
  handler: async (ctx, { name, layout, visible }) => {
    const staff = await requirePermission(ctx, "website.manage");
    const clean = parseName(name);
    const slug = await freeSlug(ctx, clean);
    const existing = await allCategories(ctx);
    if (existing.length >= MAX_GALLERY_CATEGORIES) {
      fail("LIMIT_REACHED", `Up to ${MAX_GALLERY_CATEGORIES} categories.`);
    }
    const id = await ctx.db.insert("galleryCategories", {
      name: clean, slug, layout, order: (existing.at(-1)?.order ?? 0) + 1, visible: visible ?? true,
    });
    await audit(ctx, staff._id, "galleryCategories", id, "created");
    return id;
  },
});

export const updateCategory = mutation({
  args: { categoryId: v.id("galleryCategories"), name: v.string(), layout: galleryLayoutV, visible: v.boolean() },
  handler: async (ctx, { categoryId, name, layout, visible }) => {
    const staff = await requirePermission(ctx, "website.manage");
    if (!(await ctx.db.get(categoryId))) fail("NOT_FOUND", "That category no longer exists.");
    const clean = parseName(name);
    await ctx.db.patch(categoryId, { name: clean, slug: await freeSlug(ctx, clean, categoryId), layout, visible });
    await audit(ctx, staff._id, "galleryCategories", categoryId, "updated");
  },
});

export const reorderCategories = mutation({
  args: { categoryIds: v.array(v.id("galleryCategories")) },
  handler: async (ctx, { categoryIds }) => {
    const staff = await requirePermission(ctx, "website.manage");
    const docs = (await Promise.all([...new Set(categoryIds)].map((id) => ctx.db.get(id)))).filter(present);
    const slots = docs.map((d) => d.order).sort((a, b) => a - b);
    for (const [n, d] of docs.entries()) await ctx.db.patch(d._id, { order: slots[n]! });
    if (docs[0]) await audit(ctx, staff._id, "galleryCategories", docs[0]._id, "reordered");
  },
});

/** Deletes the category only. Its photos stay in the gallery, just without this label. */
export const removeCategory = mutation({
  args: { categoryId: v.id("galleryCategories") },
  handler: async (ctx, { categoryId }) => {
    const staff = await requirePermission(ctx, "website.manage");
    if (!(await ctx.db.get(categoryId))) return;
    for (const i of await allItems(ctx)) {
      if (i.categoryIds.includes(categoryId)) {
        await ctx.db.patch(i._id, { categoryIds: i.categoryIds.filter((c) => c !== categoryId) });
      }
    }
    await ctx.db.delete(categoryId);
    await audit(ctx, staff._id, "galleryCategories", categoryId, "deleted");
  },
});

function freeKey(base: string, taken: string[]) {
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}-${n}`;
  return key;
}

/** Sort `rows` into the order of `keys`; anything not listed goes last. */
function sortByKeys<T extends { key: string }>(rows: T[], keys: string[]) {
  const at = (r: T) => (keys.includes(r.key) ? keys.indexOf(r.key) : keys.length);
  rows.sort((a, b) => at(a) - at(b));
}

/* ---------------- Recent work, on the home page ---------------- */

type RecentPage = Omit<Doc<"siteRecent">, "_id" | "_creationTime">;

async function getRecent(ctx: QueryCtx) {
  const doc = await ctx.db.query("siteRecent").first();
  const { eyebrow, title, keys } = doc ?? RECENT_WORK_TEMPLATE;
  return { doc, page: { eyebrow, title, keys: [...keys] } as RecentPage };
}

const isDrawing = (key: string) => LANDING_ART.some((a) => a.value === key);

async function pieceFor(ctx: QueryCtx, key: string) {
  const id = ctx.db.normalizeId("galleryItems", key);
  return id && (await ctx.db.get(id));
}

/** PUBLIC. null = never edited, so the home page keeps the drawings it came with. */
export const recent = query({
  args: {},
  handler: async (ctx) => {
    const { doc, page } = await getRecent(ctx);
    if (!doc) return null;
    const { isPublic, row } = await publicGallery(ctx);
    const items = await Promise.all(
      page.keys.map(async (key) => {
        if (isDrawing(key)) return { art: key, piece: null };
        const i = await pieceFor(ctx, key);
        const piece = i && isPublic(i) ? await row(i) : null;
        return piece && { art: null, piece };
      }),
    );
    return { eyebrow: page.eyebrow, title: page.title, items: items.filter(present) };
  },
});

/** The keys only: Theme already has every piece from `list`. Pieces deleted since are left out. */
export const recentEditor = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "website.manage");
    const { doc, page } = await getRecent(ctx);
    const keys = await Promise.all(page.keys.map(async (k) => (isDrawing(k) || (await pieceFor(ctx, k)) ? k : null)));
    return { eyebrow: page.eyebrow, title: page.title, keys: keys.filter(present), edited: !!doc };
  },
});

async function editRecent(ctx: MutationCtx, change: (page: RecentPage) => void) {
  const staff = await requirePermission(ctx, "website.manage");
  const { doc, page } = await getRecent(ctx);
  change(page);
  const keys: string[] = [];
  for (const k of new Set(page.keys)) if (isDrawing(k) || (await pieceFor(ctx, k))) keys.push(k);
  if (keys.length > MAX_RECENT_WORK) fail("LIMIT_REACHED", `Recent work holds up to ${MAX_RECENT_WORK} pieces. Remove some first.`);
  const next = { ...page, keys };
  const id = doc?._id ?? (await ctx.db.insert("siteRecent", next));
  if (doc) await ctx.db.replace(id, next);
  await audit(ctx, staff._id, "siteRecent", id, doc ? "updated" : "created");
}

export const updateRecentHeading = mutation({
  args: { eyebrow: v.string(), title: v.string() },
  handler: async (ctx, args) => {
    const parsed = recentHeadingSchema.safeParse(args);
    if (!parsed.success) fail("INVALID", firstIssue(parsed.error));
    await editRecent(ctx, (page) => void Object.assign(page, parsed.data));
  },
});

/** The whole list in order: covers adding, removing and sorting. Pieces taken off stay on the Work page. */
export const setRecent = mutation({
  args: { keys: v.array(v.string()) },
  handler: async (ctx, { keys }) => {
    await editRecent(ctx, (page) => {
      page.keys = keys;
    });
  },
});

export const restoreRecent = mutation({
  args: {},
  handler: async (ctx) => {
    const staff = await requirePermission(ctx, "website.manage");
    const { doc } = await getRecent(ctx);
    if (!doc) return;
    await ctx.db.delete(doc._id);
    await audit(ctx, staff._id, "siteRecent", doc._id, "deleted");
  },
});

/* ---------------- Styles page ---------------- */

type StylesPage = Omit<Doc<"siteStyles">, "_id" | "_creationTime">;
type Style = StylesPage["styles"][number];

const stylesDoc = (ctx: QueryCtx) => ctx.db.query("siteStyles").first();

async function styleRow(ctx: QueryCtx, { media, ...s }: Style) {
  const url = media && (await ctx.storage.getUrl(media.file));
  const thumbUrl = media?.thumb ? await ctx.storage.getUrl(media.thumb) : null;
  return {
    ...s,
    media: media && url ? { kind: media.kind, url, thumbUrl, width: media.width, height: media.height } : null,
  };
}

/** PUBLIC. The landing page's Styles page. null = never edited, so the page keeps its built-in copy. */
export const styles = query({
  args: {},
  handler: async (ctx) => {
    const doc = await stylesDoc(ctx);
    if (!doc) return null;
    const { eyebrow, title, lead } = doc;
    const shown = doc.styles.filter((s) => s.visible);
    return { eyebrow, title, lead, styles: await Promise.all(shown.map((s) => styleRow(ctx, s))) };
  },
});

/** The Styles page for editing: the studio's version, or the original as a starting point. */
export const stylesEditor = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "website.manage");
    const doc = await stylesDoc(ctx);
    const { eyebrow, title, lead, styles } = doc ?? (STYLES_PAGE_TEMPLATE as StylesPage);
    return { edited: !!doc, eyebrow, title, lead, styles: await Promise.all(styles.map((s) => styleRow(ctx, s))) };
  },
});

/** Apply a change to the saved page. The first edit saves a copy of the original. */
async function editStyles(ctx: MutationCtx, action: string, change: (page: StylesPage) => Promise<void> | void) {
  const staff = await requirePermission(ctx, "website.manage");
  const doc = await stylesDoc(ctx);
  const { eyebrow, title, lead, styles } = doc ?? (STYLES_PAGE_TEMPLATE as StylesPage);
  const page: StylesPage = { eyebrow, title, lead, styles: [...styles] };
  await change(page);
  const id = doc?._id ?? (await ctx.db.insert("siteStyles", page));
  if (doc) await ctx.db.replace(id, page);
  await audit(ctx, staff._id, "siteStyles", id, action);
}

async function deleteMedia(ctx: MutationCtx, media: Style["media"]) {
  if (!media) return;
  await ctx.storage.delete(media.file);
  if (media.thumb) await ctx.storage.delete(media.thumb);
}

export const updateStylesHeading = mutation({
  args: { eyebrow: v.string(), title: v.string(), lead: v.string() },
  handler: async (ctx, args) => {
    const parsed = stylesHeadingSchema.safeParse(args);
    if (!parsed.success) fail("INVALID", firstIssue(parsed.error));
    await editStyles(ctx, "updated", (page) => void Object.assign(page, parsed.data));
  },
});

/** Add (no `key`) or edit a style. `media`: omitted keeps what's there, null goes back to the line drawing. */
export const saveStyle = mutation({
  args: { key: v.optional(v.string()), ...siteStyleFields, media: v.optional(v.union(siteMediaV, v.null())) },
  handler: async (ctx, { key, media, ...fields }) => {
    const parsed = siteStyleSchema.safeParse(fields);
    if (!parsed.success) fail("INVALID", firstIssue(parsed.error));
    const data = { ...parsed.data, shortName: parsed.data.shortName || parsed.data.name.slice(0, 24).trim() };
    await editStyles(ctx, key ? "updated" : "created", async (page) => {
      if (media) {
        await checkFile(ctx, media.file, media.kind);
        if (media.thumb) await checkFile(ctx, media.thumb, "image");
      }
      if (key) {
        const at = page.styles.findIndex((s) => s.key === key);
        const old = page.styles[at];
        if (!old) fail("NOT_FOUND", "That style was already removed.");
        if (media !== undefined) await deleteMedia(ctx, old.media);
        page.styles[at] = { ...data, key, media: media === undefined ? old.media : (media ?? undefined) };
        return;
      }
      if (page.styles.length >= MAX_SITE_STYLES) fail("LIMIT_REACHED", `Up to ${MAX_SITE_STYLES} styles.`);
      // "unsure" is the booking form's own "Not sure yet" choice.
      const slug = freeKey(slugify(data.name, "style"), ["unsure", ...page.styles.map((s) => s.key)]);
      page.styles.push({ ...data, key: slug, media: media ?? undefined });
    });
  },
});

export const reorderStyles = mutation({
  args: { keys: v.array(v.string()) },
  handler: async (ctx, { keys }) => {
    await editStyles(ctx, "reordered", (page) => sortByKeys(page.styles, keys));
  },
});

export const removeStyle = mutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    await editStyles(ctx, "updated", async (page) => {
      await deleteMedia(ctx, page.styles.find((s) => s.key === key)?.media);
      page.styles = page.styles.filter((s) => s.key !== key);
    });
  },
});

/** Throw away every edit and go back to the page as designed. */
export const restoreStyles = mutation({
  args: {},
  handler: async (ctx) => {
    const staff = await requirePermission(ctx, "website.manage");
    const doc = await stylesDoc(ctx);
    if (!doc) return;
    for (const s of doc.styles) await deleteMedia(ctx, s.media);
    await ctx.db.delete(doc._id);
    await audit(ctx, staff._id, "siteStyles", doc._id, "deleted");
  },
});

/* ---------------- Pricing page ---------------- */

/** PUBLIC. null = never edited. When pricing is hidden the sizes still come through (the booking form needs them), without prices. */
export const pricing = query({
  args: {},
  handler: async (ctx) => {
    const { doc, page } = await getPricing(ctx);
    if (!doc) return null;
    const tiers = page.tiers.filter((t) => t.visible);
    return page.visible
      ? { ...page, tiers }
      : { visible: false as const, tiers: tiers.map(({ key, name, size, session, hint }) => ({ key, name, size, session, hint })) };
  },
});

export const pricingEditor = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "website.manage");
    const { doc, page } = await getPricing(ctx);
    return { ...page, edited: !!doc };
  },
});

async function editPricing(ctx: MutationCtx, action: string, change: (page: PricingPage) => void) {
  const staff = await requirePermission(ctx, "website.manage");
  const { doc, page: current } = await getPricing(ctx);
  const page = { ...current, tiers: [...current.tiers] };
  change(page);
  // The booking form needs a size to offer.
  if (!page.tiers.some((t) => t.visible)) fail("INVALID", "Keep at least one price shown. To remove pricing, turn off the whole page.");
  const id = doc?._id ?? (await ctx.db.insert("sitePricing", page));
  if (doc) await ctx.db.replace(id, page);
  await audit(ctx, staff._id, "sitePricing", id, action);
}

export const updatePricingPage = mutation({
  args: { visible: v.boolean(), eyebrow: v.string(), title: v.string(), lead: v.string(), note: v.string() },
  handler: async (ctx, args) => {
    const parsed = pricingHeadingSchema.safeParse(args);
    if (!parsed.success) fail("INVALID", firstIssue(parsed.error));
    await editPricing(ctx, "updated", (page) => void Object.assign(page, parsed.data));
  },
});

export const saveTier = mutation({
  args: { key: v.optional(v.string()), ...priceTierFields },
  handler: async (ctx, { key, ...fields }) => {
    const parsed = priceTierSchema.safeParse(fields);
    if (!parsed.success) fail("INVALID", firstIssue(parsed.error));
    const data = parsed.data;
    await editPricing(ctx, key ? "updated" : "created", (page) => {
      if (data.featured) page.tiers = page.tiers.map((t) => ({ ...t, featured: false })); // one highlight at a time
      if (key) {
        const at = page.tiers.findIndex((t) => t.key === key);
        if (at < 0) fail("NOT_FOUND", "That price was already removed.");
        page.tiers[at] = { ...data, key };
        return;
      }
      if (page.tiers.length >= MAX_PRICE_TIERS) fail("LIMIT_REACHED", `Up to ${MAX_PRICE_TIERS} prices.`);
      page.tiers.push({ ...data, key: freeKey(slugify(data.name, "price"), page.tiers.map((t) => t.key)) });
    });
  },
});

export const reorderTiers = mutation({
  args: { keys: v.array(v.string()) },
  handler: async (ctx, { keys }) => {
    await editPricing(ctx, "reordered", (page) => sortByKeys(page.tiers, keys));
  },
});

export const removeTier = mutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    await editPricing(ctx, "updated", (page) => {
      page.tiers = page.tiers.filter((t) => t.key !== key);
    });
  },
});

export const restorePricing = mutation({
  args: {},
  handler: async (ctx) => {
    const staff = await requirePermission(ctx, "website.manage");
    const { doc } = await getPricing(ctx);
    if (!doc) return;
    await ctx.db.delete(doc._id);
    await audit(ctx, staff._id, "sitePricing", doc._id, "deleted");
  },
});
