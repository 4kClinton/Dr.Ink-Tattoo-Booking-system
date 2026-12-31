"use client";
import { closestCenter, DndContext } from "@dnd-kit/core";
import { rectSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { api } from "@drink/backend/api";
import { LANDING_ART, MAX_RECENT_WORK } from "@drink/shared";
import { useMutation, useQuery } from "convex/react";
import { Check, EyeOff, ImagePlus, Images, Pencil, Play, RotateCcw, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Empty, Skeleton } from "@/components/ui/misc";
import { ConfirmSheet, Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { toAppError } from "@/lib/errors";
import { GALLERY_ACCEPT, GALLERY_GRID, PendingTile } from "./gallery-parts";
import { LandingArt } from "./landing-art";
import { PieceSheet, type PieceRow } from "./piece-sheet";
import { moved, useSortSensors } from "./sorting";
import { useGalleryUpload } from "./use-gallery-upload";

const showError = (e: unknown) => void toast(toAppError(e).message);
const drawingName = (key: string) => LANDING_ART.find((a) => a.value === key)?.label ?? "Drawing";
const pieceName = (p: PieceRow) => p.title ?? (p.kind === "video" ? "Video" : "Photo");

/** piece = null for one of the original line drawings, which have nothing to edit. */
function RecentTile({ id, n, piece, off, onOpen, onRemove }: {
  id: string; n: number; piece: PieceRow | null; off: boolean; onOpen: () => void; onRemove: () => void;
}) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id });
  const name = piece ? pieceName(piece) : drawingName(id);
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("relative aspect-[4/5]", isDragging && "z-10")}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        onClick={piece ? onOpen : undefined}
        aria-label={`${name}, position ${n}${off ? ", hidden" : ""}. ${piece ? "Open to edit, or drag" : "Drag"} to move.`}
        className={cn(
          "relative block size-full cursor-grab overflow-hidden rounded-md bg-hover select-none [-webkit-touch-callout:none]",
          isDragging && "cursor-grabbing shadow-sheet ring-2 ring-fg",
        )}
      >
        {piece ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={piece.thumbUrl ?? piece.url} alt="" loading="lazy" draggable={false} className={cn("size-full object-cover", off && "opacity-35")} />
        ) : (
          <LandingArt art={id} className="absolute inset-x-[12%] top-[14%] h-[62%] w-[76%]" />
        )}
        <span className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded-full bg-black/65 px-1.5 text-caption font-medium text-white tabular">
          {n}
          {piece?.kind === "video" && <Play className="size-3 fill-current" aria-hidden />}
          {off && <EyeOff className="size-3" aria-hidden />}
        </span>
        {piece?.title ? (
          <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/75 to-transparent px-2 pt-5 pb-1.5 text-left text-caption font-medium text-white">
            {piece.title}
          </span>
        ) : !piece && <span className="absolute inset-x-0 bottom-0 truncate px-2 pb-1.5 text-left text-caption font-medium">{name}</span>}
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${name} from Recent work`}
        className="absolute top-0 right-0 flex size-11 items-start justify-end p-1.5"
      >
        <span className="flex size-6 items-center justify-center rounded-full bg-black/65 text-white">
          <X className="size-3.5" aria-hidden />
        </span>
      </button>
    </div>
  );
}

/** Choose from what's already on the Work page. */
function PickSheet({ open, onOpenChange, items, room, onAdd }: {
  open: boolean; onOpenChange: (o: boolean) => void; items: PieceRow[]; room: number; onAdd: (ids: string[]) => Promise<boolean>;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    if (await onAdd(picked)) onOpenChange(false);
    setBusy(false);
  }
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Add from your work"
      footer={
        <Button variant="primary" block loading={busy} disabled={!picked.length} onClick={submit}>
          {picked.length ? `Add ${picked.length}` : "Add"}
        </Button>
      }
    >
      {items.length === 0 ? (
        <Empty text="Everything on your Work page is already here. Upload something new instead." />
      ) : (
        <div className="grid grid-cols-3 gap-1.5">
          {items.map((p) => {
            const on = picked.includes(p._id);
            return (
              <button
                key={p._id}
                type="button"
                aria-pressed={on}
                aria-label={pieceName(p)}
                disabled={!on && picked.length >= room}
                onClick={() => setPicked((ids) => (on ? ids.filter((x) => x !== p._id) : [...ids, p._id]))}
                className={cn("relative aspect-[4/5] overflow-hidden rounded-md bg-hover disabled:opacity-40", on && "ring-2 ring-fg ring-offset-2 ring-offset-surface")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.thumbUrl ?? p.url} alt="" loading="lazy" className="size-full object-cover" />
                {p.kind === "video" && <Play className="absolute top-2 left-2 size-4 fill-white text-white drop-shadow" aria-hidden />}
                {on && (
                  <span className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-fg text-bg">
                    <Check className="size-3.5" aria-hidden />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </Sheet>
  );
}

function HeadingSheet({ open, onOpenChange, heading }: {
  open: boolean; onOpenChange: (o: boolean) => void; heading: { eyebrow: string; title: string };
}) {
  const update = useMutation(api.website.updateRecentHeading);
  const [eyebrow, setEyebrow] = useState(heading.eyebrow);
  const [title, setTitle] = useState(heading.title);
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try {
      await update({ eyebrow, title });
      toast("Heading saved");
      onOpenChange(false);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Section heading"
      footer={<Button variant="primary" block loading={busy} disabled={title.trim().length < 2} onClick={submit}>Save</Button>}
    >
      <div className="flex flex-col gap-4">
        <Input label="Small label" optional maxLength={40} value={eyebrow} onChange={(e) => setEyebrow(e.target.value)} />
        <Input label="Title" maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
    </Sheet>
  );
}

/** "Recent work" on the landing page's home page. */
export function RecentManager() {
  const recent = useQuery(api.website.recentEditor, {});
  const gallery = useQuery(api.website.list, {});
  const setRecent = useMutation(api.website.setRecent).withOptimisticUpdate((store, { keys }) => {
    const cur = store.getQuery(api.website.recentEditor, {});
    if (cur) store.setQuery(api.website.recentEditor, {}, { ...cur, keys, edited: true });
  });
  const restore = useMutation(api.website.restoreRecent);
  const { add, pending } = useGalleryUpload();
  const input = useRef<HTMLInputElement>(null);
  const sensors = useSortSensors();
  const [dropping, setDropping] = useState(false);
  const [pick, setPick] = useState({ open: false, key: 0 });
  const [headingSheet, setHeadingSheet] = useState({ open: false, key: 0 });
  const [pieceSheet, setPieceSheet] = useState<{ open: boolean; key: number; piece: PieceRow } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!recent || !gallery) {
    return (
      <div className={GALLERY_GRID} aria-busy="true" aria-label="Loading">
        {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="aspect-[4/5]" />)}
      </div>
    );
  }

  const { eyebrow, title, keys } = recent;
  const byId = new Map<string, PieceRow>(gallery.items.map((i) => [i._id, i]));
  const visibleCats = new Set<string>(gallery.categories.filter((c) => c.visible).map((c) => c._id));
  const isOff = (p: PieceRow) => !p.visible || (p.categoryIds.length > 0 && !p.categoryIds.some((c) => visibleCats.has(c)));
  const room = MAX_RECENT_WORK - keys.length;

  const save = (next: string[]) => setRecent({ keys: next }).then(() => true, (e) => (showError(e), false));

  function addFiles(files: File[]) {
    if (!files.length) return;
    if (files.length > room) return void toast(`Recent work holds up to ${MAX_RECENT_WORK} pieces. Remove some first.`);
    void add(files, [], true);
  }

  async function removeKey(key: string) {
    const before = keys;
    if (!(await save(keys.filter((k) => k !== key)))) return;
    toast(byId.has(key) ? "Removed from Recent work. It's still on your Work page." : "Removed from Recent work", {
      action: { label: "Undo", onClick: () => void save(before) },
    });
  }

  async function doRestore() {
    setBusy(true);
    try {
      await restore({});
      toast("Original Recent work restored");
      setConfirm(false);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Recent work on the home page"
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
      <div className="mb-6 flex items-start justify-between gap-4 rounded-lg border border-line bg-surface p-4">
        <div className="min-w-0">
          <p className="text-caption text-fg-2">{eyebrow}</p>
          <h2 className="text-subhead font-semibold">{title}</h2>
        </div>
        <Button size="sm" className="shrink-0" onClick={() => setHeadingSheet((s) => ({ open: true, key: s.key + 1 }))}>
          <Pencil className="size-3.5" aria-hidden /> Edit
        </Button>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-label text-fg-2">Drag to sort. The first piece shows first.</p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={room < 1} onClick={() => setPick((s) => ({ open: true, key: s.key + 1 }))}>
            <Images className="size-4" aria-hidden /> Add from Work
          </Button>
          <Button variant="primary" disabled={room < 1} onClick={() => input.current?.click()}>
            <ImagePlus className="size-4" aria-hidden /> Upload
          </Button>
        </div>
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

      {keys.length === 0 && pending.length === 0 ? (
        <Empty text="Nothing here, so the home page skips this section. Upload a photo or video to bring it back." />
      ) : (
        <DndContext
          id="theme-recent"
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={(e) => {
            const next = moved(e, keys);
            if (next) void save(next);
          }}
        >
          <SortableContext items={keys} strategy={rectSortingStrategy}>
            <div className={GALLERY_GRID}>
              {pending.map((u) => <PendingTile key={u.key} u={u} />)}
              {keys.map((k, i) => {
                const piece = byId.get(k) ?? null;
                return (
                  <RecentTile
                    key={k}
                    id={k}
                    n={i + 1}
                    piece={piece}
                    off={!!piece && isOff(piece)}
                    onOpen={() => piece && setPieceSheet((s) => ({ open: true, key: (s?.key ?? 0) + 1, piece }))}
                    onRemove={() => void removeKey(k)}
                  />
                );
              })}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-caption text-fg-2">
          Changes go live straight away. Uploads are added to your Work page too. Only add pieces the client has agreed to show. Videos: MP4 works best, up to 50 MB.
        </p>
        {recent.edited && (
          <button type="button" onClick={() => setConfirm(true)} className="tap inline-flex items-center gap-1.5 text-label font-medium text-fg-2 hover:underline">
            <RotateCcw className="size-3.5" aria-hidden /> Restore original
          </button>
        )}
      </div>

      <PickSheet
        key={`k${pick.key}`}
        open={pick.open}
        onOpenChange={(open) => setPick((s) => ({ ...s, open }))}
        items={gallery.items.filter((i) => !keys.includes(i._id) && !isOff(i))}
        room={room}
        onAdd={(ids) => save([...ids, ...keys])}
      />
      <HeadingSheet key={`h${headingSheet.key}`} open={headingSheet.open} onOpenChange={(open) => setHeadingSheet((s) => ({ ...s, open }))} heading={{ eyebrow, title }} />
      {pieceSheet && (
        <PieceSheet
          key={`p${pieceSheet.key}`}
          open={pieceSheet.open}
          onOpenChange={(open) => setPieceSheet((s) => s && { ...s, open })}
          piece={pieceSheet.piece}
          categories={gallery.categories}
        />
      )}
      <ConfirmSheet
        open={confirm}
        onOpenChange={setConfirm}
        title="Restore the original section?"
        body="The home page goes back to the line drawings. Your photos and videos stay on the Work page."
        confirmLabel="Restore"
        loading={busy}
        onConfirm={doRestore}
      />
    </section>
  );
}
