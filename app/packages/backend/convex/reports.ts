import {
  addDaysEAT, BOOKING_VENUES, dateKeyEAT, EXPENSE_CATEGORY_LABEL, type ExpenseCategory,
  LOCATION_LABEL, SOURCES, startOfDayEAT, toEAT,
} from "@drink/shared";
import { v } from "convex/values";
import { query } from "./_generated/server";
import { requirePermission } from "./lib/auth";

/** R-3/R-4/R-5 — artist only. Period is [from, to) in epoch ms. */
export const summary = query({
  args: { from: v.number(), to: v.number() },
  handler: async (ctx, { from, to }) => {
    await requirePermission(ctx, "reports.view");
    const payments = await ctx.db
      .query("payments")
      .withIndex("by_paid_at", (q) => q.gte("paidAt", from).lt("paidAt", to))
      .collect();
    const bookings = await ctx.db
      .query("bookings")
      .withIndex("by_start", (q) => q.gte("startAt", from).lt("startAt", to))
      .collect();
    const expenses = await ctx.db
      .query("expenses")
      .withIndex("by_incurred_at", (q) => q.gte("incurredAt", from).lt("incurredAt", to))
      .collect();

    const deposits = payments.filter((p) => p.type === "deposit").reduce((s, p) => s + p.amountKes, 0);
    const balances = payments.filter((p) => p.type === "balance").reduce((s, p) => s + p.amountKes, 0);
    const reversals = payments.filter((p) => p.type === "reversal").reduce((s, p) => s + p.amountKes, 0);
    const collected = deposits + balances + reversals;

    const confirmed = bookings.filter((b) => b.status === "confirmed");
    const completed = bookings.filter((b) => b.status === "completed");
    const noShows = bookings.filter((b) => b.status === "no_show");
    const cancelled = bookings.filter((b) => b.status === "cancelled");
    const outstanding = confirmed.reduce((s, b) => s + Math.max(0, b.finalPriceKes - b.paidTotalKes), 0);
    const attended = completed.length + noShows.length;
    const retained = [...noShows, ...cancelled]
      .filter((b) => b.depositOutcome === "forfeited")
      .reduce((s, b) => s + Math.min(b.paidTotalKes, b.depositRequiredKes), 0);

    // Weekly series (Mon-start weeks overlapping the period)
    const weeks: { weekStart: number; label: string; deposits: number; balances: number }[] = [];
    const firstWd = toEAT(from).weekday;
    let ws = addDaysEAT(startOfDayEAT(from), -((firstWd + 6) % 7));
    while (ws < to && weeks.length < 60) {
      const we = addDaysEAT(ws, 7);
      const inWeek = payments.filter((p) => p.paidAt >= ws && p.paidAt < we);
      weeks.push({
        weekStart: ws,
        label: dateKeyEAT(ws),
        deposits: inWeek.filter((p) => p.type === "deposit").reduce((s, p) => s + p.amountKes, 0),
        balances: inWeek.filter((p) => p.type !== "deposit").reduce((s, p) => s + p.amountKes, 0),
      });
      ws = we;
    }

    const live = bookings.filter((b) => b.status !== "cancelled");
    const byLocation = Object.entries(LOCATION_LABEL).map(([key, label]) => {
      const rows = live.filter((b) => b.location === key);
      return { key, label, sessions: rows.length, valueKes: rows.reduce((s, b) => s + b.finalPriceKes, 0) };
    });
    const bySource = [...SOURCES.map((s) => ({ key: s.value as string, label: s.label as string })), { key: "", label: "Not set" }]
      .map(({ key, label }) => {
        const rows = live.filter((b) => (b.source ?? "") === key);
        return { key, label, sessions: rows.length, valueKes: rows.reduce((s, b) => s + b.finalPriceKes, 0) };
      })
      .filter((r) => r.sessions > 0);
    // Studio vs house call. Bookings with no venue set are counted as studio.
    const byVenue = BOOKING_VENUES.map(({ value, label }) => {
      const rows = live.filter((b) => (b.venue ?? "studio") === value);
      return { key: value as string, label, sessions: rows.length, valueKes: rows.reduce((s, b) => s + b.finalPriceKes, 0) };
    }).filter((r) => r.sessions > 0);

    // Profitability (cash basis): revenue collected this period minus expenses incurred this period.
    const expensesTotal = expenses.reduce((s, e) => s + e.amountKes, 0);
    const expensesByCategory = Object.entries(
      expenses.reduce<Record<string, number>>((acc, e) => {
        acc[e.category] = (acc[e.category] ?? 0) + e.amountKes;
        return acc;
      }, {}),
    )
      .map(([key, amountKes]) => ({ key, label: EXPENSE_CATEGORY_LABEL[key as ExpenseCategory] ?? key, amountKes }))
      .sort((a, b) => b.amountKes - a.amountKes);
    const netProfit = collected - expensesTotal;
    const profitMargin = collected > 0 ? netProfit / collected : 0;

    // Per-session economics over completed sessions in the period.
    const completedValue = completed.reduce((s, b) => s + b.finalPriceKes, 0);
    const completedMinutes = completed.reduce((s, b) => s + b.durationMin, 0);
    const avgOrderValue = completed.length ? Math.round(completedValue / completed.length) : 0;
    const revenuePerHour = completedMinutes ? Math.round(completedValue / (completedMinutes / 60)) : 0;
    // Per-tattoo economics. A booking with no count set is one tattoo. Avg = total revenue ÷ tattoos.
    const tattoosDone = completed.reduce((s, b) => s + (b.tattooCount ?? 1), 0);
    const avgPricePerTattoo = tattoosDone ? Math.round(completedValue / tattoosDone) : 0;

    // New clients = client records created within the period.
    const allClients = await ctx.db.query("clients").collect();
    const newClients = allClients.filter((c) => !c.archived && c._creationTime >= from && c._creationTime < to).length;

    // Leads value = what the open pipeline (new + contacted leads) is worth — sum of their quoted
    // prices. A current snapshot, not period-scoped (converted, lost and archived leads are excluded).
    const openLeads = (await ctx.db.query("leads").collect()).filter(
      (l) => !l.archivedAt && (l.status === "new" || l.status === "contacted"),
    );
    const leadsValue = openLeads.reduce((s, l) => s + (l.price ?? 0), 0);
    const leadsCount = openLeads.length;

    return {
      collected,
      deposits,
      balances,
      reversals,
      outstanding,
      expensesTotal,
      expensesByCategory,
      netProfit,
      profitMargin,
      avgOrderValue,
      revenuePerHour,
      tattoosDone,
      avgPricePerTattoo,
      leadsValue,
      leadsCount,
      newClients,
      sessionsCompleted: completed.length,
      sessionsBooked: live.length,
      noShowRate: attended ? noShows.length / attended : 0,
      noShows: noShows.length,
      cancellations: cancelled.length,
      cancellationRate: bookings.length ? cancelled.length / bookings.length : 0,
      depositsRetained: retained,
      weeks,
      byLocation,
      bySource,
      byVenue,
    };
  },
});

