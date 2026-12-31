"use client";
import { closestCenter, DndContext } from "@dnd-kit/core";
import { horizontalListSortingStrategy, rectSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { api } from "@drink/backend/api";
import type { Id } from "@drink/backend/dataModel";
import { GALLERY_LAYOUTS, STARTER_GALLERY_CATEGORIES } from "@drink/shared";
import { useMutation, useQuery } from "convex/react";
import { ExternalLink, EyeOff, ImagePlus, Pencil, Play, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useCan } from "@/components/shell/viewer";
import { CategorySheet, type CategoryRow } from "@/components/theme/category-sheet";
import { PieceSheet, type PieceRow } from "@/components/theme/piece-sheet";
import { moved, useSortSensors } from "@/components/theme/sorting";
import { GALLERY_ACCEPT, GALLERY_GRID, PendingTile } from "@/components/theme/gallery-parts";
import { PricingManager } from "@/components/theme/pricing-manager";
import { RecentManager } from "@/components/theme/recent-manager";
import { StylesManager } from "@/components/theme/styles-manager";
import { useGalleryUpload } from "@/components/theme/use-gallery-upload";
import { Button } from "@/components/ui/button";
import { Empty, PageTitle, Skeleton } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/lib/cn";
import { toAppError } from "@/lib/errors";

const LANDING_URL = process.env.NEXT_PUBLIC_LANDING_URL;

/** Put `ids` into the slots those same rows already occupy (mirrors the server's reorder). */
function applyOrder<T extends { _id: string }>(rows: T[], ids: string[]): T[] {
  const byId = new Map(rows.map((r) => [r._id, r]));
  const moving = new Set(ids);
  const queue = ids.flatMap((id) => byId.get(id) ?? []);
  return rows.map((r) => (moving.has(r._id) ? queue.shift()! : r));
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-label font-medium whitespace-nowrap",
        active ? "border-fg bg-fg text-bg" : "border-line-strong bg-surface text-fg hover:bg-hover",
      )}
    >
      {children}
    </button>
  );
}

function SortableChip({ c, count, active, onSelect }: { c: CategoryRow; count: number; active: boolean; onSelect: () => void }) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: c._id });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      aria-pressed={active}
      onClick={onSelect}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "inline-flex h-9 shrink-0 cursor-grab items-center gap-1.5 rounded-full border px-3.5 text-label font-medium whitespace-nowrap select-none",
        active ? "border-fg bg-fg text-bg" : "border-line-strong bg-surface text-fg hover:bg-hover",
        isDragging && "relative z-10 shadow-sheet",
      )}
    >
      {!c.visible && <EyeOff className="size-3.5" aria-label="Hidden" />}
      {c.name}
      <span className="tabular opacity-60">{count}</span>
    </button>
  );
}

function SortableTile({ p, n, off, onOpen }: { p: PieceRow; n: number; off: boolean; onOpen: () => void }) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: p._id });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      onClick={onOpen}
      aria-label={`${p.title ?? (p.kind === "video" ? "Video" : "Photo")}, position ${n}${off ? ", hidden" : ""}. Open to edit, or drag to move.`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "relative aspect-[4/5] cursor-grab overflow-hidden rounded-md bg-hover select-none [-webkit-touch-callout:none]",
        isDragging && "z-10 cursor-grabbing shadow-sheet ring-2 ring-fg",
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.thumbUrl ?? p.url} alt="" loading="lazy" draggable={false} className={cn("size-full object-cover", off && "opacity-35")} />
      <span className="absolute top-1.5 left-1.5 rounded-full bg-black/65 px-1.5 text-caption font-medium text-white tabular">{n}</span>
      {(p.kind === "video" || off) && (
        <span className="absolute top-1.5 right-1.5 flex gap-1 rounded-full bg-black/65 p-1 text-white">
          {off && <EyeOff className="size-3.5" aria-hidden />}
          {p.kind === "video" && <Play className="size-3.5 fill-current" aria-hidden />}
        </span>
      )}
      {p.title && (
        <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/75 to-transparent px-2 pt-5 pb-1.5 text-left text-caption font-medium text-white">
          {p.title}
        </span>
      )}
    </button>
  );
}

