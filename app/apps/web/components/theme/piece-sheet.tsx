"use client";
import { api } from "@drink/backend/api";
import type { Id } from "@drink/backend/dataModel";
import { useMutation } from "convex/react";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldShell, Input } from "@/components/ui/field";
import { MultiChoiceChips, Segmented } from "@/components/ui/segmented";
import { ConfirmSheet, Sheet } from "@/components/ui/sheet";
import { toAppError } from "@/lib/errors";
import type { CategoryRow } from "./category-sheet";

export interface PieceRow {
  _id: Id<"galleryItems">;
  kind: "image" | "video";
  url: string;
  thumbUrl: string | null;
  width: number;
  height: number;
  title: string | null;
  placement: string | null;
  size: string | null;
  sessionTime: string | null;
  categoryIds: Id<"galleryCategories">[];
  visible: boolean;
}

/** Edit one photo or video. Remount via `key` to reset. */
export function PieceSheet({
  open, onOpenChange, piece, categories,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  piece: PieceRow;
  categories: CategoryRow[];
}) {
  const update = useMutation(api.website.updateItem);
  const remove = useMutation(api.website.removeItem);
  const [title, setTitle] = useState(piece.title ?? "");
  const [placement, setPlacement] = useState(piece.placement ?? "");
  const [size, setSize] = useState(piece.size ?? "");
  const [sessionTime, setSessionTime] = useState(piece.sessionTime ?? "");
  const [categoryIds, setCategoryIds] = useState(piece.categoryIds);
  const [visible, setVisible] = useState(piece.visible);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await fn();
      toast(done);
      setConfirm(false);
      onOpenChange(false);
    } catch (e) {
      toast(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title={piece.kind === "video" ? "Edit video" : "Edit photo"}
        footer={
          <Button
            variant="primary"
            block
            loading={busy}
            onClick={() => run(() => update({ itemId: piece._id, title, placement, size, sessionTime, categoryIds, visible }), "Saved")}
          >
            Save
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex justify-center overflow-hidden rounded-md bg-hover">
            {piece.kind === "video" ? (
              <video src={piece.url} poster={piece.thumbUrl ?? undefined} controls playsInline preload="none" className="max-h-[38dvh]" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={piece.url} alt={piece.title ?? "Gallery photo"} className="max-h-[38dvh] object-contain" />
            )}
          </div>
          <FieldShell label="Categories">
            {categories.length ? (
              <MultiChoiceChips
                label="Categories"
                values={categoryIds}
                onToggle={(id) => setCategoryIds((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))}
                options={categories.map((c) => ({ value: c._id, label: c.name }))}
              />
            ) : (
              <p className="text-label text-fg-2">No categories yet.</p>
            )}
          </FieldShell>
          <Input label="Title" optional maxLength={80} placeholder="Peony stem" value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Placement" optional maxLength={40} placeholder="Forearm" value={placement} onChange={(e) => setPlacement(e.target.value)} />
            <Input label="Size" optional maxLength={40} placeholder="14 cm" value={size} onChange={(e) => setSize(e.target.value)} />
          </div>
          <Input label="Session time" optional maxLength={40} placeholder="2.5 h" value={sessionTime} onChange={(e) => setSessionTime(e.target.value)} />
          <FieldShell label="On the landing page">
            <Segmented
              label="On the landing page"
              value={visible ? "on" : "off"}
              onChange={(v) => setVisible(v === "on")}
              options={[{ value: "on", label: "Shown" }, { value: "off", label: "Hidden" }]}
            />
          </FieldShell>
          <button
            type="button"
            onClick={() => setConfirm(true)}
            className="tap inline-flex items-center gap-2 self-start text-label font-medium text-accent-fg hover:underline"
          >
            <Trash2 className="size-4" /> Delete {piece.kind === "video" ? "video" : "photo"}
          </button>
        </div>
      </Sheet>
      <ConfirmSheet
        open={confirm}
        onOpenChange={setConfirm}
        title={`Delete this ${piece.kind === "video" ? "video" : "photo"}?`}
        body="It comes off the landing page and the file is deleted for good. To keep it for later, hide it instead."
        confirmLabel="Delete"
        loading={busy}
        onConfirm={() => run(() => remove({ itemId: piece._id }), "Deleted")}
      />
    </>
  );
}
