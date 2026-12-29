# factuarea-api

Skills for **building** on the [Factuarea](https://factuarea.com) public API —
invoicing, quotes, sales and purchase orders, goods receipts, warehouses and
stock, fulfilment, returns, the storefront, the import of warehouses, initial stock
and orders, task links to ERP documents, contacts — customers and suppliers are
roles of one contact — products, price lists, banking and reconciliation, SEPA
remittances, treasury, bank payments, VeriFactu (AEAT) and webhooks for Spanish
businesses.

This plugin is about the code you write in **your own repository**. It declares
**no MCP server**: nothing to authorise, no tools loaded into the session. The
skills work from the official SDKs, the live OpenAPI spec and the published
docs.

> Want Claude to act on your Factuarea account instead — list unpaid invoices,
> create a draft, check the VeriFactu chain? That is the sibling plugin,
> [`factuarea-mcp`](../factuarea-mcp). They are complementary; teams building an
> integration usually install both.

## Install

In Claude Code:

```text
/plugin marketplace add factuarea/claude-plugins
/plugin install factuarea-api@factuarea
```

`/plugin marketplace add` registers this catalog; `/plugin install` installs the
plugin from it. To update later, run `/plugin marketplace update factuarea`.

## The five skills

| Skill | Activates when you're… |
| --- | --- |
| `factuarea-api` | Starting out, or asking what the API supports, how auth works, or what the docs say about something. The entry point — it routes to the other four |
| `factuarea-implement` | Writing application code that calls the API with the official TypeScript or PHP SDK |
| `factuarea-webhooks` | Building the endpoint that receives deliveries — signature verification, dedup, acknowledgement |
| `factuarea-audit` | Reviewing an integration that is already written, against the contract's rules |
| `factuarea-upgrade` | Realigning code after a spec change or an SDK bump |

They load by context; you can also invoke one by name, e.g.
`/factuarea-api:factuarea-webhooks`.

### `factuarea-api` — where to start

- **Fourteen golden rules** — sandbox first, the key prefix as the only environment
  switch, server-side only, `Idempotency-Key` on writes, opaque UUID v7 ids,
  cursor pagination, branching on `error.code`, document lifecycle transitions,
  `Retry-After`, raw-body signature verification, omitted vs `null`, `ETag` +
  `If-Match`, PDF download outcomes and URLs taken as returned. Each one points at
  the skill that goes deep.
- **Documentation lookup that stays on the machine** — `factuarea docs
  list|grep|get` downloads the published corpus once, caches it for 15 minutes
  and filters **locally**, with no API key and without the search term leaving
  the machine. Plus `factuarea docs search` over the OpenAPI spec embedded in
  the binary, which never touches the network at all. Fallbacks for when the CLI
  isn't installed.
- **Authentication and environments** — the two accepted headers and which wins,
  what the `fact_test_` sandbox switches off, the `Factuarea-Version` and
  `X-RateLimit-*` response headers, and the shape of the error envelope.
- **Recipes** that route to the right skill — among them the purchase scanner,
  expenses with their categories, activity, deductible shares and fixed assets, and
  the ERP: orders, receiving goods, stock, fulfilment, returns and the storefront.

### `factuarea-implement` — building the integration

- **Choosing the SDK** — `@factuarea/sdk` (Node 20+) or `factuarea/factuarea-php`
  (PHP 8.2+), and what you take on by hand-rolling HTTP instead.
- **Contract invariants** — opaque UUID v7 `id`s, the `data` envelope, cursor
  pagination (`has_more` / `next_cursor`; only the template, brand and
  presentation-history lists use `page` / `per_page`), `Idempotency-Key`
  on writes, and the key prefix as the only environment switch.
- **Server-side only** — why an integrator key is never browser-safe (the storefront's publishable key is the one credential made for a page), and sandbox first.
- **Conditional writes and PDFs** — `RequestConfig.ifMatch` / `ifNoneMatch` /
  `noRetry` / `onResponse` and the `BinaryOrJsonResponse` union in the Node SDK,
  `--if-match`, `--if-none-match`, `--show-etag` and `--null-<field>` in the CLI,
  and in the PHP SDK, whose typed methods for the new operations are not
  generated yet, `RawRequest`, `RequestOverrides`, `ResponseMeta` and `NoRetry`.

### `factuarea-webhooks` — receiving deliveries

- **The real delivery headers** — `Factuarea-Signature`, `Factuarea-Event-Id`,
  `Factuarea-Event-Type`, `Factuarea-Delivery-Id`, and `Idempotency-Key` carrying
  the event id.
- **Verification** — HMAC-SHA256 over the **raw** body, constant-time compare,
  ±5 min tolerance, and accepting **any** of the `v1` values so a secret rotation
  doesn't reject a day of traffic.
- **Reliability** — dedup by event id, fast 2xx with deferred work, the retry
  schedule, out-of-order tolerance, and `factuarea listen` for the local loop.
- **Banking and expense-payment events** — the events of bank accounts,
  statements, movements, connections, rules, SEPA mandates and remittances, bank
  payments and treasury alerts, plus the sequence of an expense payment:
  `purchase_invoice.payment_registered` on every payment (a reconciliation
  included), `purchase_invoice.paid` only when that payment settles the expense,
  and `purchase_invoice.payment_reverted` when one is undone.

### `factuarea-audit` — reviewing what's already written

- **Seven rule families** — webhook signature, idempotency, API-key exposure, error
  handling by `code`, rate limits, document lifecycle, conditional writes and PDF
  downloads (null sent by accident, stale `ETag`, blind FACe retries, ignored
  `Retry-After`, rebuilt public URLs), plus a **CE01 to CE25 checklist** of the
  client flows of the PDF template contract (library, defaults, series,
  presentation, artifacts, FACe, signature, ZIP, headers and errors); flows the
  integration does not use are reported as "not used". The same seven families
  cover banking: an irreversible operation sent without `Idempotency-Key` or
  retried with a new one, and a secret (the one-time mandate signature link, a
  payment authorisation URL) stored or logged.
- **Findings with a severity, a `file:line` and a concrete fix** — and explicit
  exemptions per rule, so code that already does the right thing isn't flagged.

### `factuarea-upgrade` — after a contract or SDK change

- **Drift detection** against the live spec and the published SDK versions.
- **Breaking vs additive** by the published versioning policy, including how a
  dated `Factuarea-Version` pin changes the answer.
- **An ordered plan** — breaking first, verified in the sandbox (except banking,
  which test companies do not have), with a checklist
  for the PDF template, presentation and business-data contract (`pdf()` as a
  union in Node, typed bodies, conditional `428` that is ignored while revisioned
  presentation is inactive, `signed_at` deprecated, `pdf_presentation_not_ready`
  as `422`, `publication_context`, offset lists), another for the omnichannel
  ERP contract (module and plan gating, the enumerations that grow, the main
  template covering the order types, `Idempotency-Key` on irreversible operations),
  a third for the banking and treasury contract (module and plan gating, new
  scopes that `*` does not always cover, `Idempotency-Key` on irreversible
  operations, the expense-payment events and payouts that return to `ingested`
  when un-reconciled) and a fourth for the activity and deductible shares of an
  expense (`vat_deductible: true` no longer means all of the VAT, lines resent
  without their share, new `422`s, the figures of the Modelo 130 and 303).

## PDF templates, presentation and business data

The contract for company PDF templates and brands, per-document presentation and
the structured business data of invoices is covered by the skills above. Portal
guides:

- [PDF template library](https://docs.factuarea.com/guides/document-templates)
- [PDF previews and artifacts](https://docs.factuarea.com/guides/pdf-template-previews)
- [Document presentations](https://docs.factuarea.com/guides/document-presentations)
- [Invoice business data](https://docs.factuarea.com/guides/invoice-business-data)

## Resources

- Docs home: <https://docs.factuarea.com>
- Live OpenAPI spec: <https://api.factuarea.com/v1/openapi.json> — **root route**: it describes the whole v1 surface, so it takes no `/companies/{company}` segment
- SDKs: <https://docs.factuarea.com/sdks> —
  [TypeScript](https://docs.factuarea.com/sdks/typescript) ·
  [PHP](https://docs.factuarea.com/sdks/php)
- CLI: <https://docs.factuarea.com/cli>
- Dashboard / API keys: <https://app.factuarea.com/settings/developers/api-keys>
- Support: <https://docs.factuarea.com/support> · contact: `info@factuarea.com`

## License

[MIT](../../LICENSE)
