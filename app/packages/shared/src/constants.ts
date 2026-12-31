export const TIME_ZONE = "Africa/Nairobi";

export const LOCATIONS = ["nairobi", "kericho", "watamu", "other"] as const;
export type Location = (typeof LOCATIONS)[number];
export const LOCATION_LABEL: Record<Location, string> = {
  nairobi: "Nairobi",
  kericho: "Kericho",
  watamu: "Watamu",
  other: "Other",
};

export const BOOKING_STATUSES = ["confirmed", "completed", "no_show", "cancelled"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Expense categories for a tattoo studio (R-7). Stored by `value`; `label` is for display. */
export const EXPENSE_CATEGORIES = [
  { value: "supplies", label: "Supplies (ink, needles, cartridges)" },
  { value: "equipment", label: "Equipment" },
  { value: "rent", label: "Rent" },
  { value: "utilities", label: "Utilities (power, water, internet)" },
  { value: "marketing", label: "Marketing & ads" },
  { value: "wages", label: "Wages & salaries" },
  { value: "travel", label: "Travel & tour" },
  { value: "session", label: "Session (transport, food)" },
  { value: "licenses", label: "Licenses & permits" },
  { value: "insurance", label: "Insurance" },
  { value: "software", label: "Software & subscriptions" },
  { value: "maintenance", label: "Repairs & maintenance" },
  { value: "other", label: "Other" },
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]["value"];
export const EXPENSE_CATEGORY_VALUES = EXPENSE_CATEGORIES.map((c) => c.value) as [ExpenseCategory, ...ExpenseCategory[]];
export const EXPENSE_CATEGORY_LABEL = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.value, c.label])) as Record<ExpenseCategory, string>;

/** Leads pipeline (pre-client). A lead becomes a client when they book or pay. */
export const LEAD_STATUSES = ["new", "contacted", "converted", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  converted: "Converted",
  lost: "Lost",
};
/** Leads not converted within this many days move to the archive (see leads.archiveStale). */
export const LEAD_ARCHIVE_DAYS = 30;

/**
 * Add-ons / options a lead or booking can carry (red ink, numbing cream, etc.). Tags only —
 * they're tracked for records and reporting but don't change the price. Add a row to offer a
 * new option; nothing else needs to change.
 */
export const BOOKING_EXTRAS = [
  { value: "numbing_cream", label: "Numbing cream" },
  { value: "red_ink", label: "Red ink" },
  { value: "white_ink", label: "White ink" },
  { value: "uv_ink", label: "UV ink" },
  { value: "colour", label: "Colour work" },
  { value: "cover_up", label: "Cover-up" },
  { value: "touch_up", label: "Touch-up" },
  { value: "custom_design", label: "Custom design" },
  { value: "rush", label: "Rush / same-day" },
] as const;
export type BookingExtra = (typeof BOOKING_EXTRAS)[number]["value"];
export const BOOKING_EXTRA_VALUES = BOOKING_EXTRAS.map((e) => e.value) as [BookingExtra, ...BookingExtra[]];
export const BOOKING_EXTRA_LABEL = Object.fromEntries(BOOKING_EXTRAS.map((e) => [e.value, e.label])) as Record<string, string>;

/** Hard cap on tattoos recorded against one booking (clients sometimes add more mid-session). */
export const MAX_TATTOOS_PER_BOOKING = 50;

/** Where a session happens: at the studio, or a house call (the artist travels to the client). */
export const BOOKING_VENUES = [
  { value: "studio", label: "Studio" },
  { value: "house_call", label: "House call" },
] as const;
export type BookingVenue = (typeof BOOKING_VENUES)[number]["value"];
export const BOOKING_VENUE_VALUES = BOOKING_VENUES.map((v) => v.value) as [BookingVenue, ...BookingVenue[]];
export const BOOKING_VENUE_LABEL = Object.fromEntries(BOOKING_VENUES.map((v) => [v.value, v.label])) as Record<string, string>;

export const SOURCES = [
  { value: "website", label: "Website" },
  { value: "ig_ad", label: "IG ad" },
  { value :"influencer" , label : "Influencer" },
  { value: "tiktok", label: "TikTok" },
  { value: "ugc", label: "UGC" },
  { value: "referral", label: "Referral" },
  { value: "repeat", label: "Repeat" },
  { value: "walk_in", label: "Walk-in" },
  { value: "other", label: "Other" },
] as const;
export type Source = (typeof SOURCES)[number]["value"];

export const PLACEMENT_CHIPS = [
  "Forearm", "Upper arm", "Chest", "Back","Waist", "Ribs", "Thigh", "Calf", "Hand", "Neck",
] as const;

