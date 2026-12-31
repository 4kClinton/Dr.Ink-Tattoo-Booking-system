"use client";
import { closestCenter, DndContext } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { api } from "@drink/backend/api";
import { formatDuration, formatKes, LANDING_ART, MAX_PRICE_TIERS } from "@drink/shared";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { EyeOff, GripVertical, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldShell, Input, Select, Textarea } from "@/components/ui/field";
import { ListSkeleton } from "@/components/ui/misc";
import { MoneyInput } from "@/components/ui/money-input";
import { Segmented } from "@/components/ui/segmented";
import { ConfirmSheet, Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { toAppError } from "@/lib/errors";
import { ArtPicker, LandingArt } from "./landing-art";
import { moved, useSortSensors } from "./sorting";

type Page = FunctionReturnType<typeof api.website.pricingEditor>;
type Tier = Page["tiers"][number];

const DURATIONS = [30, 60, 90, 120, 180, 240, 300, 360, 480, 600];
const SHOWN = [{ value: "on", label: "Shown" }, { value: "off", label: "Hidden" }] as const;
const priceOf = (t: Tier) => (t.maxKes ? `${formatKes(t.minKes)} to ${formatKes(t.maxKes)}` : `From ${formatKes(t.minKes)}`);

/** Runs a save, toasts the outcome, and tracks the button's busy state. */
function useSave() {
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>, done: string, after?: () => void) {
    setBusy(true);
    try {
      await fn();
      toast(done);
      after?.();
    } catch (e) {
      toast(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, run };
}

function SortableTier({ t, onOpen }: { t: Tier; onOpen: () => void }) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: t.key });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      onClick={onOpen}
      aria-label={`${t.name}, ${priceOf(t)}${t.visible ? "" : ", hidden"}. Open to edit, or drag to move.`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "flex w-full cursor-grab items-center gap-4 rounded-lg border border-line bg-surface p-3 text-left select-none [-webkit-touch-callout:none] hover:bg-hover",
        isDragging && "relative z-10 cursor-grabbing shadow-sheet ring-2 ring-fg",
      )}
    >
      <span className={cn("flex size-16 shrink-0 items-center justify-center rounded-md bg-hover", !t.visible && "opacity-35")}>
        <LandingArt art={t.art} className="size-4/5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 font-semibold">
          {t.name}
          {t.badge && <span className="text-caption font-medium text-accent-fg">{t.badge}</span>}
          {!t.visible && <span className="inline-flex items-center gap-1 text-caption font-medium text-fg-2"><EyeOff className="size-3.5" aria-hidden /> Hidden</span>}
        </span>
        <span className="money block">{priceOf(t)}</span>
        <span className="block truncate text-label text-fg-2">{[t.size, t.session].filter(Boolean).join(" · ")}</span>
      </span>
      <GripVertical className="size-5 shrink-0 text-fg-3" aria-hidden />
    </button>
  );
}

