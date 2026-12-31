"use client";
import { closestCenter, DndContext } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { api } from "@drink/backend/api";
import { MAX_SITE_STYLES } from "@drink/shared";
import { useMutation, useQuery } from "convex/react";
import { EyeOff, GripVertical, Pencil, Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { Empty, ListSkeleton } from "@/components/ui/misc";
import { ConfirmSheet, Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { toAppError } from "@/lib/errors";
import { LandingArt } from "./landing-art";
import { moved, useSortSensors } from "./sorting";
import { StyleSheet, type StyleRow } from "./style-sheet";

function SortableStyle({ s, onOpen }: { s: StyleRow; onOpen: () => void }) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: s.key });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      onClick={onOpen}
      aria-label={`${s.name}${s.visible ? "" : ", hidden"}. Open to edit, or drag to move.`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "flex w-full cursor-grab items-center gap-4 rounded-lg border border-line bg-surface p-3 text-left select-none [-webkit-touch-callout:none] hover:bg-hover",
        isDragging && "relative z-10 cursor-grabbing shadow-sheet ring-2 ring-fg",
      )}
    >
      <span className={cn("flex aspect-[4/3] w-24 shrink-0 items-center justify-center overflow-hidden rounded-md bg-hover sm:w-32", !s.visible && "opacity-35")}>
        {s.media && (s.media.thumbUrl || s.media.kind === "image") ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={s.media.thumbUrl ?? s.media.url} alt="" draggable={false} className="size-full object-cover" />
        ) : (
          <LandingArt art={s.art} className="size-4/5" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-semibold">
          {s.name}
          {!s.visible && (
            <span className="inline-flex items-center gap-1 text-caption font-medium text-fg-2"><EyeOff className="size-3.5" aria-hidden /> Hidden</span>
          )}
        </span>
        <span className="mt-0.5 line-clamp-2 text-label text-fg-2">{s.body}</span>
      </span>
      <GripVertical className="size-5 shrink-0 text-fg-3" aria-hidden />
    </button>
  );
}

interface Heading { eyebrow: string; title: string; lead: string }

function HeadingSheet({ open, onOpenChange, heading }: { open: boolean; onOpenChange: (o: boolean) => void; heading: Heading }) {
  const update = useMutation(api.website.updateStylesHeading);
  const [form, setForm] = useState(heading);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Heading) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit() {
    setBusy(true);
    try {
      await update(form);
      toast("Page heading saved");
      onOpenChange(false);
    } catch (e) {
      toast(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Page heading"
      footer={<Button variant="primary" block loading={busy} disabled={form.title.trim().length < 2} onClick={submit}>Save</Button>}
    >
      <div className="flex flex-col gap-4">
        <Input label="Small label" optional maxLength={40} value={form.eyebrow} onChange={set("eyebrow")} />
        <Input label="Title" maxLength={60} value={form.title} onChange={set("title")} />
        <Textarea label="Intro" optional rows={3} maxLength={300} value={form.lead} onChange={set("lead")} />
      </div>
    </Sheet>
  );
}

export function StylesManager() {
  const data = useQuery(api.website.stylesEditor, {});
  const reorder = useMutation(api.website.reorderStyles).withOptimisticUpdate((store, { keys }) => {
    const cur = store.getQuery(api.website.stylesEditor, {});
    if (!cur) return;
    const styles = [...cur.styles].sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
    store.setQuery(api.website.stylesEditor, {}, { ...cur, styles });
  });
  const restore = useMutation(api.website.restoreStyles);
  const sensors = useSortSensors();
  const [styleSheet, setStyleSheet] = useState<{ open: boolean; key: number; style: StyleRow | null }>({ open: false, key: 0, style: null });
  const [headingSheet, setHeadingSheet] = useState({ open: false, key: 0 });
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!data) return <ListSkeleton rows={6} />;

  const openStyle = (style: StyleRow | null) => setStyleSheet((s) => ({ open: true, key: s.key + 1, style }));

  async function doRestore() {
    setBusy(true);
    try {
      await restore({});
      toast("Original Styles page restored");
      setConfirm(false);
    } catch (e) {
      toast(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Styles page">
      <div className="mb-6 flex items-start justify-between gap-4 rounded-lg border border-line bg-surface p-4">
        <div className="min-w-0">
          <p className="text-caption text-fg-2">{data.eyebrow}</p>
          <h2 className="text-subhead font-semibold">{data.title}</h2>
          <p className="mt-1 text-label text-fg-2">{data.lead}</p>
        </div>
        <Button size="sm" className="shrink-0" onClick={() => setHeadingSheet((s) => ({ open: true, key: s.key + 1 }))}>
          <Pencil className="size-3.5" aria-hidden /> Edit
        </Button>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-label text-fg-2">Tap a style to edit it. Drag to sort.</p>
        <Button variant="primary" disabled={data.styles.length >= MAX_SITE_STYLES} onClick={() => openStyle(null)}>
          <Plus className="size-4" aria-hidden /> Add style
        </Button>
      </div>

      {data.styles.length === 0 ? (
        <Empty text="No styles. Add one, or restore the original page." />
      ) : (
        <DndContext
          id="theme-styles"
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={(e) => {
            const keys = moved(e, data.styles.map((s) => s.key));
            if (keys) reorder({ keys }).catch((err) => toast(toAppError(err).message));
          }}
        >
          <SortableContext items={data.styles.map((s) => s.key)} strategy={verticalListSortingStrategy}>
            <div className="flex flex-col gap-2">
              {data.styles.map((s) => <SortableStyle key={s.key} s={s} onOpen={() => openStyle(s)} />)}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-caption text-fg-2">Changes go live straight away. The booking form offers the same styles.</p>
        {data.edited && (
          <button type="button" onClick={() => setConfirm(true)} className="tap inline-flex items-center gap-1.5 text-label font-medium text-fg-2 hover:underline">
            <RotateCcw className="size-3.5" aria-hidden /> Restore original page
          </button>
        )}
      </div>

      <StyleSheet key={`s${styleSheet.key}`} open={styleSheet.open} onOpenChange={(open) => setStyleSheet((s) => ({ ...s, open }))} style={styleSheet.style} />
      <HeadingSheet key={`h${headingSheet.key}`} open={headingSheet.open} onOpenChange={(open) => setHeadingSheet((s) => ({ ...s, open }))} heading={{ eyebrow: data.eyebrow, title: data.title, lead: data.lead }} />
      <ConfirmSheet
        open={confirm}
        onOpenChange={setConfirm}
        title="Restore the original Styles page?"
        body="Your edits, added styles and their photos on this page are deleted for good. The Work gallery isn't affected."
        confirmLabel="Restore"
        loading={busy}
        onConfirm={doRestore}
      />
    </section>
  );
}
