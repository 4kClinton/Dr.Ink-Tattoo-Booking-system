# MCP plan: read-only access to Dr.Ink booking data

**Goal:** let Claude answer questions about leads, finances and bookings from the live database, without being able to change anything.

**Status:** plan only. Nothing here is built or deployed yet.

## 1. Summary

We add one web address, `/mcp`, to the Convex backend that already runs the booking system. Claude connects to it with a secret key and gets nine lookup tools. There is no new server to host and no copy of the data.

```
Claude  ──HTTPS + secret key──▶  https://<deployment>.convex.site/mcp
                                    │ 1. check key
                                    │ 2. rate limit + log the lookup
                                    ▼
                                 internal read-only queries ──▶ Convex database
```

Questions it should answer:

- Who is booked this week, and who still owes a balance?
- Which leads haven't been contacted in two weeks, and what are they worth?
- What did we collect in November, what did we spend, and what was the profit?
- Which source brings the most bookings: Instagram ads, TikTok or referrals?

## 2. Scope

| Area | Included | Left out |
|---|---|---|
| **Leads** | Name, status, source, quoted price, extras, notes, follow-up dates, website booking requests | Images |
| **Finances** | Revenue, deposits, balances, reversals, expenses, profit, unpaid balances | Raw M-Pesa messages, M-Pesa codes, payer name and phone |
| **Bookings** | Date, client name, status, location, tattoo details, price, paid, balance, consent signed (yes/no) | Consent and health answers, consent and terms links, photos, SMS text |

Also out of scope: client dates of birth, emails and private notes; staff accounts, sign-in data and invites; the audit log; and every create, edit, delete or SMS action.

**Phone numbers are masked** (`+254 ••• ••• 678`) everywhere. This also applies where the app falls back to a phone number as a lead's name.

## 3. Tools

Every tool is marked `readOnlyHint: true`. Dates go in as `YYYY-MM-DD` in Nairobi time (EAT), with both ends included. Money is whole KES.

| Tool | Inputs | Returns |
|---|---|---|
| `leads_summary` | none | Counts by status and source, open pipeline value, overdue follow-ups |
| `list_leads` | `status?`, `source?`, `search?`, `notContactedForDays?`, `archived?`, `cursor?` | Leads, newest first |
| `get_lead` | `leadId` | One lead, including its website request |
| `list_bookings` | `from`, `to`, `status?`, `location?`, `clientName?`, `cursor?` | Bookings with price, paid and balance |
| `get_booking` | `bookingId` | One booking with tattoo details, payments and price changes |
| `finance_summary` | `from`, `to` | The same figures as the Reports page |
| `list_payments` | `from`, `to`, `type?`, `method?`, `cursor?` | Payments, including reversals as negative amounts |
| `list_expenses` | `from`, `to`, `category?`, `cursor?` | Expenses with category totals |
| `list_unpaid_balances` | `when?` (`past`, `upcoming`) | Confirmed bookings with money owing |

Limits: 50 rows per page, and a date range of up to 366 days. If there are more rows, the reply says so and includes a cursor, so Claude never mistakes a partial list for a full one.

### Definitions that must match the app

- **Collected** = deposits + balances + reversals, by the date paid.
- **Net profit** = collected − expenses incurred in the period.
- **Outstanding** on the Reports page covers only confirmed bookings whose session falls in the period. `list_unpaid_balances` covers all dates, so the two can differ. Both tool descriptions must say so.
- **Open leads** = `new` or `contacted`, and not archived. Pipeline value is the sum of their quoted prices.
- A balance on an **upcoming** session isn't late. `past` and `upcoming` are kept separate for this reason.

## 4. How read-only is enforced

1. **Tools only call Convex queries.** Convex itself doesn't allow a query to write to the database.
2. **There is one write, and it isn't a tool.** `mcp.begin` saves the rate limit count and a log entry. It cannot touch business records.
3. **No generic tools.** There is no "run any query" or "read any table" tool.
4. **A test enforces it.** The exact list of nine tools is checked, and calling all of them must leave every business table unchanged.

## 5. Security and privacy

| Risk | Protection |
|---|---|
| Someone finds the address | Every request needs `Authorization: Bearer <key>`; otherwise it gets a 401 and no data. If no key is set, the endpoint refuses everyone. |
| Key leaks from Convex settings | Convex stores only a SHA-256 hash (`MCP_KEY_HASH`). The key is 32 random bytes, shown once. |
| Key leaks from elsewhere | Generate a new key; the old one stops working. |
| Heavy or runaway use | 60 requests a minute, using the existing `rateLimit` helper. |
| Private fields slip out | Each tool lists the fields it returns. Database rows are never passed through whole. `bookings.get` must not be reused because it returns consent answers and live form links. |
| No record of access | A new `mcpAccessLog` table keeps the time, tool, filters and row count for 90 days. It stores neither results nor search text. |
| Hidden instructions in website requests | Anyone can type into the public booking form. Free text is returned in clearly labelled fields, and the server tells Claude to treat it as data. This lowers the risk but doesn't remove it, so be careful when using Claude's email or other "send" tools in the same chat. |
| Erased clients | Erased clients appear as "Erased client". Leads linked to them must be hidden (see below). |

