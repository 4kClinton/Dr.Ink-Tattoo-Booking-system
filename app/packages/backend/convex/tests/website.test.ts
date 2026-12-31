import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { setup } from "./helpers.testutil";
import { MAX_RECENT_WORK, RECENT_WORK_TEMPLATE } from "@drink/shared";

afterEach(() => vi.useRealTimers());

async function expectCode(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toSatisfy((e: any) => e?.data?.code === code);
}

type Ctx = Awaited<ReturnType<typeof setup>>;

const store = (t: Ctx["t"], type = "image/jpeg") =>
  t.run(async (ctx) => {
    const id = await ctx.storage.store(new Blob(["x"], { type }));
    // convex-test doesn't record the blob's type
    await ctx.db.patch(id as any, { contentType: type } as any);
    return id;
  });

async function add(c: Ctx, n: number, categoryIds: Id<"galleryCategories">[] = []) {
  const items = [];
  for (let i = 0; i < n; i++) items.push({ kind: "image" as const, file: await store(c.t), width: 800, height: 1000 });
  await c.artist.mutation(api.website.addItems, { items, categoryIds });
  return (await c.artist.query(api.website.list, {})).items.slice(0, n).map((i) => i._id);
}

const publicIds = async (c: Ctx) => (await c.t.query(api.website.work, {})).items.map((i) => i._id);

const edit = (c: Ctx, itemId: Id<"galleryItems">, categoryIds: Id<"galleryCategories">[], visible: boolean) =>
  c.artist.mutation(api.website.updateItem, { itemId, categoryIds, visible });

describe("landing page gallery", () => {
  it("managers need the permission; the public query needs no sign-in", async () => {
    const c = await setup();
    await expectCode(c.manager.query(api.website.list, {}), "FORBIDDEN");
    await expectCode(c.manager.mutation(api.website.generateUploadUrl, {}), "FORBIDDEN");
    await expectCode(c.t.mutation(api.website.createCategory, { name: "Mini", layout: "grid" }), "UNAUTHENTICATED");
    expect(await c.t.query(api.website.work, {})).toEqual({ categories: [], items: [] });
    await c.t.run((ctx) => ctx.db.patch(c.managerId, { permissions: ["website.manage"] }));
    await c.manager.query(api.website.list, {});
  });

  it("puts new uploads first, in the order they were picked", async () => {
    const c = await setup();
    const first = await add(c, 2);
    const second = await add(c, 2);
    expect(await publicIds(c)).toEqual([...second, ...first]);
  });

  it("sorting inside a category leaves the other pieces in place", async () => {
    const c = await setup();
    const mini = await c.artist.mutation(api.website.createCategory, { name: "Mini tattoos", layout: "grid" });
    const [a, b, d, e] = (await add(c, 4)) as [Id<"galleryItems">, Id<"galleryItems">, Id<"galleryItems">, Id<"galleryItems">];
    await edit(c, a, [mini], true);
    await edit(c, d, [mini], true);
    await c.artist.mutation(api.website.reorderItems, { itemIds: [d, a] });
    expect(await publicIds(c)).toEqual([d, b, a, e]);
  });

  it("never exposes hidden pieces or pieces only in hidden categories", async () => {
    const c = await setup();
    const mini = await c.artist.mutation(api.website.createCategory, { name: "Mini", layout: "grid" });
    const real = await c.artist.mutation(api.website.createCategory, { name: "Realism", layout: "masonry", visible: false });
    const [hidden, onlyReal, both] = (await add(c, 3)) as [Id<"galleryItems">, Id<"galleryItems">, Id<"galleryItems">];
    await edit(c, hidden, [mini], false);
    await edit(c, onlyReal, [real], true);
    await edit(c, both, [mini, real], true);
    const pub = await c.t.query(api.website.work, {});
    expect(pub.items.map((i) => i._id)).toEqual([both]);
    expect(pub.items[0]!.categoryIds).toEqual([mini]);
    expect(pub.categories.map((x) => x.slug)).toEqual(["mini"]);
  });

  it("rejects the wrong file type and duplicate category names", async () => {
    const c = await setup();
    const pdf = await store(c.t, "application/pdf");
    await expectCode(
      c.artist.mutation(api.website.addItems, { items: [{ kind: "image", file: pdf, width: 1, height: 1 }], categoryIds: [] }),
      "INVALID",
    );
    await c.artist.mutation(api.website.createCategory, { name: "Mini tattoos", layout: "grid" });
    await expectCode(c.artist.mutation(api.website.createCategory, { name: "mini  Tattoos", layout: "grid" }), "INVALID");
  });

  it("deleting a category keeps its photos; deleting a photo frees its file", async () => {
    const c = await setup();
    const mini = await c.artist.mutation(api.website.createCategory, { name: "Mini", layout: "grid" });
    const [a] = (await add(c, 1, [mini])) as [Id<"galleryItems">];
    await c.artist.mutation(api.website.removeCategory, { categoryId: mini });
    const { items } = await c.t.query(api.website.work, {});
    expect(items).toMatchObject([{ _id: a, categoryIds: [] }]);
    const file = await c.t.run(async (ctx) => (await ctx.db.get(a))!.file);
    await c.artist.mutation(api.website.removeItem, { itemId: a });
    expect(await c.t.run((ctx) => ctx.db.system.get(file))).toBeNull();
    expect(await publicIds(c)).toEqual([]);
  });
});

