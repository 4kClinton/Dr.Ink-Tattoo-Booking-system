import { LANDING_ART } from "@drink/shared";
import { cn } from "@/lib/cn";

/** One of the landing page's line drawings. */
export function LandingArt({ art, className }: { art: string; className?: string }) {
  return (
    <svg
      viewBox={LANDING_ART.find((a) => a.value === art)?.viewBox}
      className={cn("fill-none stroke-current", className)}
      strokeWidth={1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <use href={`/landing-art.svg#art-${art}`} />
    </svg>
  );
}

export function ArtPicker({ value, onChange }: { value: string; onChange: (art: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Line drawing" className="mt-1 grid grid-cols-5 gap-1.5">
      {LANDING_ART.map((a) => (
        <button
          key={a.value}
          type="button"
          role="radio"
          aria-checked={value === a.value}
          aria-label={a.label}
          title={a.label}
          onClick={() => onChange(a.value)}
          className={cn("aspect-square rounded-md border p-1.5", value === a.value ? "border-fg bg-hover" : "border-line hover:bg-hover")}
        >
          <LandingArt art={a.value} className="size-full" />
        </button>
      ))}
    </div>
  );
}
