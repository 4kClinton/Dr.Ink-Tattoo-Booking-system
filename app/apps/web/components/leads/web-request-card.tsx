"use client";
import { api } from "@drink/backend/api";
import { BOOKING_VENUE_LABEL, formatDateLong, formatTime24, LOCATION_LABEL, type Size } from "@drink/shared";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CalendarCheck, Globe } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useNewBooking } from "@/components/booking/new-booking-context";
import { useCan } from "@/components/shell/viewer";
import { Button } from "@/components/ui/button";
import { ConfirmSheet } from "@/components/ui/sheet";
import { toAppError } from "@/lib/errors";

type Lead = NonNullable<FunctionReturnType<typeof api.leads.get>>;

/** The landing page's original sizes → the studio's own size list. Sizes added later are left for you to pick. */
const SIZE_FOR: Record<string, Size> = {
  mini: "Mini Tattoo", small: "Small Tattoo", Realism: "Medium Tattoo", statement: "Large Tattoo",
};

/** What someone asked for on the website, with the way to confirm or decline it. */
export function WebRequestCard({ lead }: { lead: Lead }) {
  const web = lead.web!;
  const { open: openNewBooking } = useNewBooking();
  const setStatus = useMutation(api.leads.setStatus);
  const canBook = useCan("bookings.manage");
  const canEdit = useCan("clients.edit");
  const [declining, setDeclining] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = lead.status === "new" || lead.status === "contacted";

  async function change(status: "contacted" | "lost", done: string) {
    setBusy(true);
    try {
      await setStatus({ leadId: lead._id, status });
      setDeclining(false);
      toast(done);
    } catch (e) {
      toast(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  }

  const confirm = () =>
    openNewBooking({
      leadId: lead._id,
      clientId: lead.clientId ?? undefined,
      newClient: lead.clientId ? undefined : { fullName: lead.name ?? "", phone: lead.phone ?? "", instagram: lead.instagram ?? "" },
      startAt: web.startAt,
      durationMin: web.durationMin,
      location: web.location,
      venue: web.venue,
      placement: web.placement,
      size: SIZE_FOR[web.sizeKey],
      style: web.style,
      description: [web.pieceTitle && `Like “${web.pieceTitle}”`, web.idea].filter(Boolean).join(". ").slice(0, 500) || web.style || web.size,
      source: "website",
    });

  const rows: [string, string | undefined][] = [
    ["Placement", web.placement],
    ["Size", web.size],
    ["Style", web.style],
    ["Based on", web.pieceTitle],
    ["Price they saw", web.estimate],
  ];

  return (
    <section aria-label="Website booking" className="mb-6 rounded-lg border border-web bg-web-subtle p-4">
      <p className="flex items-center gap-1.5 text-label font-semibold text-web">
        <Globe className="size-4" aria-hidden /> Website booking{pending ? " · to confirm" : ""}
      </p>
      <div className="mt-2 flex items-start justify-between gap-4">
        <div>
          <p className="text-heading font-semibold tabular">{formatDateLong(web.startAt)}</p>
          <p className="text-fg-2 tabular">
            {formatTime24(web.startAt)}–{formatTime24(web.endAt)} · {LOCATION_LABEL[web.location]} · {BOOKING_VENUE_LABEL[web.venue]}
          </p>
        </div>
        {web.pieceUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={web.pieceUrl} alt={web.pieceTitle ?? "Chosen tattoo"} className="aspect-[4/5] w-20 shrink-0 rounded-md object-cover" />
        )}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {rows.map(([k, v]) => v && (
          <div key={k}>
            <dt className="text-caption text-fg-2">{k}</dt>
            <dd className="text-label font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      {web.idea && <p className="mt-4 text-label whitespace-pre-wrap">{web.idea}</p>}
      {pending && (
        <div className="mt-4 flex flex-wrap gap-2">
          {canBook && (
            <Button variant="primary" onClick={confirm}>
              <CalendarCheck className="size-4" aria-hidden /> Confirm booking
            </Button>
          )}
          {canEdit && lead.status === "new" && (
            <Button loading={busy} onClick={() => change("contacted", "Marked as contacted")}>Mark as contacted</Button>
          )}
          {canEdit && <Button onClick={() => setDeclining(true)}>Decline</Button>}
        </div>
      )}
      <ConfirmSheet
        open={declining}
        onOpenChange={setDeclining}
        title="Decline this request?"
        body="It comes off the calendar and the time opens up on the website again. They aren't texted, so let them know yourself. The lead is kept as Lost."
        confirmLabel="Decline"
        loading={busy}
        onConfirm={() => change("lost", "Request declined")}
      />
    </section>
  );
}
