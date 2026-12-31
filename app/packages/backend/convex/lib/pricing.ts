import { PRICING_TEMPLATE } from "@drink/shared";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export type PricingPage = Omit<Doc<"sitePricing">, "_id" | "_creationTime">;

/** The studio's Pricing page, or the original until it's edited. */
export async function getPricing(ctx: QueryCtx): Promise<{ doc: Doc<"sitePricing"> | null; page: PricingPage }> {
  const doc = await ctx.db.query("sitePricing").first();
  if (!doc) return { doc, page: PRICING_TEMPLATE };
  const { visible, eyebrow, title, lead, note, tiers } = doc;
  return { doc, page: { visible, eyebrow, title, lead, note, tiers } };
}