function WorkManager() {
  const data = useQuery(api.website.list, {});
  const reorderItems = useMutation(api.website.reorderItems).withOptimisticUpdate((store, { itemIds }) => {
    const cur = store.getQuery(api.website.list, {});
    if (cur) store.setQuery(api.website.list, {}, { ...cur, items: applyOrder(cur.items, itemIds) });
  });
  const reorderCategories = useMutation(api.website.reorderCategories).withOptimisticUpdate((store, { categoryIds }) => {
    const cur = store.getQuery(api.website.list, {});
    if (cur) store.setQuery(api.website.list, {}, { ...cur, categories: applyOrder(cur.categories, categoryIds) });
  });
  const createCategory = useMutation(api.website.createCategory);
  const { add, pending } = useGalleryUpload();
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<Id<"galleryCategories"> | null>(null); // null = everything
  const [dropping, setDropping] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [catSheet, setCatSheet] = useState<{ open: boolean; key: number; category: CategoryRow | null }>({ open: false, key: 0, category: null });
  const [pieceSheet, setPieceSheet] = useState<{ open: boolean; key: number; piece: PieceRow } | null>(null);
  const sensors = useSortSensors();

  if (!data) {
    return (
      <div className={GALLERY_GRID} aria-busy="true" aria-label="Loading">
        {Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="aspect-[4/5]" />)}
      </div>
    );
  }

  const { categories, items } = data;
  const category = categories.find((c) => c._id === selected) ?? null;
  const shown = category ? items.filter((i) => i.categoryIds.includes(category._id)) : items;
  const visibleCats = new Set<string>(categories.filter((c) => c.visible).map((c) => c._id));
  const isOff = (p: PieceRow) => !p.visible || (p.categoryIds.length > 0 && !p.categoryIds.some((c) => visibleCats.has(c)));

  const fail = (e: unknown) => void toast(toAppError(e).message);
  const openCategory = (c: CategoryRow | null) => setCatSheet((s) => ({ open: true, key: s.key + 1, category: c }));
  const addFiles = (files: File[]) => void add(files, category ? [category._id] : []);

  async function seed() {
    setSeeding(true);
    try {
      for (const c of STARTER_GALLERY_CATEGORIES) await createCategory(c);
    } catch (e) {
      fail(e);
    } finally {
      setSeeding(false);
    }
  }

  return (
    <section
      aria-label="Work page gallery"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropping(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDropping(false);
        addFiles([...e.dataTransfer.files]);
      }}
      className={cn("rounded-lg", dropping && "outline-2 outline-offset-8 outline-dashed outline-fg")}
    >
      <div className="-mx-4 mb-4 flex items-center gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        <Chip active={!category} onClick={() => setSelected(null)}>
          All <span className="tabular opacity-60">{items.length}</span>
        </Chip>
        <DndContext
          id="theme-categories"
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={(e) => {
            const ids = moved(e, categories.map((c) => c._id));
            if (ids) reorderCategories({ categoryIds: ids }).catch(fail);
          }}
        >
          <SortableContext items={categories.map((c) => c._id)} strategy={horizontalListSortingStrategy}>
            {categories.map((c) => (
              <SortableChip
                key={c._id}
                c={c}
                count={items.filter((i) => i.categoryIds.includes(c._id)).length}
                active={c._id === category?._id}
                onSelect={() => setSelected(c._id)}
              />
            ))}
          </SortableContext>
        </DndContext>
        <button
          type="button"
          onClick={() => openCategory(null)}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line-strong px-3.5 text-label font-medium whitespace-nowrap text-fg-2 hover:bg-hover"
        >
          <Plus className="size-4" aria-hidden /> Category
        </button>
      </div>

      {categories.length === 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-4">
          <p className="text-label text-fg-2">
            Start with {STARTER_GALLERY_CATEGORIES.map((c) => c.name).join(", ")}. You can rename or remove them later.
          </p>
          <Button size="sm" loading={seeding} onClick={seed}>Add these categories</Button>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-subhead font-semibold">
            {category?.name ?? "All work"}
            {category && (
              <button
                type="button"
                onClick={() => openCategory(category)}
                className="tap inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-label font-medium text-fg-2 hover:bg-hover"
              >
                <Pencil className="size-3.5" aria-hidden /> Edit
              </button>
            )}
          </h2>
          <p className="text-label text-fg-2">
            {category
              ? `${GALLERY_LAYOUTS.find((l) => l.value === category.layout)!.label} layout${category.visible ? "" : " · hidden from the landing page"}`
              : "Drag to sort. The first piece shows first."}
          </p>
        </div>
        <Button variant="primary" onClick={() => input.current?.click()}>
          <ImagePlus className="size-4" aria-hidden /> Upload{category ? ` to ${category.name}` : ""}
        </Button>
        <input
          ref={input}
          type="file"
          accept={GALLERY_ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            addFiles([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </div>

      {shown.length === 0 && pending.length === 0 ? (
        <Empty
          text={category
            ? `Nothing in ${category.name} yet. Upload here, or open a piece in All to add it.`
            : "No photos yet. Until you add one, the landing page keeps showing the line drawings."}
        />
      ) : (
        <DndContext
          id="theme-items"
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={(e) => {
            const ids = moved(e, shown.map((i) => i._id));
            if (ids) reorderItems({ itemIds: ids }).catch(fail);
          }}
        >
          <SortableContext items={shown.map((i) => i._id)} strategy={rectSortingStrategy}>
            <div className={GALLERY_GRID}>
              {pending.map((u) => <PendingTile key={u.key} u={u} />)}
              {shown.map((p, i) => (
                <SortableTile
                  key={p._id}
                  p={p}
                  n={i + 1}
                  off={isOff(p)}
                  onOpen={() => setPieceSheet((s) => ({ open: true, key: (s?.key ?? 0) + 1, piece: p }))}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <p className="mt-4 text-caption text-fg-2">
        Uploads go live straight away. Only add pieces the client has agreed to show. Photos: JPEG, PNG or WebP. Videos: MP4 works best, up to 50 MB.
      </p>

      <CategorySheet
        key={`c${catSheet.key}`}
        open={catSheet.open}
        onOpenChange={(open) => setCatSheet((s) => ({ ...s, open }))}
        category={catSheet.category}
        onCreated={setSelected}
        onDeleted={() => setSelected(null)}
      />
      {pieceSheet && (
        <PieceSheet
          key={`p${pieceSheet.key}`}
          open={pieceSheet.open}
          onOpenChange={(open) => setPieceSheet((s) => s && { ...s, open })}
          piece={pieceSheet.piece}
          categories={categories}
        />
      )}
    </section>
  );
}

export default function ThemesPage() {
  const allowed = useCan("website.manage");
  const [page, setPage] = useState<"home" | "work" | "styles" | "pricing">("home");
  if (!allowed) return <Empty text="You don't have access to the landing page. Ask the artist to turn it on." />;
  return (
    <div className="mx-auto max-w-[1000px]">
      <div className="hidden lg:block">
        <PageTitle>Theme</PageTitle>
      </div>
      <div className="mb-5 flex items-center justify-between gap-4 border-b border-line pb-4">
        <Segmented
          label="Landing page section"
          size="sm"
          className="w-80 max-w-full"
          value={page}
          onChange={setPage}
          options={[{ value: "home", label: "Home" }, { value: "work", label: "Work" }, { value: "styles", label: "Styles" }, { value: "pricing", label: "Pricing" }]}
        />
        {LANDING_URL && (
          <a
            href={`${LANDING_URL}/#${page}`}
            target="_blank"
            rel="noreferrer"
            className="tap inline-flex items-center gap-1.5 text-label font-semibold hover:underline"
          >
            View page <ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
      </div>
      {page === "home" ? <RecentManager /> : page === "work" ? <WorkManager /> : page === "styles" ? <StylesManager /> : <PricingManager />}
    </div>
  );
}
