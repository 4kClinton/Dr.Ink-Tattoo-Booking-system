"use client";
import { api } from "@drink/backend/api";
import type { Id } from "@drink/backend/dataModel";
import { formatDateShort } from "@drink/shared";
import { useMutation } from "convex/react";
import { Archive } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useCan } from "@/components/shell/viewer";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { toAppError } from "@/lib/errors";

/** Says a lead is in the archive, with the way to bring it back. */
export function ArchivedNotice({
  leadId,
  archivedAt,
  onRestored,
  className,
}: {
  leadId: string;
  archivedAt: number;
  onRestored?: () => void;
  className?: string;
}) {
  const restore = useMutation(api.leads.restore);
  const canEdit = useCan("clients.edit");
  const [busy, setBusy] = useState(false);

  async function doRestore() {
    setBusy(true);
    try {
      await restore({ leadId: leadId as Id<"leads"> });
      toast("Lead restored");
      onRestored?.();
    } catch (e) {
      toast(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn("flex items-center justify-between gap-3 rounded-lg border border-line bg-hover p-3", className)}>
      <p className="flex items-center gap-2 text-label text-fg-2">
        <Archive className="size-4 shrink-0" aria-hidden /> Archived {formatDateShort(archivedAt)}
      </p>
      {canEdit && (
        <Button size="sm" loading={busy} onClick={doRestore}>
          Restore
        </Button>
      )}
    </div>
  );
}
