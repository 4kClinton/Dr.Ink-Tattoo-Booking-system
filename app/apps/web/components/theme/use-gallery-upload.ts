"use client";
import { api } from "@drink/backend/api";
import type { Id } from "@drink/backend/dataModel";
import {
  GALLERY_IMAGE_TYPES, GALLERY_VIDEO_TYPES, MAX_GALLERY_VIDEO_BYTES,
} from "@drink/shared";
import { useMutation } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";
import { upload } from "@/components/booking/image-uploader";
import { toAppError } from "@/lib/errors";

const FULL_PX = 2000;
const THUMB_PX = 800;
const PARALLEL = 3;

export interface PendingUpload {
  key: string;
  url: string;
  kind: "image" | "video";
  progress: number;
}

export interface Uploaded {
  kind: "image" | "video";
  file: Id<"_storage">;
  thumb: Id<"_storage">;
  width: number;
  height: number;
}

export class UserError extends Error {}

/** Redraw as JPEG at `max` px. Going through a canvas also drops EXIF, so no GPS ends up on the public site. */
async function toJpeg(src: CanvasImageSource, w: number, h: number, max: number) {
  const k = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  canvas.getContext("2d")!.drawImage(src, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.84));
  if (!blob) throw new Error("encode");
  return { blob, width: canvas.width, height: canvas.height };
}

/** Poster frame + dimensions. Also proves the browser can play the file. */
function readVideo(url: string) {
  return new Promise<{ blob: Blob; width: number; height: number }>((resolve, reject) => {
    const el = document.createElement("video");
    const bad = () => {
      clearTimeout(timer);
      reject(new UserError("this video won't play in browsers. Export it as MP4 (H.264)."));
    };
    const timer = setTimeout(bad, 20_000);
    el.muted = true;
    el.playsInline = true;
    el.preload = "auto";
    el.onerror = bad;
    el.onloadeddata = () => {
      if (!el.videoWidth) return bad();
      el.currentTime = Math.min(0.5, (el.duration || 0) / 2);
    };
    el.onseeked = async () => {
      try {
        const { blob } = await toJpeg(el, el.videoWidth, el.videoHeight, THUMB_PX);
        clearTimeout(timer);
        resolve({ blob, width: el.videoWidth, height: el.videoHeight });
      } catch {
        bad();
      }
    };
    el.src = url;
  });
}

export const fileKind = (file: File): "image" | "video" | null =>
  GALLERY_IMAGE_TYPES.includes(file.type) ? "image" : GALLERY_VIDEO_TYPES.includes(file.type) ? "video" : null;

/** Prepare one photo or video for the public site and upload it. `url` is an object URL for `file`. */
async function uploadOne(
  file: File, kind: "image" | "video", url: string, genUrl: () => Promise<string>, onProgress: (n: number) => void = () => {},
): Promise<Uploaded> {
  const send = async (blob: Blob, cb: (n: number) => void = () => {}) => upload(await genUrl(), blob, cb);

  if (kind === "video") {
    if (file.size > MAX_GALLERY_VIDEO_BYTES) {
      throw new UserError(`videos can be up to ${MAX_GALLERY_VIDEO_BYTES / 1024 / 1024} MB. Trim or compress it first.`);
    }
    const poster = await readVideo(url);
    const thumb = await send(poster.blob);
    return { kind, file: await send(file, onProgress), thumb, width: poster.width, height: poster.height };
  }
  const bmp = await createImageBitmap(file).catch(() => {
    throw new UserError("couldn't open this photo.");
  });
  const full = await toJpeg(bmp, bmp.width, bmp.height, FULL_PX);
  const small = await toJpeg(bmp, bmp.width, bmp.height, THUMB_PX);
  bmp.close();
  const thumb = await send(small.blob);
  return { kind, file: await send(full.blob, onProgress), thumb, width: full.width, height: full.height };
}

/** Upload a single file without adding it to the gallery. */
export function useUploadOne() {
  const genUrl = useMutation(api.website.generateUploadUrl);
  return (file: File, kind: "image" | "video", url: string) => uploadOne(file, kind, url, genUrl);
}

export function useGalleryUpload() {
  const genUrl = useMutation(api.website.generateUploadUrl);
  const addItems = useMutation(api.website.addItems);
  const [pending, setPending] = useState<PendingUpload[]>([]);

  async function add(files: File[], categoryIds: Id<"galleryCategories">[], recent = false) {
    const jobs = files.flatMap((file, i) => {
      const kind = fileKind(file);
      if (!kind) {
        toast(`${file.name}: use JPEG, PNG, WebP, MP4, MOV or WebM.`);
        return [];
      }
      return [{ file, p: { key: `${Date.now()}-${i}`, url: URL.createObjectURL(file), kind, progress: 0 } as PendingUpload }];
    });
    if (!jobs.length) return;
    setPending((all) => [...jobs.map((j) => j.p), ...all]);

    const results: (Uploaded | null)[] = jobs.map(() => null);
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const n = next++;
        const { file, p } = jobs[n]!;
        try {
          results[n] = await uploadOne(file, p.kind, p.url, genUrl, (progress) =>
            setPending((all) => all.map((x) => (x.key === p.key ? { ...x, progress } : x))));
        } catch (e) {
          toast(`${file.name}: ${e instanceof UserError ? e.message : "couldn't upload. Try again."}`);
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));

    const items = results.filter((r): r is Uploaded => r !== null);
    try {
      if (items.length) {
        await addItems({ items, categoryIds, recent });
        toast(items.length === 1 ? "Added to your landing page" : `${items.length} pieces added to your landing page`);
      }
    } catch (e) {
      toast(toAppError(e).message);
    } finally {
      const keys = new Set(jobs.map((j) => j.p.key));
      setPending((all) => all.filter((x) => !keys.has(x.key)));
      jobs.forEach((j) => URL.revokeObjectURL(j.p.url));
    }
  }

  return { add, pending };
}