/**
 * The rows behind the summary tiles for [from, to): every session (whose tattoo, for how much),
 * every payment, every expense, new clients and the open leads pipeline. Drives /reports/[metric].
 */
export const details = query({
  args: { from: v.number(), to: v.number() },
  handler: async (ctx, { from, to }) => {
    await requirePermission(ctx, "reports.view");
    const bookings = await ctx.db
      .query("bookings")
      .withIndex("by_start", (q) => q.gte("startAt", from).lt("startAt", to))
      .collect();
    const payments = await ctx.db
      .query("payments")
      .withIndex("by_paid_at", (q) => q.gte("paidAt", from).lt("paidAt", to))
      .collect();
    const expenses = await ctx.db
      .query("expenses")
      .withIndex("by_incurred_at", (q) => q.gte("incurredAt", from).lt("incurredAt", to))
      .collect();

    // Expenses linked to a session show whose session they were for.
    const expenseBookingIds = [...new Set(expenses.flatMap((e) => (e.bookingId ? [e.bookingId] : [])))];
    const expenseBookings = await Promise.all(expenseBookingIds.map((id) => ctx.db.get(id)));
    const clientIdByBooking = new Map(
      [...bookings, ...expenseBookings.flatMap((b) => (b ? [b] : []))].map((b) => [b._id, b.clientId] as const),
    );

    const clientIds = [...new Set([...bookings.map((b) => b.clientId), ...payments.map((p) => p.clientId), ...clientIdByBooking.values()])];
    const clients = await Promise.all(clientIds.map((id) => ctx.db.get(id)));
    const clientName = new Map(clients.flatMap((c) => (c ? [[c._id, c.fullName] as const] : [])));

    const allClients = await ctx.db.query("clients").collect();
    const newClients = allClients
      .filter((c) => !c.archived && c._creationTime >= from && c._creationTime < to)
      .sort((a, b) => b._creationTime - a._creationTime)
      .map((c) => ({ _id: c._id, fullName: c.fullName, phone: c.phone, createdAt: c._creationTime }));

    const openLeads = (await ctx.db.query("leads").collect())
      .filter((l) => !l.archivedAt && (l.status === "new" || l.status === "contacted"))
      .sort((a, b) => (b.price ?? 0) - (a.price ?? 0))
      .map((l) => ({ _id: l._id, name: l.name ?? l.instagram ?? l.phone ?? "Unnamed lead", status: l.status, price: l.price ?? 0, createdAt: l._creationTime }));

    return {
      sessions: bookings
        .sort((a, b) => b.startAt - a.startAt)
        .map((b) => ({
          _id: b._id,
          clientId: b.clientId,
          clientName: clientName.get(b.clientId) ?? "Unknown client",
          startAt: b.startAt,
          durationMin: b.durationMin,
          status: b.status,
          venue: b.venue ?? "studio",
          location: b.location,
          tattooCount: b.tattooCount ?? 1,
          finalPriceKes: b.finalPriceKes,
          paidTotalKes: b.paidTotalKes,
          balanceKes: Math.max(0, b.finalPriceKes - b.paidTotalKes),
          depositOutcome: b.depositOutcome ?? null,
        })),
      payments: payments
        .sort((a, b) => b.paidAt - a.paidAt)
        .map((p) => ({
          _id: p._id,
          clientId: p.clientId,
          clientName: clientName.get(p.clientId) ?? "Unknown client",
          bookingId: p.bookingId ?? null,
          type: p.type,
          method: p.method,
          amountKes: p.amountKes,
          mpesaCode: p.mpesaCode ?? null,
          paidAt: p.paidAt,
        })),
      expenses: expenses
        .sort((a, b) => b.incurredAt - a.incurredAt)
        .map((e) => {
          const cid = e.bookingId ? clientIdByBooking.get(e.bookingId) : undefined;
          return {
            _id: e._id,
            category: e.category,
            categoryLabel: EXPENSE_CATEGORY_LABEL[e.category as ExpenseCategory] ?? e.category,
            amountKes: e.amountKes,
            incurredAt: e.incurredAt,
            vendor: e.vendor ?? null,
            note: e.note ?? null,
            method: e.method ?? null,
            bookingId: e.bookingId ?? null,
            linkedClient: cid ? clientName.get(cid) ?? null : null,
          };
        }),
      newClients,
      openLeads,
    };
  },
});