**Existing gap found while planning:** `clients.erase` doesn't clear linked leads or old audit log entries, so a person's name and phone can survive an erasure. The MCP will hide those leads, but the erase function itself should be fixed separately.

**Data protection:** names, booking details and notes that Claude looks up are processed by Anthropic. Check that the studio's privacy notice covers this under Kenya's Data Protection Act before going live.

## 6. Technical design

### Files

All paths are under `app/packages/backend/`.

| File | Change |
|---|---|
| `convex/mcp/server.ts` | New. Defines the nine tools and their input checks |
| `convex/mcp/http.ts` | New. Checks the key, calls `mcp.begin`, passes the request to the MCP handler |
| `convex/mcp/reads.ts` | New. `internalQuery` functions behind the tools, with fixed return fields |
| `convex/mcp/access.ts` | New. `begin` (rate limit + log) and 90-day log clean-up |
| `convex/lib/reports.ts` | New. Summary maths moved out of `reports.ts` so the app and MCP share it |
| `convex/reports.ts` | `summary` keeps its permission check, then calls the shared function |
| `convex/http.ts` | Adds the `/mcp` route |
| `convex/schema.ts` | Adds the `mcpAccessLog` table |
| `convex/crons.ts` | Adds the daily log clean-up |
| `scripts/generate-mcp-key.mjs` | New. Prints the key once and saves only its hash to Convex |
| `convex/tests/mcp.test.ts` | New. See section 7 |

### Decisions

- **Why not call the existing queries directly?** They need a signed-in staff member (`requireStaff`), and a secret key isn't one. The MCP uses separate internal queries, so the app's permission checks stay as they are.
- **Library:** `@modelcontextprotocol/server` v2, using `createMcpHandler`. It supports the current MCP version (2026-07-28) and the older 2025 versions without storing sessions.
- **Sign-in:** a secret key, not OAuth. Claude's custom connectors accept an `Authorization` header on all plans, and there is only one user. Move to OAuth if several people need separate access.
- **Reads use indexes** (`by_start`, `by_paid_at`, `by_incurred_at`, `by_status_archived`). Filters without an index, such as client name, only run inside a date range.

### Already checked

A one-tool test server built with v2.6.0 of the library was bundled and run in an edge runtime similar to Convex's. Connecting, listing tools and calling a tool all worked using the 2025-11-25 protocol. It has not yet been run on Convex itself or with the 2026-07-28 protocol, so that is the first build step.

## 7. Build steps

**Step 1: Connection**
- [ ] Add the library, `/mcp` route, key check and one test tool.
- [ ] Run it on a Convex **dev** deployment and connect from Claude Code.
- [ ] *Done when:* the right key works, and a wrong, missing or unset key gets a 401.

**Step 2: Tools**
- [ ] Move the report maths into the shared function, with no change to the Reports page.
- [ ] Build the leads, booking and finance tools.
- [ ] Add rate limiting, the access log and its clean-up.

**Step 3: Tests**
- [ ] Only the nine tools exist, and none of them changes business data.
- [ ] Records seeded with health answers, form links, M-Pesa messages, dates of birth and full phone numbers never show those values in any reply.
- [ ] `finance_summary` equals `reports.summary` for the same period.
- [ ] Day boundaries are correct in EAT, for example a payment at 23:30 on the last day of a month.
- [ ] Paging returns every row once, and leads of erased clients are hidden.
- [ ] `pnpm typecheck`, `pnpm lint` and `pnpm test` all pass.

**Step 4: Go live**
- [ ] Merge to `main`. **CI deploys to production automatically**, but the endpoint refuses everyone until a key is set.
- [ ] Generate the production key and connect Claude (section 8).
- [ ] Compare one month's `finance_summary` with the Reports page.

## 8. Connecting Claude

**Claude app:** open [Connectors](https://claude.ai/customize/connectors), choose **Add custom connector**, and enter:
- URL: `https://<deployment>.convex.site/mcp`
- Request header: `authorization` with the value `Bearer <key>`

**Claude Code on your computer:**

```bash
claude mcp add --transport http drink https://<deployment>.convex.site/mcp \
  --header "Authorization: Bearer <key>"
```

Never commit the key or paste it into a chat. To replace it, generate a new one, then remove and re-add the connector, because its saved header can't be edited.

**To switch access off:** run `npx convex env remove MCP_KEY_HASH` on the production deployment. Every request is then refused.

## 9. Decisions for you

The plan uses the defaults below unless you change them.

| Question | Default |
|---|---|
| Should Claude see full phone numbers? | No, masked |
| Should Claude see full client names? | Yes, otherwise answers are hard to use |
| Should Claude see M-Pesa codes, for matching against statements? | No |
| Who has access? | You only, with one key |

## 10. Possible later additions

- A scheduled Monday summary of the week's bookings, unpaid balances and leads to follow up.
- Tasks and client history as extra read-only tools.
- Any ability to make changes would need its own plan. Payments should stay manual.

## References

- [Claude: custom connectors](https://claude.com/docs/connectors/custom/remote-mcp)
- [Claude: connector authentication](https://claude.com/docs/connectors/building/authentication)
- [MCP specification 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28)