/** Create (tier = null) or edit. Remount via `key` to reset. */
function TierSheet({ open, onOpenChange, tier }: { open: boolean; onOpenChange: (o: boolean) => void; tier: Tier | null }) {
  const save = useMutation(api.website.saveTier);
  const remove = useMutation(api.website.removeTier);
  const { busy, run } = useSave();
  const [confirm, setConfirm] = useState(false);
  const [form, setForm] = useState(() => ({
    name: "", badge: "", priceNote: "", size: "", session: "", goodFor: "", hint: "",
    durationMin: 120, art: LANDING_ART[0].value as string, featured: false, visible: true,
    ...tier,
  }));
  const [min, setMin] = useState<number | null>(tier?.minKes ?? null);
  const [max, setMax] = useState<number | null>(tier?.maxKes ?? null);
  const text = (k: "name" | "badge" | "priceNote" | "size" | "session" | "goodFor" | "hint") => ({
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });
  const durations = [...new Set([...DURATIONS, form.durationMin])].sort((a, b) => a - b);

  const submit = () => {
    const { name, badge, priceNote, size, session, goodFor, hint, durationMin, art, featured, visible } = form;
    return run(
      () => save({
        key: tier?.key, name, badge, priceNote, size, session, goodFor, hint, durationMin, art, featured, visible,
        minKes: min!, maxKes: max || undefined,
      }),
      tier ? "Price saved" : "Price added",
      () => onOpenChange(false),
    );
  };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title={tier ? "Edit price" : "New price"}
        footer={
          <Button variant="primary" block loading={busy} disabled={form.name.trim().length < 2 || !min || !form.size.trim()} onClick={submit}>
            {tier ? "Save" : "Add price"}
          </Button>
        }
      >
        <div className="flex flex-col gap-5">
          <Input label="Name" maxLength={30} placeholder="Small" {...text("name")} />
          <div className="grid grid-cols-2 gap-3">
            <MoneyInput label="From" value={min} onValueChange={setMin} />
            <MoneyInput label="Up to" optional value={max} onValueChange={setMax} />
          </div>
          <Input label="After the price" optional maxLength={30} placeholder="per session" {...text("priceNote")} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Tattoo size" maxLength={40} placeholder="5–10 cm" {...text("size")} />
            <Input label="Session length" optional maxLength={40} placeholder="1–2 hours" {...text("session")} />
          </div>
          <Select
            label="Time to hold on the calendar"
            hint="How much of your day a website booking of this size takes."
            value={String(form.durationMin)}
            onChange={(e) => setForm((f) => ({ ...f, durationMin: Number(e.target.value) }))}
          >
            {durations.map((d) => <option key={d} value={d}>{formatDuration(d)}</option>)}
          </Select>
          <Input label="Good for" optional maxLength={80} placeholder="Collarbone, inner arm" {...text("goodFor")} />
          <Input label="Size hint" optional maxLength={120} hint="Shown in the price calculator." {...text("hint")} />
          <Input label="Badge" optional maxLength={30} placeholder="Our speciality" {...text("badge")} />
          <FieldShell label="Highlight this price">
            <Segmented
              label="Highlight this price"
              value={form.featured ? "on" : "off"}
              onChange={(v) => setForm((f) => ({ ...f, featured: v === "on" }))}
              options={[{ value: "off", label: "No" }, { value: "on", label: "Highlight" }]}
            />
          </FieldShell>
          <FieldShell label="Drawing">
            <ArtPicker value={form.art} onChange={(art) => setForm((f) => ({ ...f, art }))} />
          </FieldShell>
          <FieldShell label="On the landing page" hint="Hidden sizes also come off the booking form.">
            <Segmented label="On the landing page" value={form.visible ? "on" : "off"} onChange={(v) => setForm((f) => ({ ...f, visible: v === "on" }))} options={SHOWN} />
          </FieldShell>
          {tier && (
            <button type="button" onClick={() => setConfirm(true)} className="tap inline-flex items-center gap-2 self-start text-label font-medium text-accent-fg hover:underline">
              <Trash2 className="size-4" aria-hidden /> Delete price
            </button>
          )}
        </div>
      </Sheet>
      {tier && (
        <ConfirmSheet
          open={confirm}
          onOpenChange={setConfirm}
          title={`Delete “${tier.name}”?`}
          body="It comes off the Pricing page and the booking form. Bookings already made aren't affected."
          confirmLabel="Delete"
          loading={busy}
          onConfirm={() => run(() => remove({ key: tier.key }), "Price deleted", () => { setConfirm(false); onOpenChange(false); })}
        />
      )}
    </>
  );
}