/**
 * Lifetime (all-time) client economics — independent of the period selector.
 * LTV = average revenue collected per paying client; plus repeat rate and avg sessions per client.
 */
export const lifetime = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "reports.view");
    const payments = await ctx.db.query("payments").withIndex("by_paid_at").collect();
    const completed = await ctx.db
      .query("bookings")
      .withIndex("by_status_start", (q) => q.eq("status", "completed"))
      .collect();

    const collectedAllTime = payments.reduce((s, p) => s + p.amountKes, 0);
    const payingClients = new Set(payments.filter((p) => p.amountKes > 0).map((p) => String(p.clientId)));

    const sessionsByClient = new Map<string, number>();
    for (const b of completed) {
      const k = String(b.clientId);
      sessionsByClient.set(k, (sessionsByClient.get(k) ?? 0) + 1);
    }
    const clientsWithSession = sessionsByClient.size;
    const repeatClients = [...sessionsByClient.values()].filter((n) => n >= 2).length;

    // Returning clients captured through leads — existing clients linked to a lead (prospects for
    // more work). Frequency = how many lead touches we log per returning client on average.
    const leads = await ctx.db.query("leads").collect();
    const linkedLeads = leads.filter((l) => l.clientId);
    const touchesByClient = new Map<string, number>();
    for (const l of linkedLeads) {
      const k = String(l.clientId);
      touchesByClient.set(k, (touchesByClient.get(k) ?? 0) + 1);
    }
    const returningClients = touchesByClient.size;
    const returningLeadTouches = linkedLeads.length;
    const returningOpen = linkedLeads.filter((l) => !l.archivedAt && (l.status === "new" || l.status === "contacted")).length;
    const returningFrequency = returningClients ? returningLeadTouches / returningClients : 0;

    return {
      ltv: payingClients.size ? Math.round(collectedAllTime / payingClients.size) : 0,
      avgSessionsPerClient: clientsWithSession ? completed.length / clientsWithSession : 0,
      repeatRate: clientsWithSession ? repeatClients / clientsWithSession : 0,
      payingClients: payingClients.size,
      clientsWithSession,
      repeatClients,
      collectedAllTime,
      returningClients,
      returningLeadTouches,
      returningOpen,
      returningFrequency,
    };
  },
});