export const STYLE_CHIPS = [
  "Fine line", "Blackwork", "Realism", "Script", "Traditional", "Tribal", "Geometric", "Portrait",
] as const;

export const SIZES = [
  "Mini Tattoo", "Small Tattoo", "Medium Tattoo", "Large Tattoo",
  "Half Sleeve Leg", "Half Sleeve Arm", "Leg Sleeve", "Arm Sleeve", "Full Chest", "Full Back",
] as const;
export type Size = (typeof SIZES)[number];

export const COLOURS = ["black_grey", "colour"] as const;
export type Colour = (typeof COLOURS)[number];
export const COLOUR_LABEL: Record<Colour, string> = { black_grey: "Black & grey", colour: "Colour" };

export const DURATION_CHIPS_MIN = [60, 120, 180, 240, 360] as const;

/** Health declaration questions on the consent form (L-3). */
export const HEALTH_QUESTIONS = [
  { key: "bloodDisorder", label: "Do you have a blood disorder or take blood thinners?" },
  { key: "skinCondition", label: "Do you have a skin condition where you're getting tattooed?" },
  { key: "allergies", label: "Any allergies (latex, inks, ointments)?" },
  { key: "diabetesHeart", label: "Diabetes, epilepsy or a heart condition?" },
  { key: "pregnant", label: "Are you pregnant or breastfeeding?" },
  { key: "alcoholDrugs", label: "Have you had alcohol or drugs in the last 24 hours?" },
] as const;
export type HealthKey = (typeof HEALTH_QUESTIONS)[number]["key"];

export const MAX_IMAGES_PER_TATTOO = 10;
export const MAX_IMAGES_PER_LEAD = 6;
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"];

/* ---- Landing page gallery (Theme → Work) ---- */

/** How a category is laid out on the landing page's Work page. */
export const GALLERY_LAYOUTS = [
  { value: "masonry", label: "Pins", hint: "Pinterest style: mixed heights, nothing cropped." },
  { value: "grid", label: "Grid", hint: "Instagram profile style: tight, even 4:5 tiles." },
  { value: "reel", label: "Reel", hint: "Tall 9:16 cards in a sideways strip. Good for videos." },
] as const;
export type GalleryLayout = (typeof GALLERY_LAYOUTS)[number]["value"];

export const STARTER_GALLERY_CATEGORIES: { name: string; layout: GalleryLayout }[] = [
  { name: "Mini tattoos", layout: "grid" },
  { name: "Small tattoos", layout: "masonry" },
  { name: "Realism tattoos", layout: "masonry" },
];

export const MAX_GALLERY_ITEMS = 300;
export const MAX_GALLERY_CATEGORIES = 20;
/** No HEIC: this is a public page and only Safari can display it. */
export const GALLERY_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const GALLERY_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
export const MAX_GALLERY_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_GALLERY_VIDEO_BYTES = 50 * 1024 * 1024;

/* ---- Landing page Styles (Theme → Styles) ---- */

/** Line drawings that ship with the landing page. `value` is its `#art-…` symbol, also in apps/web/public/landing-art.svg. */
export const LANDING_ART = [
  { value: "peony", label: "Peony stem", viewBox: "0 0 260 720" },
  { value: "rose", label: "Garden rose", viewBox: "0 0 240 300" },
  { value: "amani", label: "Amani", viewBox: "0 0 240 150" },
  { value: "butterfly", label: "Butterfly", viewBox: "0 0 240 200" },
  { value: "hills", label: "Kericho hills", viewBox: "0 0 240 240" },
  { value: "mandala", label: "Mandala", viewBox: "0 0 240 240" },
  { value: "moon", label: "Moon and stars", viewBox: "0 0 240 240" },
  { value: "acacia", label: "Acacia sunset", viewBox: "0 0 240 240" },
  { value: "tea", label: "Two leaves and a bud", viewBox: "0 0 200 260" },
  { value: "eye", label: "Open eye", viewBox: "0 0 240 200" },
  { value: "dagger", label: "Dagger", viewBox: "0 0 160 320" },
  { value: "lotus", label: "Lotus", viewBox: "0 0 240 200" },
  { value: "mama", label: "Mama", viewBox: "0 0 240 150" },
  { value: "heartbeat", label: "Heartbeat", viewBox: "0 0 240 140" },
  { value: "sparkles", label: "Three sparkles", viewBox: "0 0 200 200" },
] as const;

/** "Recent work" on the home page as designed: line drawings, by LANDING_ART value. */
export const RECENT_WORK_TEMPLATE = {
  eyebrow: "Portfolio",
  title: "Recent work.",
  keys: ["peony", "rose", "amani", "butterfly", "hills", "mandala", "moon", "acacia"] as string[],
};
export const MAX_RECENT_WORK = 24;

