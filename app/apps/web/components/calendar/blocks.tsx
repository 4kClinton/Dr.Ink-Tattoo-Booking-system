import type { api } from "@drink/backend/api";
import { BOOKING_VENUE_LABEL, formatTime24, LOCATION_LABEL } from "@drink/shared";
import type { FunctionReturnType } from "convex/server";
import { CheckCircle2, Globe, UserX, XCircle } from "lucide-react";
import Link from "next/link";
import type { BookingSummary } from "@/components/booking/session-row";
import { cn } from "@/lib/cn";

/** 3px left bar coloured by location: Nairobi = --text, tour towns = --text-2 dashed, other = --text-3. */
export function locationBar(loc: string) {
  return loc === "nairobi" ? "border-l-fg" : loc === "kericho" || loc === "watamu" ? "border-l-fg-2 border-dashed" : "border-l-fg-3";
}

export type WebRequest = FunctionReturnType<typeof api.leads.webRange>[number];

/** Booked on the landing page and not confirmed yet. Always blue, with a globe so it isn't colour alone. */
export function WebBlock({ r, compact }: { r: WebRequest; compact?: boolean }) {
  return (
    <Link
      href={`/leads/${r._id}`}
      onClick={(e) => e.stopPropagation()}
      className="pop-in block h-full overflow-hidden rounded-sm border border-web border-l-[3px] bg-web-subtle px-2 py-1 text-caption text-web hover:brightness-95"
    >
      <span className="flex items-center gap-1 font-semibold">
        <Globe className="size-3 shrink-0" aria-label="Website booking" />
        <span className="truncate">{r.name}</span>
      </span>
      {!compact && (
        <>
          <span className="block truncate tabular">
            {formatTime24(r.startAt)}–{formatTime24(r.endAt)}
          </span>
          <span className="block truncate">{r.summary}</span>
        </>
      )}
    </Link>
  );
}

export function WebRow({ r }: { r: WebRequest }) {
  return (
    <Link href={`/leads/${r._id}`} className="my-1.5 block rounded-md border border-web border-l-[3px] bg-web-subtle px-3 py-2.5 text-web hover:brightness-95">
      <p className="text-label tabular">
        {formatTime24(r.startAt)} – {formatTime24(r.endAt)} · {r.venue === "house_call" ? BOOKING_VENUE_LABEL.house_call : LOCATION_LABEL[r.location]}
      </p>
      <p className="flex items-center gap-1.5 font-semibold">
        <Globe className="size-4 shrink-0" aria-hidden /> {r.name}
      </p>
      <p className="truncate text-label">{r.summary}</p>
      <p className="mt-1 text-caption font-medium">Website booking · to confirm</p>
    </Link>
  );
}

export function SessionBlock({ s, compact, style }: { s: BookingSummary; compact?: boolean; style?: React.CSSProperties }) {
  return (
    <Link
      href={`/bookings/${s._id}`}
      style={style}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        "pop-in block overflow-hidden rounded-sm border border-line border-l-[3px] bg-surface px-2 py-1 text-caption hover:bg-hover",
        locationBar(s.location),
        s.status === "completed" && "opacity-60",
        s.status === "cancelled" && "text-fg-3 line-through opacity-60",
      )}
    >
      <span className="flex items-center gap-1 font-semibold text-fg">
        {s.status === "completed" && <CheckCircle2 className="size-3 shrink-0 text-success" aria-label="Completed" />}
        {s.status === "no_show" && <UserX className="size-3 shrink-0 text-warning" aria-label="No-show" />}
        {s.status === "cancelled" && <XCircle className="size-3 shrink-0" aria-label="Cancelled" />}
        <span className="truncate">{s.clientName}</span>
      </span>
      {!compact && (
        <span className="block truncate text-fg-2 tabular">
          {formatTime24(s.startAt)}–{formatTime24(s.endAt)}
        </span>
      )}
    </Link>
  );
}