describe("landing page styles", () => {
  const fields = { name: "Blackwork", shortName: "", body: "Solid black.", facts: [{ label: "Best on", value: "Calf" }, { label: "Needles", value: " " }], art: "moon", visible: true };
  const keys = async (c: Ctx) => (await c.t.query(api.website.styles, {}))?.styles.map((s) => s.key);

  it("starts from the original page and saves a copy on the first edit", async () => {
    const c = await setup();
    await expectCode(c.manager.query(api.website.stylesEditor, {}), "FORBIDDEN");
    await expectCode(c.manager.mutation(api.website.removeStyle, { key: "fine" }), "FORBIDDEN");
    await expectCode(c.t.mutation(api.website.saveStyle, fields), "UNAUTHENTICATED");
    expect(await c.t.query(api.website.styles, {})).toBeNull();
    const original = await c.artist.query(api.website.stylesEditor, {});
    expect(original).toMatchObject({ edited: false, title: "Styles." });
    expect(original.styles).toHaveLength(6);

    await c.artist.mutation(api.website.saveStyle, { ...fields, key: "floral" });
    const page = (await c.t.query(api.website.styles, {}))!;
    expect(page.styles.map((s) => s.key)).toEqual(original.styles.map((s) => s.key));
    expect(page.styles[1]).toMatchObject({ name: "Blackwork", shortName: "Blackwork", facts: [{ label: "Best on", value: "Calf" }] });
    expect(page.styles[0]).toEqual(original.styles[0]);

    await c.artist.mutation(api.website.restoreStyles, {});
    expect(await c.t.query(api.website.styles, {})).toBeNull();
    expect(await c.artist.query(api.website.stylesEditor, {})).toEqual(original);
  });

  it("adds, sorts, hides and removes", async () => {
    const c = await setup();
    await c.artist.mutation(api.website.saveStyle, fields);
    await c.artist.mutation(api.website.saveStyle, { ...fields, visible: false });
    expect((await c.artist.query(api.website.stylesEditor, {})).styles.map((s) => s.key).slice(6)).toEqual(["blackwork", "blackwork-2"]);
    await c.artist.mutation(api.website.reorderStyles, { keys: ["blackwork", "local"] });
    await c.artist.mutation(api.website.removeStyle, { key: "fine" });
    expect(await keys(c)).toEqual(["blackwork", "local", "floral", "script", "micro", "ornamental"]);
    await expectCode(c.artist.mutation(api.website.saveStyle, { ...fields, art: "nope" }), "INVALID");
    await expectCode(c.artist.mutation(api.website.saveStyle, { ...fields, key: "fine" }), "NOT_FOUND");
  });

  it("keeps, replaces and frees a style's photo", async () => {
    const c = await setup();
    const exists = (id: Id<"_storage">) => c.t.run(async (ctx) => (await ctx.db.system.get(id)) !== null);
    const [a, b] = [await store(c.t), await store(c.t)];
    const photo = (file: Id<"_storage">) => ({ kind: "image" as const, file, width: 4, height: 3 });
    const save = (media?: ReturnType<typeof photo> | null) =>
      c.artist.mutation(api.website.saveStyle, { ...fields, key: "fine", media });
    await save(photo(a));
    await save();
    expect((await c.t.query(api.website.styles, {}))!.styles[0]!.media).toMatchObject({ kind: "image", width: 4 });
    await save(photo(b));
    expect([await exists(a), await exists(b)]).toEqual([false, true]);
    await save(null);
    expect(await exists(b)).toBe(false);
    expect((await c.t.query(api.website.styles, {}))!.styles[0]!.media).toBeNull();
  });
});