export interface SiteStyle {
  key: string; // stable id: page anchor, booking form value
  name: string;
  shortName: string; // booking form chip, "See … work" link
  body: string;
  facts: { label: string; value: string }[];
  art: string; // a LANDING_ART value, shown when there is no photo or video
  visible: boolean;
}

/** The Styles page as designed. Used until the studio edits it, and by "Restore original". */
export const STYLES_PAGE_TEMPLATE: { eyebrow: string; title: string; lead: string; styles: SiteStyle[] } = {
  eyebrow: "Styles",
  title: "Styles.",
  lead: "Every design is drawn for you, never traced off the internet. Here's what to expect from each style.",
  styles: [
    {
      key: "fine", name: "Fine line", shortName: "Fine line", art: "moon", visible: true,
      body: "Thin, precise linework done mostly with a single needle. Good spacing between lines keeps the design readable as your skin ages.",
      facts: [
        { label: "Typical size", value: "4–15 cm" },
        { label: "Session time", value: "1–3 hours" },
        { label: "Needles", value: "1RL, 3RL" },
        { label: "Best on", value: "Forearm, inner arm, collarbone" },
      ],
    },
    {
      key: "floral", name: "Floral and botanical", shortName: "Floral", art: "rose", visible: true,
      body: "Stems, leaves and blooms drawn to follow the curve of your spine, ribs or arm. Peonies, roses, wildflowers and tea leaves.",
      facts: [
        { label: "Typical size", value: "8–30 cm" },
        { label: "Session time", value: "2–5 hours" },
        { label: "Needles", value: "3RL, 5RL" },
        { label: "Best on", value: "Spine, forearm, shoulder blade" },
      ],
    },
    {
      key: "script", name: "Script and lettering", shortName: "Script", art: "amani", visible: true,
      body: "Names, dates and words in lettering drawn by hand, sized so the letters stay open as they heal.",
      facts: [
        { label: "Typical size", value: "3–12 cm" },
        { label: "Session time", value: "30 min–1.5 hours" },
        { label: "Needles", value: "1RL, 3RL" },
        { label: "Best on", value: "Inner arm, collarbone, ribs" },
      ],
    },
    {
      key: "micro", name: "Micro and minimal", shortName: "Micro", art: "sparkles", visible: true,
      body: "Small symbols with clean edges. Quick to do and easy to place where clothes can cover them.",
      facts: [
        { label: "Typical size", value: "1–5 cm" },
        { label: "Session time", value: "20–60 min" },
        { label: "Needles", value: "1RL" },
        { label: "Best on", value: "Wrist, ankle, finger, behind the ear" },
      ],
    },
    {
      key: "ornamental", name: "Ornamental", shortName: "Ornamental", art: "mandala", visible: true,
      body: "Mandalas, dotwork and symmetrical pieces built from geometry. Dot shading adds depth without heavy black.",
      facts: [
        { label: "Typical size", value: "8–25 cm" },
        { label: "Session time", value: "2–5 hours" },
        { label: "Needles", value: "3RL, 5RL" },
        { label: "Best on", value: "Upper back, sternum, thigh" },
      ],
    },
    {
      key: "local", name: "Local landscapes", shortName: "Landscapes", art: "hills", visible: true,
      body: "Tea rows, acacias, hills and sunsets from home, framed in clean circles and lines.",
      facts: [
        { label: "Typical size", value: "6–15 cm" },
        { label: "Session time", value: "1.5–3 hours" },
        { label: "Needles", value: "1RL, 3RL" },
        { label: "Best on", value: "Calf, forearm, shoulder blade" },
      ],
    },
  ],
};

export const MAX_SITE_STYLES = 20;
export const MAX_STYLE_FACTS = 6;

/* ---- Landing page Pricing (Theme → Pricing) ---- */

export interface PriceTier {
  key: string; // stable id: booking form value
  name: string;
  badge: string;
  minKes: number;
  maxKes?: number; // unset = "From KES …"
  priceNote: string; // after the price, e.g. "per session"
  size: string;
  session: string; // session length as visitors read it
  durationMin: number; // time held on the calendar for a website booking
  goodFor: string;
  hint: string;
  art: string; // a LANDING_ART value
  featured: boolean;
  visible: boolean;
}

