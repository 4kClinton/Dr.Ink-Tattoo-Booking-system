"use client";
import { api } from "@drink/backend/api";
import { GALLERY_IMAGE_TYPES, GALLERY_VIDEO_TYPES, LANDING_ART, MAX_STYLE_FACTS, STYLES_PAGE_TEMPLATE } from "@drink/shared";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ImagePlus, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldShell, Input, Textarea } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { ConfirmSheet, Sheet } from "@/components/ui/sheet";
import { toAppError } from "@/lib/errors";
import { ArtPicker, LandingArt } from "./landing-art";
import { fileKind, UserError, useUploadOne } from "./use-gallery-upload";

export type StyleRow = FunctionReturnType<typeof api.website.stylesEditor>["styles"][number];

const NEW_FACTS = STYLES_PAGE_TEMPLATE.styles[0]!.facts.map((f) => ({ label: f.label, value: "" }));

/** Create (style = null) or edit one style. Remount via `key` to reset. */
export function StyleSheet({ open, onOpenChange, style }: { open: boolean; onOpenChange: (o: boolean) => void; style: StyleRow | null }) {
  const save = useMutation(api.website.saveStyle);
  const remove = useMutation(api.website.removeStyle);
  const uploadOne = useUploadOne();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(style?.name ?? "");
  const [shortName, setShortName] = useState(style?.shortName ?? "");
  const [body, setBody] = useState(style?.body ?? "");
  const [facts, setFacts] = useState(style?.facts ?? NEW_FACTS);
  const [art, setArt] = useState<string>(style?.art ?? LANDING_ART[0].value);
  const [visible, setVisible] = useState(style?.visible ?? true);
  // The file is only uploaded on Save, so closing the sheet leaves nothing behind.
  const [picked, setPicked] = useState<{ file: File; kind: "image" | "video"; url: string } | null>(null);
  const [cleared, setCleared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.url); }, [picked]);

  const media = picked ?? (cleared ? null : (style?.media ?? null));

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await fn();
      toast(done);
      setConfirm(false);
      onOpenChange(false);
    } catch (e) {
      toast(e instanceof UserError ? `${picked?.file.name}: ${e.message}` : toAppError(e).message);
    } finally {
      setBusy(false);
    }
  }

  const submit = () =>
    run(async () => {
      const uploaded = picked ? await uploadOne(picked.file, picked.kind, picked.url) : cleared ? null : undefined;
      await save({ key: style?.key, name, shortName, body, facts, art, visible, media: uploaded });
    }, style ? "Style saved" : "Style added");

  function pick(file: File | undefined) {
    if (!file) return;
    const kind = fileKind(file);
    if (!kind) return void toast("Use JPEG, PNG, WebP, MP4, MOV or WebM.");
    setPicked({ file, kind, url: URL.createObjectURL(file) });
  }

  const setFact = (n: number, patch: Partial<{ label: string; value: string }>) =>
    setFacts((all) => all.map((f, i) => (i === n ? { ...f, ...patch } : f)));

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title={style ? "Edit style" : "New style"}
        footer={
          <Button variant="primary" block loading={busy} disabled={name.trim().length < 2} onClick={submit}>
            {style ? "Save" : "Add style"}
          </Button>
        }
      >
        <div className="flex flex-col gap-5">
          <FieldShell label="Picture">
            <div className="flex aspect-[4/3] max-h-[34dvh] items-center justify-center overflow-hidden rounded-md bg-hover">
              {!media ? (
                <LandingArt art={art} className="size-3/4" />
              ) : media.kind === "video" ? (
                <video key={media.url} src={media.url} poster={"thumbUrl" in media ? (media.thumbUrl ?? undefined) : undefined} controls muted playsInline className="size-full object-cover" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={media.url} alt="" className="size-full object-cover" />
              )}
            </div>
            <div className="mt-1 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => input.current?.click()}>
                <ImagePlus className="size-4" aria-hidden /> {media ? "Replace" : "Use a photo or video"}
              </Button>
              {media && (
                <Button size="sm" onClick={() => { setPicked(null); setCleared(true); }}>Use a line drawing</Button>
              )}
            </div>
            <input
              ref={input}
              type="file"
              hidden
              accept={[...GALLERY_IMAGE_TYPES, ...GALLERY_VIDEO_TYPES].join(",")}
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {!media && (
              <ArtPicker value={art} onChange={setArt} />
            )}
          </FieldShell>
          <Input label="Name" maxLength={60} placeholder="Fine line" value={name} onChange={(e) => setName(e.target.value)} />
          <Input
            label="Short name"
            optional
            maxLength={24}
            hint="Used on the booking form's style buttons."
            value={shortName}
            onChange={(e) => setShortName(e.target.value)}
          />
          <Textarea label="Description" rows={4} maxLength={600} value={body} onChange={(e) => setBody(e.target.value)} />
          <FieldShell label="Details" hint="Rows with a blank side aren't shown.">
            <div className="flex flex-col gap-2">
              {facts.map((f, n) => (
                <div key={n} className="flex items-center gap-2">
                  <Input aria-label={`Detail ${n + 1} label`} wrapperClassName="w-2/5" className="px-3" maxLength={30} placeholder="Label" value={f.label} onChange={(e) => setFact(n, { label: e.target.value })} />
                  <Input aria-label={`Detail ${n + 1} text`} wrapperClassName="min-w-0 flex-1" className="px-3" maxLength={80} placeholder="Text" value={f.value} onChange={(e) => setFact(n, { value: e.target.value })} />
                  <button
                    type="button"
                    aria-label={`Remove detail ${n + 1}`}
                    onClick={() => setFacts((all) => all.filter((_, i) => i !== n))}
                    className="tap shrink-0 rounded-md p-2 text-fg-2 hover:bg-hover"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </div>
              ))}
              {facts.length < MAX_STYLE_FACTS && (
                <Button size="sm" className="self-start" onClick={() => setFacts((all) => [...all, { label: "", value: "" }])}>
                  <Plus className="size-4" aria-hidden /> Add detail
                </Button>
              )}
            </div>
          </FieldShell>
          <FieldShell label="On the landing page">
            <Segmented
              label="On the landing page"
              value={visible ? "on" : "off"}
              onChange={(v) => setVisible(v === "on")}
              options={[{ value: "on", label: "Shown" }, { value: "off", label: "Hidden" }]}
            />
          </FieldShell>
          {style && (
            <button
              type="button"
              onClick={() => setConfirm(true)}
              className="tap inline-flex items-center gap-2 self-start text-label font-medium text-accent-fg hover:underline"
            >
              <Trash2 className="size-4" aria-hidden /> Delete style
            </button>
          )}
        </div>
      </Sheet>
      {style && (
        <ConfirmSheet
          open={confirm}
          onOpenChange={setConfirm}
          title={`Delete “${style.name}”?`}
          body="It comes off the Styles page and the booking form. To keep it for later, hide it instead."
          confirmLabel="Delete"
          loading={busy}
          onConfirm={() => run(() => remove({ key: style.key }), "Style deleted")}
        />
      )}
    </>
  );
}