describe("recent work on the home page", () => {
  const drawings = RECENT_WORK_TEMPLATE.keys;
  const shown = async (c: Ctx) => (await c.t.query(api.website.recent, {}))?.items.map((i) => i.art ?? i.piece!._id);

  it("starts as the original drawings; uploads go first and join the gallery", async () => {
    const c = await setup();
    await expectCode(c.manager.query(api.website.recentEditor, {}), "FORBIDDEN");
    await expectCode(c.t.mutation(api.website.setRecent, { keys: [] }), "UNAUTHENTICATED");
    expect(await c.t.query(api.website.recent, {})).toBeNull();
    expect(await c.artist.query(api.website.recentEditor, {})).toMatchObject({ edited: false, keys: drawings });

    const [old] = await add(c, 1);
    expect(await c.t.query(api.website.recent, {})).toBeNull(); // Work uploads leave the home page alone
    const video = { kind: "video" as const, file: await store(c.t, "video/mp4"), width: 9, height: 16 };
    await c.artist.mutation(api.website.addItems, { items: [video], categoryIds: [], recent: true });
    const [id] = await publicIds(c);
    expect(await shown(c)).toEqual([id, ...drawings]);
    await c.artist.mutation(api.website.setRecent, { keys: [old!, id!, id!, "peony", "nonsense"] });
    expect(await shown(c)).toEqual([old, id, "peony"]);
  });

  it("taking a piece off keeps it on Work; hidden and deleted pieces drop out", async () => {
    const c = await setup();
    const [a, b, d] = (await add(c, 3)) as [Id<"galleryItems">, Id<"galleryItems">, Id<"galleryItems">];
    await c.artist.mutation(api.website.setRecent, { keys: [a, b, d] });
    await c.artist.mutation(api.website.setRecent, { keys: [b, d] });
    expect(await publicIds(c)).toContain(a);
    await edit(c, b, [], false);
    expect(await shown(c)).toEqual([d]);
    await c.artist.mutation(api.website.removeItem, { itemId: d });
    expect(await shown(c)).toEqual([]);
    expect((await c.artist.query(api.website.recentEditor, {})).keys).toEqual([b]);

    await c.artist.mutation(api.website.updateRecentHeading, { eyebrow: "New", title: "Fresh ink." });
    expect(await c.t.query(api.website.recent, {})).toMatchObject({ eyebrow: "New", title: "Fresh ink." });
    await c.artist.mutation(api.website.restoreRecent, {});
    expect(await c.t.query(api.website.recent, {})).toBeNull();
    expect(await publicIds(c)).toContain(a);
  });

  it("has a limit", async () => {
    const c = await setup();
    const ids = await add(c, MAX_RECENT_WORK + 1);
    await expectCode(c.artist.mutation(api.website.setRecent, { keys: ids }), "LIMIT_REACHED");
  });
});