/** The Pricing page as designed. Used until the studio edits it, and by "Restore original". */
export const PRICING_TEMPLATE: { visible: boolean; eyebrow: string; title: string; lead: string; note: string; tiers: PriceTier[] } = {
  visible: true,
  eyebrow: "Pricing",
  title: "Pricing.",
  lead: "Clear prices before you book. The price we confirm is the price you pay.",
  note: "Prices are for black fine-line work. We confirm your final price with you before the session. House calls add a travel fee based on your area.",
  tiers: [
    {
      key: "mini", name: "Mini", badge: "", art: "sparkles", featured: false, visible: true,
      minKes: 3000, maxKes: 5000, priceNote: "",
      size: "Up to 5 cm", session: "30–60 min", durationMin: 60,
      goodFor: "Wrist, ankle, finger, behind the ear",
      hint: "Up to 5 cm, about the size of a matchbox.",
    },
    {
      key: "small", name: "Small", badge: "", art: "butterfly", featured: false, visible: true,
      minKes: 5000, maxKes: 7000, priceNote: "",
      size: "5–10 cm", session: "1–2 hours", durationMin: 120,
      goodFor: "Collarbone, inner arm, nape",
      hint: "5–10 cm, about the size of a bank card.",
    },
    {
      key: "Realism", name: "Realism", badge: "Our speciality", art: "rose", featured: true, visible: true,
      minKes: 7000, maxKes: 10000, priceNote: "",
      size: "10–20 cm", session: "2–4 hours", durationMin: 240,
      goodFor: "Forearm, spine, shoulder blade",
      hint: "10–20 cm, about the length of your hand.",
    },
    {
      key: "statement", name: "Statement", badge: "", art: "peony", featured: false, visible: true,
      minKes: 12000, priceNote: "per session",
      size: "Over 20 cm", session: "Full day or several sessions", durationMin: 480,
      goodFor: "Back, ribs, thigh, half sleeve",
      hint: "Over 20 cm, or a piece that needs more than one session.",
    },
  ],
};

export const MAX_PRICE_TIERS = 8;

/* ---- Bookings made on the landing page ---- */

/** Where a visitor can ask to be tattooed. Kericho and Watamu are only offered during tour weeks. */
export const WEB_PLACES = ["studio", "kericho", "watamu", "house"] as const;
export type WebPlace = (typeof WEB_PLACES)[number];
export const WEB_BOOKING_DAYS = 75; // how far ahead the landing page calendar goes
export const MAX_WEB_BOOKING_IMAGES = 4;

/**
 * Fonts the studio can pick from Settings → Appearance. `family` is the exact
 * Google Fonts name; `weights` is the css2 axis spec used to build the stylesheet
 * URL; `stack` is what gets written to the --font-sans / --font-display CSS vars.
 * Add a row here (name + weights + fallback stack) to offer a new face — no other
 * code change is needed, and nothing has to be redeployed to switch between them.
 */
export const FONT_OPTIONS = [
  // Body-friendly sans
  { family: "DM Sans", category: "sans", weights: "opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700", stack: "'DM Sans', system-ui, sans-serif" },
  { family: "Inter", category: "sans", weights: "wght@400;500;600;700", stack: "'Inter', system-ui, sans-serif" },
  { family: "Open Sans", category: "sans", weights: "wght@400;500;600;700", stack: "'Open Sans', system-ui, sans-serif" },
  { family: "Work Sans", category: "sans", weights: "wght@400;500;600;700", stack: "'Work Sans', system-ui, sans-serif" },
  { family: "Poppins", category: "sans", weights: "wght@400;500;600;700", stack: "'Poppins', system-ui, sans-serif" },
  { family: "Space Grotesk", category: "sans", weights: "wght@400;500;600;700", stack: "'Space Grotesk', system-ui, sans-serif" },
  // Display / heading serifs
  { family: "Cormorant Garamond", category: "serif", weights: "wght@300;400;500;600", stack: "'Cormorant Garamond', Georgia, serif" },
  { family: "Playfair Display", category: "serif", weights: "wght@400;500;600;700", stack: "'Playfair Display', Georgia, serif" },
  { family: "Lora", category: "serif", weights: "wght@400;500;600;700", stack: "'Lora', Georgia, serif" },
  { family: "EB Garamond", category: "serif", weights: "wght@400;500;600;700", stack: "'EB Garamond', Georgia, serif" },
] as const;

export type FontFamily = (typeof FONT_OPTIONS)[number]["family"];
export const FONT_FAMILIES = FONT_OPTIONS.map((f) => f.family) as FontFamily[];

export const DEFAULT_SETTINGS = {
  depositPercent: 20,
  rescheduleLimit: 1,
  reminderHourDayBefore: 18,
  artistDigestHour: 8,
  quietHoursStart: 21,
  quietHoursEnd: 7,
  businessWhatsapp: "254700000000",
  bodyFont: "DM Sans",
  headingFont: "Cormorant Garamond",
} as const;

export const DAY_MS = 24 * 60 * 60 * 1000;
export const MINUTE_MS = 60 * 1000;