function HeadingSheet({ open, onOpenChange, page }: { open: boolean; onOpenChange: (o: boolean) => void; page: Page }) {
  const update = useMutation(api.website.updatePricingPage);
  const { busy, run } = useSave();
  const [form, setForm] = useState({ eyebrow: page.eyebrow, title: page.title, lead: page.lead, note: page.note });
  const text = (k: keyof typeof form) => ({
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Page text"
      footer={
        <Button variant="primary" block loading={busy} disabled={form.title.trim().length < 2}
          onClick={() => run(() => update({ ...form, visible: page.visible }), "Page text saved", () => onOpenChange(false))}>
          Save
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Input label="Small label" optional maxLength={40} {...text("eyebrow")} />
        <Input label="Title" maxLength={60} {...text("title")} />
        <Textarea label="Intro" optional rows={3} maxLength={300} {...text("lead")} />
        <Textarea label="Note under the prices" optional rows={3} maxLength={300} {...text("note")} />
      </div>
    </Sheet>
  );
}

export function PricingManager() {
  const data = useQuery(api.website.pricingEditor, {});
  const updatePage = useMutation(api.website.updatePricingPage);
  const reorder = useMutation(api.website.reorderTiers).withOptimisticUpdate((store, { keys }) => {
    const cur = store.getQuery(api.website.pricingEditor, {});
    if (!cur) return;
    const tiers = [...cur.tiers].sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
    store.setQuery(api.website.pricingEditor, {}, { ...cur, tiers });
  });
  const restore = useMutation(api.website.restorePricing);
  const sensors = useSortSensors();
  const { busy, run } = useSave();
  const [tierSheet, setTierSheet] = useState<{ open: boolean; key: number; tier: Tier | null }>({ open: false, key: 0, tier: null });
  const [headingSheet, setHeadingSheet] = useState({ open: false, key: 0 });
  const [confirm, setConfirm] = useState(false);

  if (!data) return <ListSkeleton rows={4} />;
  const { eyebrow, title, lead, note, visible, tiers } = data;
  const openTier = (tier: Tier | null) => setTierSheet((s) => ({ open: true, key: s.key + 1, tier }));

  return (
    <section aria-label="Pricing page">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-4">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="text-subhead font-semibold">Pricing on the landing page</h2>
          <p className="text-label text-fg-2">
            {visible
              ? "Prices show on the home page, the Pricing page and the booking form."
              : "Every price is hidden. The booking form still asks for a size."}
          </p>
        </div>
        <Segmented
          label="Pricing on the landing page"
          size="sm"
          className={cn("w-44", busy && "pointer-events-none opacity-60")}
          value={visible ? "on" : "off"}
          onChange={(v) => (v === "on") !== visible && void run(
            () => updatePage({ eyebrow, title, lead, note, visible: v === "on" }),
            v === "on" ? "Pricing is back on the landing page" : "Pricing removed from the landing page",
          )}
          options={SHOWN}
        />
      </div>

      <div className="mb-6 flex items-start justify-between gap-4 rounded-lg border border-line bg-surface p-4">
        <div className="min-w-0">
          <p className="text-caption text-fg-2">{eyebrow}</p>
          <h2 className="text-subhead font-semibold">{title}</h2>
          <p className="mt-1 text-label text-fg-2">{lead}</p>
          {note && <p className="mt-2 text-caption text-fg-2">{note}</p>}
        </div>
        <Button size="sm" className="shrink-0" onClick={() => setHeadingSheet((s) => ({ open: true, key: s.key + 1 }))}>
          <Pencil className="size-3.5" aria-hidden /> Edit
        </Button>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-label text-fg-2">Tap a price to edit it. Drag to sort.</p>
        <Button variant="primary" disabled={tiers.length >= MAX_PRICE_TIERS} onClick={() => openTier(null)}>
          <Plus className="size-4" aria-hidden /> Add price
        </Button>
      </div>

      <DndContext
        id="theme-pricing"
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={(e) => {
          const keys = moved(e, tiers.map((t) => t.key));
          if (keys) reorder({ keys }).catch((err) => toast(toAppError(err).message));
        }}
      >
        <SortableContext items={tiers.map((t) => t.key)} strategy={verticalListSortingStrategy}>
          <div className={cn("flex flex-col gap-2", !visible && "opacity-60")}>
            {tiers.map((t) => <SortableTier key={t.key} t={t} onOpen={() => openTier(t)} />)}
          </div>
        </SortableContext>
      </DndContext>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-caption text-fg-2">Changes go live straight away. The deposit shown is 20% of the starting price.</p>
        {data.edited && (
          <button type="button" onClick={() => setConfirm(true)} className="tap inline-flex items-center gap-1.5 text-label font-medium text-fg-2 hover:underline">
            <RotateCcw className="size-3.5" aria-hidden /> Restore original page
          </button>
        )}
      </div>

      <TierSheet key={`t${tierSheet.key}`} open={tierSheet.open} onOpenChange={(open) => setTierSheet((s) => ({ ...s, open }))} tier={tierSheet.tier} />
      <HeadingSheet key={`h${headingSheet.key}`} open={headingSheet.open} onOpenChange={(open) => setHeadingSheet((s) => ({ ...s, open }))} page={data} />
      <ConfirmSheet
        open={confirm}
        onOpenChange={setConfirm}
        title="Restore the original prices?"
        body="Your price changes on this page are deleted for good, and pricing is shown again."
        confirmLabel="Restore"
        loading={busy}
        onConfirm={() => run(() => restore({}), "Original pricing restored", () => setConfirm(false))}
      />
    </section>
  );
}
