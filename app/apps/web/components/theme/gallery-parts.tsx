import { GALLERY_IMAGE_TYPES, GALLERY_VIDEO_TYPES } from "@drink/shared";
import type { PendingUpload } from "./use-gallery-upload";

export const GALLERY_ACCEPT = [...GALLERY_IMAGE_TYPES, ...GALLERY_VIDEO_TYPES].join(",");
export const GALLERY_GRID = "grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2 lg:grid-cols-5";

export function PendingTile({ u }: { u: PendingUpload }) {
  return (
    <div className="relative aspect-[4/5] overflow-hidden rounded-md bg-hover" role="status" aria-label={`Uploading, ${Math.round(u.progress * 100)}%`}>
      {u.kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={u.url} alt="" className="size-full object-cover opacity-50" />
      ) : (
        <video src={u.url} muted playsInline className="size-full object-cover opacity-50" />
      )}
      <span className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-black/40">
        <span className="block h-full rounded-full bg-white transition-[width]" style={{ width: `${u.progress * 100}%` }} />
      </span>
    </div>
  );
}
