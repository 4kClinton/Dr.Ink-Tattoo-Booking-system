"use client";
import { api } from "@drink/backend/api";
import type { Id } from "@drink/backend/dataModel";
import { GALLERY_LAYOUTS, type GalleryLayout } from "@drink/shared";
import { useMutation } from "convex/react";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldShell, Input } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { ConfirmSheet, Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { toAppError } from "@/lib/errors";

export interface CategoryRow {
  _id: Id<"galleryCategories">;
  name: string;
  slug: string;
  layout: GalleryLayout;
  visible: boolean;
}

function LayoutPreview({ layout }: { layout: GalleryLayout }) {
  const box = "rounded-[3px] bg-current";
  if (layout === "grid")
    return (
      <span className="grid h-14 w-full grid-cols-3 gap-0.5" aria-hidden>
        {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={box} />)}
      </span>
    );
  if (layout === "reel")
    return (
      <span className="flex h-14 w-full gap-1 overflow-hidden" aria-hidden>
        {[0, 1, 2, 3].map((i) => <span key={i} className={cn(box, "w-8 shrink-0")} />)}
      </span>
    );
  return (
    <span className="grid h-14 w-full grid-cols-3 gap-1" aria-hidden>
      {["60%", "35%", "50%"].map((h) => (
        <span key={h} className="flex flex-col gap-1">
          <span className={box} style={{ height: h }} />
          <span className={cn(box, "flex-1")} />
        </span>
      ))}
    </span>
  );
}

/** Create (category = null) or edit. Remount via `key` to reset. */
export function CategorySheet({
  open, onOpenChange, category, onCreated, onDeleted,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  category: CategoryRow | null;
  onCreated: (id: Id<"galleryCategories">) => void;
  onDeleted: () => void;
}) {
  const create = useMutation(api.website.createCategory);
  const update = useMutation(api.website.updateCategory);
  const remove = useMutation(api.website.removeCategory);
  const [name, setName] = useState(category?.name ?? "");
  const [layout, setLayout] = useState<GalleryLayout>(category?.layout ?? "masonry");
  const [visible, setVisible] = useState(category?.visible ?? true);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
      setConfirm(false);
      onOpenChange(false);
    } catch (e) {
      toast(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    run(async () => {
      if (category) await update({ categoryId: category._id, name, layout, visible });
      else onCreated(await create({ name, layout, visible }));
      toast(category ? "Category saved" : "Category created");
    });

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title={category ? "Edit category" : "New category"}
        description="Visitors tap a category on your Work page to see just those pieces."
        footer={
          <Button variant="primary" block loading={busy} disabled={name.trim().length < 2} onClick={save}>
            {category ? "Save" : "Create category"}
          </Button>
        }
      >
        <div className="flex flex-col gap-5">
          <Input label="Name" placeholder="Mini tattoos" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          <FieldShell label="How it looks on the landing page">
            <div role="radiogroup" aria-label="Layout" className="grid gap-2">
              {GALLERY_LAYOUTS.map((l) => (
                <button
                  key={l.value}
                  type="button"
                  role="radio"
                  aria-checked={layout === l.value}
                  onClick={() => setLayout(l.value)}
                  className={cn(
                    "tap flex items-center gap-4 rounded-md border p-3 text-left",
                    layout === l.value ? "border-fg bg-hover" : "border-line hover:bg-hover",
                  )}
                >
                  <span className={cn("w-24 shrink-0", layout === l.value ? "text-fg-2" : "text-fg-3 opacity-60")}>
                    <LayoutPreview layout={l.value} />
                  </span>
                  <span>
                    <span className="block font-semibold">{l.label}</span>
                    <span className="block text-label text-fg-2">{l.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </FieldShell>
          <FieldShell label="On the landing page" hint="Hiding a category also hides pieces that aren't in any other visible category.">
            <Segmented
              label="On the landing page"
              value={visible ? "on" : "off"}
              onChange={(v) => setVisible(v === "on")}
              options={[{ value: "on", label: "Shown" }, { value: "off", label: "Hidden" }]}
            />
          </FieldShell>
          {category && (
            <button
              type="button"
              onClick={() => setConfirm(true)}
              className="tap inline-flex items-center gap-2 self-start text-label font-medium text-accent-fg hover:underline"
            >
              <Trash2 className="size-4" /> Delete category
            </button>
          )}
        </div>
      </Sheet>
      {category && (
        <ConfirmSheet
          open={confirm}
          onOpenChange={setConfirm}
          title={`Delete “${category.name}”?`}
          body="The photos and videos stay in your gallery. They just lose this category."
          confirmLabel="Delete"
          loading={busy}
          onConfirm={() => run(async () => {
            await remove({ categoryId: category._id });
            onDeleted();
            toast("Category deleted");
          })}
        />
      )}
    </>
  );
}
