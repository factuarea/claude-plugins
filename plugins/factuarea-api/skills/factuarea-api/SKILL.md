---
name: factuarea-api
description: Entry point for building on the Factuarea public API — invoicing, quotes, expenses with their categories, economic activity, deductible shares, VAT classification and fixed assets, sales and purchase orders, goods receipts, warehouses and stock, fulfilment, returns, the storefront, task links to ERP documents, transport control documents proposed from shipments and stock transfers, the import of warehouses, initial stock and orders, contacts (customers and suppliers are roles of one contact), products, price lists, tax reports and VAT registers, bank accounts, statements and transactions, bank connections, reconciliation, SEPA mandates and batches, treasury and payment orders, VeriFactu (AEAT) and webhooks for Spanish businesses. Use this when the user says they want to integrate with Factuarea, asks where to start, asks whether the API supports something, asks how to authenticate or which environment a key points at, or needs to find what the Factuarea documentation says about a topic. Carries the non-negotiable rules of the contract, how to look anything up locally with `factuarea docs`, and routes the job to the skill that owns it — `factuarea-implement` to write the calls, `factuarea-webhooks` for the receiver endpoint, `factuarea-audit` to review code already written, `factuarea-upgrade` after a contract or SDK change. Once the task is one of those four, hand over instead of answering here. Not for operating an existing Factuarea account through MCP tools — that is the separate `factuarea-mcp` plugin.
---

# Integrating with Factuarea

Factuarea is a multi-tenant invoicing and ERP SaaS for Spanish businesses. Its
public API (`https://api.factuarea.com/v1`) covers invoices, quotes, pro-formas,
delivery notes, transport control documents (DeCA, `transport_documents`),
recurring invoices and expenses (with their categories, economic activity,
deductible shares and VAT classification), fixed assets (`fixed_assets`,
*bienes de inversión*), the purchase scanner (`purchase_scans`), sales orders,
purchase orders, goods receipts, warehouses with stock transfers, stock reservations and stock
availability, carriers, returns, the storefront and its credentials, the
stock-movement ledger (`stock_movements`), the import of warehouses, initial
stock and orders, task links to ERP documents, contacts, products, price lists,
document series, taxes, tax reports (the Modelo 130 filing mark and the VAT
registers, `vat_registers`), banking and treasury (bank accounts, statements and
transactions, bank connections, reconciliation, SEPA mandates and batches, cash
forecast and bank payments), VeriFactu (AEAT) and webhooks.

There is **one** party resource: `contacts`. A customer and a supplier are
**roles** of the same contact (`roles: ["customer"]`, `roles: ["supplier"]`, and
a contact may hold both), so one tax id is one contact. The former `clients` and
`suppliers` resources are **retired**: they are not re-anchored anywhere, they
are replaced by `contacts` with the right role.

Company-scoped resources hang off the **company axis**,
`https://api.factuarea.com/v1/companies/{company}/…`, with `{company}` the
company UUID; account-scoped ones off `…/v1/accounts/{account}/…`. The root
catalogs and the credential introspection (`/v1/me`) take neither. The PDF
template library, the brands, previews and artifacts, and the presentation of
each document are company resources too: they exist only under
`/v1/companies/{company}/…`, never at the root. Never assume
a resource exists because the domain suggests it should: look its exact
operations up the same way as any other.

The ERP half of that surface — sales and purchase orders, goods receipts,
warehouses and stock, fulfilment, returns and the storefront — is newer than the
invoicing half. It hangs off the same company axis and has six modules of its
own (`sales_orders`, `purchase_orders`, `warehouses`, `fulfilment`, `returns` and
`storefront_api`), all of them included from the Avanzado plan upwards: the API
is open to every plan, but on Esencial or Profesional these operations answer
`403 feature_not_available_in_plan`. Nothing about the rules below changes for
it: same envelope, same cursor, same opaque ids, same idempotency. The recipe
*"I want my shop or ERP to create orders, serve them, receive goods, move stock
and process returns"* (below) lists its operations and what is specific to them.

Banking and treasury hang off the same company axis. Their module is `banking`,
in every plan from Esencial up; SEPA mandates and batches are the module
`sepa_remittances`, from Profesional up. Plans differ in their caps, in the
order Esencial / Profesional / Avanzado / Enterprise: linked bank accounts
1 / 3 / 8 / no cap; own bank rules 0 / 25 / 100 / no cap; AI category
suggestions a month 50 / 500 / 1500 / no cap; SEPA mandates none / 250 / 1000 /
no cap; SEPA batches a month none / 12 / 60 / no cap; bank payment lines a month
0 / 50 / 250 / no cap. Test keys do not reach any of it. The recipe *"I want to
read bank statements, reconcile movements, collect or pay with SEPA, or see my
cash forecast"* (below) lists its operations and what is specific to them.

Some resources gained fields along the way: `editable_sections` and
`related_documents` on a sales order, `contents` and `fragile` on a shipment
package, `delivery_instructions` on a shipment, `tax_id` on a carrier and
`default_warehouse_id` on a product. The `paused` value of a store `status` is
only returned to callers that send `Factuarea-Version: 2026-11-01`; the default
version is unchanged (`2026-06-01`).

The **account model** (next section) says what `{account}` is on each route.

This skill is the **orientation layer**: the rules that hold everywhere, how to
look anything up, and who takes it from here. It deliberately does not repeat
what the four specialised skills cover in depth — when the task has a shape,
hand it over.

The public API is **included in every Factuarea plan**, trial included: any
company can create keys in the dashboard.

## Product terminology and stable contracts

The product calls purchases **Expenses** (ES: Gastos; CA: Despeses) and sales
**Invoices** (ES: Facturas; CA: Factures). Recognize the former names “purchase
invoices” and “sales invoices” in user requests, but use the current names in
responses. A supplier invoice is still a fiscal supporting document for an expense.
Resource names such as `purchase_invoices`, scopes, event IDs, tool names, SDK
methods and routes stay unchanged. Never invent an `expenses` resource or rename
a tool to match a display label.

## The account model

An **account** is the customer; its tax IDs hang off it. `{account}` is the
`account.id` that `GET /v1/me` returns for the credential, and every operation
of the account lives under `/v1/accounts/{account}/…`. Five things trip
integrators up. Look the exact operations up before writing any of them.

- **Root provisioning routes take no account segment.** Listing and
  provisioning managed accounts — `GET /v1/accounts`, `POST /v1/accounts` — and
  the bulk import — `GET /v1/accounts/imports/template`,
  `POST /v1/accounts/imports/preview`, `POST /v1/accounts/imports` — sit at the
  root of the account axis. There is nothing between `/accounts` and the rest, so
  never add your own account id to them. They need the privileged
  `accounts:read` / `accounts:write` scopes, which `*` does not cover.
- **In `managed-accounts`, `{account}` is the managed account**, not yours:
  `GET /v1/accounts/{account}`, `PATCH /v1/accounts/{account}/plan` (price it
  first with `GET /v1/accounts/{account}/plan/preview`),
  `PATCH /v1/accounts/{account}/access-level`,
  `POST /v1/accounts/{account}/claim-tokens` (reissue the claim voucher of that
  managed account) and `DELETE /v1/accounts/{account}/management`. Everywhere
  else under `/v1/accounts/{account}/…`, `{account}` is **your own** account, and
  naming any other answers `404 account_not_found`. Guide:
  [managed accounts](https://docs.factuarea.com/guides/managed-accounts).
- **A NIF transfer, not a claim voucher.** A tax ID moves to another account
  with `GET`/`POST /v1/accounts/{account}/nif-transfers`,
  `POST /v1/accounts/{account}/nif-transfers/accept` and
  `POST /v1/accounts/{account}/nif-transfers/{nif_transfer}/revoke`, under the
  `nif_transfers:read|write` scopes. Create, accept and revoke are irreversible,
  so each takes an `Idempotency-Key`. Guide:
  [accounts and tax IDs](https://docs.factuarea.com/guides/accounts-and-nifs).
- **The additional NIF.** A second tax ID in the same account is
  `POST /v1/accounts/{account}/companies`, and
  `GET /v1/accounts/{account}/companies/seat-charge-preview` prices it first. It
  is available from the Profesional plan at 15 EUR a month before VAT. Guide:
  [additional tax IDs](https://docs.factuarea.com/guides/additional-nifs).
- **Granted access and the managed account.** In a **granted access** another
  account reaches some of your tax IDs with level `view` or `operate`. It is
  managed **only from the web app**: there is no API route and no MCP tool for it
  on purpose. The receiving account reaches the granted tax IDs through the
  `{company}` segment, with its own credentials, and never through the granting
  account's `{account}`. A **managed account** is the account you provision for
  a client, with your access level on it (`none`, `view`, `operate`) until the
  client claims it. Guides:
  [granted access](https://docs.factuarea.com/guides/granted-access) ·
  [managed accounts](https://docs.factuarea.com/guides/managed-accounts).

Two more surfaces belong to the account:

- **Bulk import is API-only.** There is no MCP tool for it. The body of
  `POST /v1/accounts/imports/preview` and `POST /v1/accounts/imports` is
  `multipart/form-data` with the fields `accounts_file` (required),
  `customers_file` (optional) and `options` (optional; only `send_email`,
  `apply_customers_to_own_company` and `confirm_plan_changes`, all `false` by
  default). Preview first: it writes nothing. Applying requires an
  `Idempotency-Key`. Do not set `Content-Type` by hand: the HTTP client adds the
  boundary. Guide: [bulk import](https://docs.factuarea.com/guides/bulk-import).
- **Account webhooks** (`/v1/accounts/{account}/webhooks/…`) and account request
  logs (`/v1/accounts/{account}/request-logs`) are the account's counterpart of
  the company ones. The receiver contract is in `factuarea-webhooks`.

## The golden rules

Fourteen rules. Breaking any of them produces an integration that demos fine and
fails in production. Each one names the skill that goes deep on it.

1. **Never invent.** Not a resource, not a field, not an enum value, not a
   scope. Look it up (next section). If you cannot find it, say so and stop.
2. **Sandbox first.** Build against a `fact_test_` key, move to `fact_live_`
   only when the flow is right end to end. → `factuarea-implement`
3. **The key prefix is the only environment switch.** There is no flag, no
   parameter, no base-URL variant. A misplaced key does not fail loudly — it
   writes to the wrong company. → `factuarea-implement`
4. **Server-side only.** An integrator key (`fact_live_…`, `fact_test_…`) is never
   browser-safe: client code calls *your* backend, which calls Factuarea. The one
   credential made for a browser is the storefront **publishable** key
   (`sf_pk_…`): it reaches only the shopper lane (`storefront:read` and
   `storefront:write`), it is not a secret, and what contains it is the list of
   origins the merchant declares on it. → `factuarea-audit` (`FCT-KEY-*`)
5. **`Idempotency-Key` on every mutating request.** A retried `POST` without one
   is a duplicate invoice. On the operations the contract marks irreversible
   (`x-irreversible`: confirming, closing, converting, dispatching, receiving,
   posting or refunding an ERP document, an import, a credential rotation) it is
   not a recommendation but a requirement: without it, `422 idempotency_key_required`.
   → `factuarea-implement`, `factuarea-audit`
6. **IDs are opaque UUID v7 under `id`.** Never parse them, never generate one,
   never assume they sort or that they are integers. → `factuarea-implement`
7. **Paginate by cursor**, never by page number: `{ data, has_more,
   next_cursor }`. Three families of lists are the declared exception and use
   `page` / `per_page` (at most 100) with `meta: { page, per_page, total }`:
   `GET /v1/companies/{company}/pdf-templates` and
   `GET /v1/companies/{company}/pdf-commercial-identities` (items under `items`)
   and `GET /v1/companies/{company}/{invoices|quotes|proformas|delivery-notes|sales-orders|purchase-orders}/{id}/presentation-history`
   (items under `data`). → `factuarea-implement`
8. **Branch on `error.code`, never on the message** — messages are localised and
   will change. Log `error.request_id` on every failure. → `factuarea-audit`
9. **Documents have a lifecycle.** Move them with the named transition; never
   write a `status` field, never edit or delete an issued document — issue a
   corrective one. → `factuarea-audit` (`FCT-DOC-*`)
10. **Verify the webhook signature over the raw body before doing anything
    else**, and deduplicate by `Factuarea-Event-Id`. → `factuarea-webhooks`
11. **Omitted is not `null`.** On `PATCH`/`PUT` an absent key keeps the stored
    value and an explicit `null` clears it (`pdf_template_id: null` goes back to
    inheriting, `payment_terms: null` removes the schedule, on a draft only). Send
    `null` only when the user means to clear, never as "no value", and never
    serialize `undefined` or an unset model property as `null`. `[]` replaces a
    list with an empty one. The template and presentation fields (`pdf_template_id`,
    `expected_selection_version`, `presentation_precondition(s)`,
    `presentation_policy`) only take effect when the company has revisioned
    presentation active; otherwise the API ignores them, as it did before.
    → `factuarea-implement`, `factuarea-audit`
12. **Conditional writes: `ETag` + `If-Match`.** Operations that declare it
    (defaults, templates, brands, document presentation, series template) return a
    strong `ETag` on `GET` and want it back as `If-Match`, literally, quotes
    included. `412` = the tag is stale (declared on defaults, contact defaults, templates,
    brands, document presentation and the series template); `428` = a mandatory precondition (tag,
    `expected_version` or the presentation precondition) was missing; `409` = the
    version (`expected_version`, `expected_selection_version`, an impact
    fingerprint) moved. Recover by `GET`ting again, re-checking the intent and
    retrying with the fresh value; never retry the same request and never invent
    a version. → `factuarea-implement`
13. **PDF downloads have five outcomes.** `200` binary (keep the `ETag`), `202`
    JSON on the document downloads (`GET /v1/companies/{company}/{invoices|quotes|proformas|delivery-notes}/{id}/pdf`:
    `pdf_output_state` and `Retry-After`; not ready, or a failed render that can
    be retried and that this request claimed again, so wait and repeat the same
    request, bounded), `304` when you sent `If-None-Match` with the current tag
    (use your copy), and `503` with `Retry-After` for an artifact not ready
    (`pdf_artifact_not_ready` on `GET /v1/companies/{company}/pdf-artifacts/{artifact}/download`, and on
    previews, `prepare`, `render`, the four document `.../pdf` and `pdf-link` while
    another request prepares the same PDF; a document download can also answer
    `503 pdf_generation_failed`), and `500` when no render can produce that PDF
    (a terminal render failure, or an original that is missing, corrupt or whose
    layout this release no longer serves: `pdf_original_unavailable`,
    `pdf_original_corrupt`, `pdf_original_layout_unavailable`), which is terminal
    for that PDF. Never treat a `202` body as a PDF, never prepare or render again
    to speed it up, re-read on a `409` (`pdf_presentation_conflict` or
    `pdf_presentation_context_changed`, on any of the four documents and on the
    PDF of a sales order or a purchase order), answer an
    invoice's `409 pdf_legal_source_changed` with a presentation revision, and stop on
    `410`. The PDFs of sales orders and purchase orders
    (`GET /v1/companies/{company}/sales-orders/{sales_order}/pdf`,
    `GET /v1/companies/{company}/purchase-orders/{purchase_order}/pdf`) and the
    warehouse sheets (returns, stock transfers, goods receipts, picking lists) are
    the exception to the `202`: they answer `200` with the file in the same
    response, and an order whose template cannot print it is
    `422 pdf_presentation_invalid`. → `factuarea-implement`, `factuarea-audit`
14. **Take URLs and tokens as returned.** `public_url`, `download_url` and
    `metadata_url` are opaque: store and hand them over unchanged, never rebuild
    them from an id (`public_url` is `null` unless `publication.state` is
    `ready`; for artifacts call `GET /v1/companies/{company}/pdf-artifacts/{artifact}/download`).
    The link's own `url` carries no version selector: it opens the latest
    version shared publicly (the live document when the company has no
    revisioned presentation), so it follows each new publication, while
    `publication.public_url` pins one exact version.
    Selecting a template on a document is `pdf_template_id` plus
    `expected_selection_version`, both present or both absent on an update (the
    version is the compare-and-set of the selection, not a field to invent).
    → `factuarea-audit`

`Idempotency-Key` (rule 5) is **required**, not just recommended, wherever the
spec declares the header parameter `required`: the irreversible operations, the
bulk writes and, in the PDF library,
`POST /v1/companies/{company}/pdf-template-previews`,
`POST /v1/companies/{company}/pdf-artifacts`,
`POST /v1/companies/{company}/pdf-artifacts/{artifact}/render` and
`POST /v1/companies/{company}/pdf-templates/assets`; without it they answer
`422 idempotency_key_required`. The other library and presentation writes accept
it and should send it. Read the parameter of each operation in the spec rather
than assuming. A replay answers the stored result with
`Idempotent-Replayed: true` before any version check; the same key with a
different body answers `422 idempotency_key_reused`, and while the first request
is still running, `409 idempotency_key_in_use`. A new intention (for example
retrying a `failed` render) needs a **new** key. See
[Idempotency](https://docs.factuarea.com/guides/idempotency).

## Where to look things up

Two sources of truth, both live:

- **The OpenAPI spec** — <https://api.factuarea.com/v1/openapi.json>. Exact
  operations, paths, request and response schemas, enum values, scopes. This one
  is a **root route**: the document describes the whole v1 surface and is
  identical for every credential, so it never takes a `/companies/{company}`
  segment.
- **The published docs** — <https://docs.factuarea.com>. Guides, concepts, the
  error catalogue, the SDK pages.

### Preferred: search the docs locally with the CLI

The Factuarea CLI carries a `docs` group that answers both kinds of question
**without an API key and without your search term leaving the machine**:

```bash
factuarea docs search invoice           # operations, from the spec embedded in the binary
factuarea docs list                     # every published page: <path> — <title>
factuarea docs list /guides             # only what hangs off that prefix
factuarea docs grep "idempotency-key"   # sections of the docs that match
factuarea docs get /guides/idempotency  # one page, full Markdown
```

Two different backends, and the distinction matters when choosing:

| Command | Reads | Answers | Network |
| --- | --- | --- | --- |
| `docs search` | the OpenAPI spec **embedded in the binary** | *which call do I make?* — command, summary, method, path | never |
| `docs list` · `grep` · `get` | the **published corpus** (`llms-full`), cached on disk | *what do the docs say about this?* — pages and sections | only to refresh the cache |

Why this beats fetching a doc page per question:

- **The corpus is downloaded whole, once.** It lands in the system cache
  directory (`~/Library/Caches/factuarea/docs/` on macOS, `~/.cache/factuarea/docs/`
  on Linux) and is filtered **locally**. While the copy is under **15 minutes**
  old there is no request at all, so a session that chains `list`, `grep` and
  `get` downloads a single time.
- **The query never leaves the machine.** The URL fetched is fixed and does not
  depend on what you searched for, and the request carries no credentials.
- **It degrades instead of failing.** If the refresh fails but a cached copy
  exists — even an expired one — that copy is served and the warning goes to
  **stderr**, so `--json` on stdout stays parseable. With no copy at all the
  command exits `10` (network).

| Flag | Effect |
| --- | --- |
| `--refresh` | Force the download, ignoring a still-valid copy |
| `--lang en\|es\|ca` | Language of the guides (default `en`, the source language). The API reference is not translated and is always included |
| `--json` | Stable stdout — `path`/`title` for `list`, `path`/`title`/`section`/`snippet` for `grep`, `path`/`title`/`markdown` for `get` |

`FACTUAREA_DOCS_URL` repoints the corpus at another origin.

### If the CLI isn't there

`docs list|grep|get` landed after CLI **v0.1.3** — check with
`factuarea docs --help` before relying on them. When the CLI is missing or too
old, fetch the same corpus directly and search it yourself:

- <https://docs.factuarea.com/llms-full.en.txt> — every English page as one
  Markdown file (this is exactly what the CLI caches).
- <https://docs.factuarea.com/llms-full.txt> — the three languages together.
- <https://docs.factuarea.com/llms.txt> — a curated index, when the full corpus
  is more than the task needs.

Installing the CLI: <https://docs.factuarea.com/cli>.

## Authentication and environments

Every request carries an API key bound to **one company**. Two accepted headers
— send only one; if both are present, `Authorization: Bearer` wins:

```http
Authorization: Bearer fact_live_xxxxxxxxxxxxxxxxxxxxxxxx
X-API-Key: fact_live_xxxxxxxxxxxxxxxxxxxxxxxx
```

The prefix decides the environment, and nothing else does:

| Prefix | Environment | External effects |
| --- | --- | --- |
| `fact_test_` | isolated sandbox company | VeriFactu/AEAT submission, client emails and outbound webhooks are **off** |
| `fact_live_` | production | all real |

The API surface is identical in both, so a flow built in the sandbox works
unchanged in production.

Two response headers worth wiring into logs from day one:

- **`Factuarea-Version`** — the contract version the response was rendered
  against. Pinning it is what makes an upgrade a deliberate act.
  → `factuarea-upgrade`
- **`X-RateLimit-Limit` / `-Remaining` / `-Reset`** — present on every response.
  A `429` additionally carries **`Retry-After`**, in seconds; honour it rather
  than backing off blindly. → `factuarea-audit` (`FCT-RATE-*`)

Errors always arrive in the same envelope, whatever went wrong:

```json
{
  "error": {
    "type": "https://docs.factuarea.com/errors/<code>",
    "code": "<stable machine code>",
    "message": "human, localised — do not branch on this",
    "doc_url": "https://docs.factuarea.com/guides/errors#<code>",
    "request_id": "req_..."
  }
}
```

A `422` also carries `error.errors[]`, one item per failing field — surface all
of them, not just the first.

## Recipes

Each of these is a starting shape. Follow the arrow: that skill has the code.

**"I want to issue invoices from my app."** Pick the SDK for the stack —
`@factuarea/sdk` (Node 20+) or `factuarea/factuarea-php` (PHP 8.2+) — read the
key from the environment, create against sandbox, then send. → **`factuarea-implement`**

**"I need to know when an invoice gets paid."** Register a webhook endpoint,
then build the receiver: verify the HMAC over the raw body, dedupe by
`Factuarea-Event-Id`, answer 2xx fast and do the work afterwards. Test the loop
locally with `factuarea listen --forward-to http://localhost:3000/webhooks` and
`factuarea trigger invoice.paid` (sandbox only). → **`factuarea-webhooks`**

**"Is this integration ready for production?"** Seven rule families — webhook
signature, idempotency, key exposure, error handling, rate limits, document
lifecycle, conditional writes and PDFs — plus the CE01 to CE25 checklist of
client flows for the PDF template contract, each finding with a severity, a
`file:line` and the fix.
→ **`factuarea-audit`**

**"Something changed on your side"** — a deprecation notice, an SDK bump, a
`Factuarea-Version` you want to move forward, a call that started failing. Diff
the code against the live spec and the published SDK release, classify every
difference as breaking or additive, apply breaking first. → **`factuarea-upgrade`**

**"I want to push supplier invoices and receipts into Factuarea."** That is the
purchase scanner, resource `purchase_scans` (scopes `purchase_invoices:read`,
`:write` and `:delete`; the company plan must include the scanner). Thirteen v1
operations:

| Group | Operations |
| --- | --- |
| Ingest | `POST /v1/companies/{company}/purchase-scans` — `multipart/form-data`, field `files[]`: up to 20 PDF, JPEG or PNG files, **20 MiB per file and 100 MiB per batch**; answers `202` with `accepted[]` and `rejected[]` |
| Read | `GET /v1/companies/{company}/purchase-scans` (cursor, filters by `status`, `source`, dates) · `GET /v1/companies/{company}/purchase-scans/{id}` (evidence-first extraction, issues, `available_actions`, current `version`) · `GET /v1/companies/{company}/purchase-scans/{id}/source` (download the original) · `GET /v1/companies/{company}/purchase-scans/stats` · `GET /v1/companies/{company}/purchase-scan-emails` (mailbox) · `GET /v1/companies/{company}/purchase-invoices/expense-categories` |
| Work the scan | `PATCH /v1/companies/{company}/purchase-scans/{id}/review` · `POST /v1/companies/{company}/purchase-scans/{id}/retry` · `POST /v1/companies/{company}/purchase-scans/{id}/duplicate-resolution` (`link_existing` or `archive`) · `POST /v1/companies/{company}/purchase-scans/{id}/convert` (one draft expense) |
| Archive | `DELETE /v1/companies/{company}/purchase-scans/{id}` · `POST /v1/companies/{company}/purchase-scans/{id}/restore` |

- Send an **`Idempotency-Key`** on the upload and on every write; a replay
  returns the same result without ingesting or converting twice. Every
  change to an existing scan also carries the scan's current `expected_version` — a stale one is
  `409`: reload and decide again.
- **`429` `ocr_company_quota_exceeded`** means the company's monthly
  document-reading quota is used up. It carries `Retry-After` (seconds until
  the quota renews) and it is **not recoverable** before then — the scan's
  `last_error` reports `recoverable: false`. Wait; do not retry in a loop.
- Profesional includes **100 scans/month and 10/day**; Avanzado includes **400 scans/month and 40/day**. Quotas are shared across all company users and channels; Enterprise quotas are **per contract**. A persisted scan with `deferred_reason=ocr_daily_quota_reached` and `deferred_until` is queued for automatic resumption at the daily reset. Keep its ID and do not upload it again or retry while deferred.
- List responses publish `facets`. Detail responses publish `attempts_total` separately from the recent attempts returned; a truncated attempt list is not the total.
- **`403` `module_upgrade_required`** means the plan does not include the
  scanner. No retry fixes it; the plan has to change.
- With a **`fact_test_`** key the extraction is **simulated** and deterministic:
  no OCR provider is called and no quota is consumed, and the scan always ends
  in human review.
- v1 has **no operation to swap the original file** of a scan: upload a new
  document instead.
- To have Claude work through the user's own scans (review, convert, resolve
  duplicates) rather than write code, that is the **`factuarea-mcp`** plugin.

→ **`factuarea-implement`** for the calls, **`factuarea-audit`** before production.

**"I want to record expenses with their category, activity, deductible share and VAT classification, amortize investment goods, mark the Modelo 130 as filed or export the VAT registers."**
Expenses are the `purchase_invoices` resource (scopes `purchase_invoices:read`,
`:write` and `:delete`); the filing mark and the VAT registers use
`tax_reports:read` and `:write`. No new scope exists for any of this.

| Group | Operations |
| --- | --- |
| Expense categories | `GET /v1/companies/{company}/purchase-invoices/expense-categories` (`status`: `active` by default, `archived` or `all`; each category carries `archived_at`) · `POST /v1/companies/{company}/purchase-invoices/expense-categories` (`name`, 1 to 100 characters, unique in the company ignoring case; `201` with `Location`) · `PATCH /v1/companies/{company}/purchase-invoices/expense-categories/{expense_category}` (rename; only `name`) · `POST /v1/companies/{company}/purchase-invoices/expense-categories/{expense_category}/archive` · `POST /v1/companies/{company}/purchase-invoices/expense-categories/{expense_category}/restore` |
| Activities of the company | `GET /v1/companies/{company}/activities` (scope `purchase_invoices:read`; the whole list under `data`, not paginated: the main one first and the archived ones last, each with `vat_deduction` (`full` or `none`), `is_main` and `archived_at`; empty until the company registers a second one). Read-only: they are managed in the app |
| Filter expenses | `GET /v1/companies/{company}/purchase-invoices` takes `expense_category_id`: a category id, archived ones included, or `none` for the expenses without category; `activity_id`: an activity id, archived ones included, or `none` for the expenses that have no activity and are not shared; and `is_common_expense`. An unknown or foreign id gives an empty page, never an error |
| Fixed assets | `GET /v1/companies/{company}/fixed-assets` (cursor, forward only; filters `status`, `asset_type`, `purchase_invoice_id`, `search`) · `POST /v1/companies/{company}/fixed-assets` · `GET /v1/companies/{company}/fixed-assets/{fixed_asset}` (with `plan` and `history`) · `PATCH /v1/companies/{company}/fixed-assets/{fixed_asset}` · `POST /v1/companies/{company}/fixed-assets/{fixed_asset}/dispose` · `DELETE /v1/companies/{company}/fixed-assets/{fixed_asset}` |
| Modelo 130 filing mark | `POST /v1/companies/{company}/tax-reports/130/filing` (`year`, `quarter`, `filed_on`; `201` with `Location`) · `POST /v1/companies/{company}/tax-reports/130/filing/reopen` (`year`, `quarter`; `204`) · `GET /v1/companies/{company}/tax-reports/filings` (optional `year` and `quarter`; a flat list under `data`, not paginated) |
| VAT registers | `GET /v1/companies/{company}/vat-registers/{book}/summary` (`year`, optional `quarter` and `accumulated`) · `POST /v1/companies/{company}/vat-registers/{book}/export` (`year`, optional `quarter` and `file_format`) |

- **Two percentages, two taxes.** `lines[].vat_deductible_percentage` is the share
  of the VAT of a line that is deducted in the Modelo 303; `deductible_percentage`,
  on the expense, is the share of the whole expense that counts for personal income
  tax (IRPF) in box `[02]` of the Modelo 130, and never changes the VAT. Neither
  changes the `total` or what the supplier is paid. A partly deductible expense is
  **one line with its share**: never split it into a deductible line and a
  non-deductible one.
- **The activity proposes the VAT share.** An expense belongs to one activity
  (`activity_id`, an active one), is shared by several (`is_common_expense: true`)
  or has none; sending both is refused. A line that sends neither `vat_deductible`
  nor `vat_deductible_percentage` takes the proposal: all the VAT or nothing,
  according to the `vat_deduction` of the activity, and, in a shared expense of a
  company with activities of both kinds, the percentage the company has set in the
  app for the year of `issued_on`. The expense keeps that percentage in
  `common_vat_percentage`, which is read-only. Without an activity, all the VAT is
  deducted, as before, unless the company has active activities and all of them
  have `vat_deduction` `none`: then a new expense deducts none. When the company
  has two or more active activities, let the
  person choose: do not default to the main one, and do not hard-code a percentage.
- **`null` is not 100.** A `null` `vat_deductible_percentage` means that nobody
  stated a share, and then `vat_deductible` decides (all or nothing). A `PATCH` that
  sends `lines` replaces them, so carry both fields of each line exactly as you read
  them: with `vat_deductible` alone a partial share is lost. On a `PATCH`, an omitted
  `activity_id` keeps the activity and `null` removes it; assigning an activity
  clears the shared mark, and the other way round.
- **Errors of the activity and the shares**, on
  `POST /v1/companies/{company}/purchase-invoices` and
  `PATCH /v1/companies/{company}/purchase-invoices/{purchase_invoice}`:
  `422 common_vat_percentage_required` (a shared expense needs the percentage of its
  year and the company has not set it: the person sets it in the app, or you send
  the share of every line), `422 vat_deductibility_conflict` (`vat_deductible` and
  the percentage of a line contradict each other; it carries `line_index`),
  `422 business_rule_violation` with `"subcode": "invalid_expense_activity"` (an
  archived activity, or an activity on a shared expense) and
  `400 parameter_unknown` when you change `common_vat_percentage`; sending back the
  value you read is accepted.

  ```json
  { "supplier_id": "<contact id>", "external_invoice_number": "F-2026-118",
    "issued_on": "2026-11-10", "activity_id": "<activity id>",
    "deductible_percentage": 100,
    "lines": [{ "description": "Camera rental", "quantity": 1, "unit_price": "200.00",
                "tax_rate": 21, "vat_deductible_percentage": 50 }] }
  ```

  The line carries 42.00 of VAT, of which 21.00 are deducted, and the `total` is
  242.00.
- **Omitting `operation_class` is no longer a fixed `corriente`.** The field
  (`corriente`, `bien_inversion`, `importacion`, `intracomunitaria` or `isp`)
  decides which boxes of the Modelo 303 take the input VAT of the expense. When
  `POST /v1/companies/{company}/purchase-invoices` omits it (or sends `null`),
  Factuarea proposes it from the supplier's country and tax identification: for
  example `intracomunitaria` for a supplier from another EU member state with a
  VAT number, `corriente` for a Spanish one from the peninsula or the Balearic
  Islands, and `corriente` as the fallback when there is not enough data (no
  supplier, an EU supplier without VAT number, the Canary Islands, Ceuta and
  Melilla). The expense answers `operation_class_source`: `explicit` (you sent
  it), `supplier_country` (derived), `default` (fallback) or `null` (created
  before the field existed). A proposal is a default, not tax advice: an
  integration that needs a given class, for example `isp` for a domestic reverse
  charge, **sends it**; code that relied on the old implicit `corriente` should
  send it too. On `PATCH /v1/companies/{company}/purchase-invoices/{purchase_invoice}`,
  omitting the field keeps the stored class and source, a class is stored as
  `explicit`, and `null` stores `corriente` with source `default` (it does not
  propose). Only a draft expense accepts a change of class.
- **A line that is an investment good carries a `fixed_asset` block** in the
  `lines[]` of `POST /v1/companies/{company}/purchase-invoices` or of the
  `PATCH`: `asset_type` (one of the 13 codes of the catalogue), `in_service_from`
  (`YYYY-MM-DD`), `depreciation_rate` (yearly %, never above the maximum of the
  type: `422 fixed_asset_rate_exceeds_type_maximum`), `business_use_percent` and
  an optional `name`. The server derives the amortizable value from the line and
  ignores any value you send; a line without the block creates no asset and
  counts in full as an expense. The asset is amortized in straight line and its
  quota enters the Modelo 130 of each quarter. When a `PATCH` resends `lines`,
  send the block of each asset **with its `id`** to keep it; a line without the
  block, or without the `id`, removes the old asset, and omitting `lines` keeps
  them all. The domain `422`s of the block carry `line_index`, the zero-based
  position of the line, next to `param`; they are additive and can be ignored.
- **Declared quotas are frozen.** A quarter marked `declared` in the `plan` of an
  asset is already in a filed Modelo 130 and never changes. An asset with
  declared quotas cannot be deleted (`422 fixed_asset_has_declared_quotas`:
  dispose of it instead), and neither can it be removed by editing, deleting,
  cancelling or returning to draft its expense (`422
  purchase_invoice_has_declared_fixed_asset_quotas`).
- **`dispose` and `DELETE` of an asset are irreversible and `Idempotency-Key` is
  required** on both, and on the VAT register export; a missing one is `422
  idempotency_key_required`. `dispose` takes `disposed_on` and `reason`
  (`disposal` or `sale`); `sale_amount` is required with `sale` and rejected with
  `disposal`. The other writes accept the header and should send it.
- **The filing mark is the integrator's declaration**: Factuarea does not file
  the Modelo 130 with the AEAT. `filed_on` must be after the last day of the
  quarter and not in the future (`422 tax_report_filing_date_invalid`); a quarter
  already marked is `422 tax_report_already_filed`. Marking fixes the
  amortization quotas up to that quarter in the model already filed. Reopening
  works only on the last filed quarter of the year (`422
  tax_report_reopen_blocked`; `404 tax_report_filing_not_found` without a mark).
  The Modelo 130 generated through v1 carries box `[02]` already summed with the
  amortization and with the VAT that is not deducted, which counts in expenses with
  an activity, shared or with a stated VAT share, and in every expense issued from
  1 January 2027: the split between invoices, non-deducted VAT and amortization
  exists only in the app, not in the API.
- **The fourth-quarter Modelo 303 adjusts the shared expenses.** Once the company
  has set the final percentage of the year in the app, box [44] corrects what those
  expenses deducted during the year. `totals.resultadoLiquidacion` of
  `POST /v1/companies/{company}/tax-reports/preview` already includes it, with no
  key of its own, so do not recompute the result from the other totals.
- **The export streams the file** as an attachment, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
  or `text/csv`, not as JSON. `book` is `issued`, `received` or
  `investment_goods`; the file is always accumulated from 1 January, and with
  `xlsx` (the default, the official AEAT format) it holds the three sheets and
  `book` is only validated, while `csv` exports the book requested. The cap
  counts the rows of all the sheets (`422 export_limit_exceeded`); no rows is
  `422 insufficient_data_for_report`; an issued invoice without recipient
  identification is `422 vat_register_entry_incomplete`.
- **Additive fields to tolerate**: `operation_class_source`, `activity_id`,
  `is_common_expense` and `common_vat_percentage` and, per line,
  `vat_deductible_percentage` and `fixed_asset` (`null` or a summary of the asset)
  on every expense, including the `data.object` of webhook events and deliveries;
  `archived_at` on categories; and
  `totals.baseInversion` and `totals.cuotaInversion` (boxes [30] and [31]) in
  `POST /v1/companies/{company}/tax-reports/preview` for the Modelo 303.

→ **`factuarea-implement`** for the calls, **`factuarea-audit`** before
production, **`factuarea-upgrade`** if existing code relied on the implicit
`corriente`, reads `vat_deductible` as "all of the VAT" or resends expense lines.

**"I want my shop or ERP to create orders, serve them, receive goods, move stock and process returns."**
These are the ERP families, included from the Avanzado plan upwards (below it,
`403 feature_not_available_in_plan`). Scopes follow the family —
`sales_orders:*`, `purchase_orders:*`, `goods_receipts:*`, `warehouses:*`,
`stock_transfers:*`, `stock_reservations:*`, `fulfilment:*`, `carriers:*`,
`returns:*` and `storefront_keys:*`, each with `read` and `write`, a
`transition` where the family has a lifecycle, and `send` and `delete` on orders —
while the stock availability and ledger reads use `products:read`.

| Group | Operations |
| --- | --- |
| Sales orders | `POST /v1/companies/{company}/sales-orders` · `GET /v1/companies/{company}/sales-orders/{sales_order}` · `PATCH /v1/companies/{company}/sales-orders/{sales_order}` (only what you send; once confirmed it admits delivery changes and notes, and `editable_sections` says what) · `PATCH /v1/companies/{company}/sales-orders/{sales_order}/shipping-address` · `PATCH /v1/companies/{company}/sales-orders/{sales_order}/buyer` · `POST /v1/companies/{company}/quotes/{quote}/convert-to-sales-order` and `POST /v1/companies/{company}/proformas/{proforma}/convert-to-sales-order` |
| Serve and invoice | `GET /v1/companies/{company}/sales-orders/{sales_order}/serving-plan` (read-only) · `POST /v1/companies/{company}/sales-orders/{sales_order}/confirm` · `POST /v1/companies/{company}/sales-orders/{sales_order}/convert-to-delivery-note` · `POST /v1/companies/{company}/sales-orders/{sales_order}/convert-to-delivery-notes` (one per warehouse, all or nothing) · `POST /v1/companies/{company}/sales-orders/{sales_order}/convert-to-invoice` · `POST /v1/companies/{company}/sales-orders/{sales_order}/close` · `POST /v1/companies/{company}/sales-orders/{sales_order}/cancel` |
| Purchasing | `POST /v1/companies/{company}/purchase-orders` · `POST /v1/companies/{company}/purchase-orders/{purchase_order}/confirm` · `POST /v1/companies/{company}/purchase-orders/{purchase_order}/send` · `GET /v1/companies/{company}/purchase-orders/{purchase_order}/receiving-plan` · `POST /v1/companies/{company}/purchase-orders/{purchase_order}/receipts` · `POST /v1/companies/{company}/goods-receipts/{goods_receipt}/post` · `GET /v1/companies/{company}/purchase-orders/{purchase_order}/match` · `POST /v1/companies/{company}/purchase-reorder-suggestions/preview` and `POST /v1/companies/{company}/purchase-reorder-suggestions/accept` |
| Warehouses and stock | `POST /v1/companies/{company}/warehouses` · `GET /v1/companies/{company}/stock-availability` · `POST /v1/companies/{company}/stock-reservations` · `POST /v1/companies/{company}/stock-transfers`, then `POST /v1/companies/{company}/stock-transfers/{stock_transfer}/dispatch` and `POST /v1/companies/{company}/stock-transfers/{stock_transfer}/receive` · `GET /v1/companies/{company}/stock-movements` (the ledger of the whole company; `GET /v1/companies/{company}/products/{product}/stock-movements` stays as the one of a product) |
| Fulfilment | `GET /v1/companies/{company}/delivery-notes/picking-queue` · `POST /v1/companies/{company}/delivery-notes/{delivery_note}/picking-list` · `POST /v1/companies/{company}/delivery-notes/{delivery_note}/picking-lines/{picking_line}/pick` · `POST /v1/companies/{company}/delivery-notes/{delivery_note}/packages` · `PATCH /v1/companies/{company}/delivery-notes/{delivery_note}/shipment` · `POST /v1/companies/{company}/delivery-notes/{delivery_note}/fulfilment-status` · the carrier master under `/v1/companies/{company}/carriers` |
| Returns | `GET /v1/companies/{company}/returns/origins` · `GET /v1/companies/{company}/returns/returnable-lines` · `POST /v1/companies/{company}/returns` · `POST /v1/companies/{company}/returns/{return}/approve` · `POST /v1/companies/{company}/returns/{return}/receive` · `GET /v1/companies/{company}/returns/{return}/refund-preview` · `POST /v1/companies/{company}/returns/{return}/refund` |

- **Irreversible means `Idempotency-Key` is required.** Confirming a sales order,
  closing, cancelling or converting it, sending an order, dispatching or receiving
  a transfer, posting a goods receipt, a refund, each import, the deletes and the
  rotation or revocation of a storefront credential are marked `x-irreversible` in
  the spec. Without the header they answer `422 idempotency_key_required`; with
  it, a replay returns the stored result with `Idempotent-Replayed: true`.
  Confirming a *purchase* order is not on that list.
- **Quantities and amounts in responses are decimal strings** (`"10.0000"`): keep
  them as strings or in a decimal type, never as floats.
- **Imports.** Four entities load from a file — warehouses, opening stock
  (`warehouse-stock`), sales orders and purchase orders — each with
  `GET …/import/template`, `POST …/import/preview` (it writes nothing),
  `POST …/import`, `GET …/imports/{id}` and `GET …/imports/{id}/errors.csv`, all
  under `/v1/companies/{company}/<entity>/`. The import answers `201` when it
  runs inside the request (up to 200 rows) or `202` when it is queued, always with
  a `Location` to its status; rows that fail validation go to the report and never
  stop the rest; a second import of the same entity while one runs is
  `409 import_in_progress`.
- **Task links and the DeCA.** The `entity_type` of a task link
  (`GET /v1/companies/{company}/tasks/linked`,
  `POST /v1/companies/{company}/tasks/{task}/entity-links` and the `entity_link`
  of task creation) has fourteen values: the nine that already existed (invoices,
  quotes, pro-formas, delivery notes, expenses, recurring invoices, contacts,
  products and employees) plus `sales_order`, `purchase_order`, `return_order`,
  `goods_receipt` and `stock_transfer`. `POST /v1/companies/{company}/transport-documents` (and its
  update and modify) accepts `stock_transfer_ids` and
  `shipments[].stock_transfer_id` and only ever proposes a **draft**: issuing is
  its own step.
- **Orders and the PDF library.** `sales-order` and `purchase-order` are values of
  `document_type`, with the same presentation operations as a delivery note
  (`GET` and `PATCH` of `…/{sales-orders|purchase-orders}/{id}/presentation`,
  `GET …/presentation-history`, `POST …/presentation-revisions`). The
  presentation is retained once: when a sales order is confirmed, or at the first
  send of a purchase order. The operations of the orders take no presentation
  field and no precondition, so choose the template first.
- **The storefront has two lanes.** The merchant manages credentials with
  `/v1/companies/{company}/storefront-keys` (`storefront_keys:*`; rotating and
  revoking are irreversible). The shopper lane (`/v1/companies/{company}/storefront/…`:
  catalog, prices, availability, session, order, payment and tracking) takes the
  publishable key `sf_pk_…` and is meant for a browser.
- **Tolerate what grows.** The fourteen task-link types, `sales-order` and
  `purchase-order` in the presentation `document_type`, new stock movement
  `reason` values (`initial`, `stock_transfer_cancelled`) and the `paused` store
  status are additive values: an exhaustive `switch` with no default breaks on
  them.

The ERP publishes its own events (`sales_order.confirmed`, `purchase_order.overdue`
and the families of warehouses, transfers, reservations, fulfilment and returns):
take their names from the event catalog, not from memory.
→ **`factuarea-implement`** for the calls, **`factuarea-webhooks`** for the
receiver, **`factuarea-audit`** before production.

**"I want to read bank statements, reconcile movements, collect or pay with SEPA, or see my cash forecast."**
Banking and treasury, all on the company axis, in the modules `banking` and
`sepa_remittances` (plans and caps above).

| Group | Operations |
| --- | --- |
| Accounts and connections | `GET /v1/companies/{company}/bank-accounts` · `POST /v1/companies/{company}/bank-accounts` · `PATCH /v1/companies/{company}/series/{series}/collection-account` · `PATCH /v1/companies/{company}/invoices/{invoice}/collection-account` · `GET /v1/companies/{company}/bank-institutions` · `POST /v1/companies/{company}/bank-connections/authorizations` · `GET /v1/companies/{company}/bank-connections/{connection}/accounts` · `POST /v1/companies/{company}/bank-connections/{connection}/accounts/{account}/link` (here `{account}` is an account of that connection, not yours) · `POST /v1/companies/{company}/bank-connections/{connection}/sync` |
| Statements and import | `POST /v1/companies/{company}/bank-statements/import/preview` · `POST /v1/companies/{company}/bank-statements/import` · `GET /v1/companies/{company}/bank-statements` · `GET /v1/companies/{company}/bank-statements/{bank_statement}` |
| Transactions and attachments | `GET /v1/companies/{company}/bank-transactions` (filters by `status`, `direction`, amounts, dates, `q`, `tag` and `proposal`) · `GET /v1/companies/{company}/bank-transactions/{bank_transaction}` · `POST /v1/companies/{company}/bank-transactions` (manual cash movement) · `PATCH /v1/companies/{company}/bank-transactions/{bank_transaction}` · `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/split` · `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/ignore` · `POST /v1/companies/{company}/bank-transactions/export` · `GET /v1/companies/{company}/bank-transactions/{bank_transaction}/attachments` · `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/attachments` |
| Reconciliation | `GET /v1/companies/{company}/bank-transactions/{bank_transaction}/reconciliation-suggestions` · `POST /v1/companies/{company}/bank-reconciliations/preview` (writes nothing) · `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/reconcile` · `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/unreconcile` · `GET /v1/companies/{company}/bank-transactions/{bank_transaction}/allocations` · `POST /v1/companies/{company}/bank-reconciliation-batches` · `GET /v1/companies/{company}/bank-reconciliation-batches/{batch}` |
| Rules and expense capture | `GET /v1/companies/{company}/bank-rules` · `POST /v1/companies/{company}/bank-rules` · `PUT /v1/companies/{company}/bank-rules/order` · `GET /v1/companies/{company}/bank-rule-proposals` · `POST /v1/companies/{company}/bank-transactions/suggest-categories` · `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/categorize` · `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/create-expense` |
| Detection and loans | `GET /v1/companies/{company}/bank-detection-findings` · `POST /v1/companies/{company}/bank-detection-findings/{finding}/confirm` · `POST /v1/companies/{company}/bank-detection-findings/{finding}/dismiss` · `GET /v1/companies/{company}/bank-internal-transfers` · `GET /v1/companies/{company}/bank-settlement-groups` · `GET /v1/companies/{company}/tax-report-payments` · `GET /v1/companies/{company}/bank-loans` · `POST /v1/companies/{company}/bank-loans` · `POST /v1/companies/{company}/bank-loans/schedule-preview` · `GET /v1/companies/{company}/bank-loans/{loan}/installments` |
| Treasury | `GET /v1/companies/{company}/treasury/overview` · `GET /v1/companies/{company}/treasury/forecast` · `GET /v1/companies/{company}/bank-position` (balances) · `GET /v1/companies/{company}/treasury/reports/real-vs-forecast` · `GET /v1/companies/{company}/treasury/reports/budget-vs-actual` · `GET /v1/companies/{company}/treasury/reports/unreconciled-aging` · `POST /v1/companies/{company}/treasury/scheduled-items` · `POST /v1/companies/{company}/treasury/scenarios` · `POST /v1/companies/{company}/treasury/budgets` · `POST /v1/companies/{company}/treasury/alert-rules` · `GET /v1/companies/{company}/treasury/detected-recurrences` |
| Mandates and batches | `GET /v1/companies/{company}/sepa-creditor-identifiers` · `POST /v1/companies/{company}/sepa-mandates` · `POST /v1/companies/{company}/sepa-mandates/{sepa_mandate}/signature-link` · `POST /v1/companies/{company}/sepa-mandates/{sepa_mandate}/signature-link/send` · `POST /v1/companies/{company}/sepa-batches` · `POST /v1/companies/{company}/sepa-batches/{sepa_batch}/items` · `POST /v1/companies/{company}/sepa-batches/{sepa_batch}/issue` · `GET /v1/companies/{company}/sepa-batches/{sepa_batch}/file` · `POST /v1/companies/{company}/sepa-batches/{sepa_batch}/send` (records that you sent it to the bank) · `POST /v1/companies/{company}/sepa-batches/{sepa_batch}/status-report` · `POST /v1/companies/{company}/sepa-batches/{sepa_batch}/close` |
| Payments | `POST /v1/companies/{company}/bank-payments/verify-payees` · `POST /v1/companies/{company}/bank-payments` · `POST /v1/companies/{company}/bank-payments/{bank_payment}/approve` · `POST /v1/companies/{company}/bank-payments/{bank_payment}/cancel` · `GET /v1/companies/{company}/bank-payments` · `GET /v1/companies/{company}/bank-payments/{bank_payment}` |

- **There is no sandbox for banking.** With a `fact_test_` key these operations
  answer `403 module_not_available_in_sandbox`, and a key for a sandbox company
  cannot be issued with banking scopes (`422 scope_not_allowed_in_sandbox`).
  Golden rule 2 cannot be followed here: build against the schemas and examples
  of the spec, and start on a live key with reads and previews.
- **Irreversible means `Idempotency-Key` is required.** The contract marks these
  27 operations `x-irreversible` and declares the header required on each. Send
  it every time: one key per intention, reused only to retry that same call.
  - Accounts, statements, transactions:
    `POST /v1/companies/{company}/bank-accounts/{bank_account}/archive`,
    `DELETE /v1/companies/{company}/bank-statements/{bank_statement}`,
    `DELETE /v1/companies/{company}/bank-transactions/{bank_transaction}` (a manual
    one) and
    `DELETE /v1/companies/{company}/bank-transactions/{bank_transaction}/attachments/{bank_transaction_attachment}`.
  - Connection: `POST /v1/companies/{company}/bank-connections/{connection}/revoke`.
  - Reconciliation:
    `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/reconcile`,
    `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/unreconcile`
    and `POST /v1/companies/{company}/bank-reconciliation-batches`.
  - Rules and capture: `DELETE /v1/companies/{company}/bank-rules/{bank_rule}` and
    `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/create-expense`.
  - Detection and loans:
    `POST /v1/companies/{company}/bank-detection-findings/{finding}/confirm`,
    `POST /v1/companies/{company}/bank-loans/{loan}/early-repayment` and
    `POST /v1/companies/{company}/bank-loans/{loan}/archive`.
  - Treasury: `DELETE /v1/companies/{company}/treasury/scheduled-items/{scheduled_item}`,
    `DELETE /v1/companies/{company}/treasury/scenarios/{scenario}`,
    `DELETE /v1/companies/{company}/treasury/budgets/{budget}` and
    `DELETE /v1/companies/{company}/treasury/alert-rules/{alert_rule}`.
  - Mandates and batches:
    `POST /v1/companies/{company}/sepa-mandates/{sepa_mandate}/revoke`,
    `POST /v1/companies/{company}/sepa-mandates/{sepa_mandate}/signature-link/regenerate`,
    `POST /v1/companies/{company}/sepa-mandates/{sepa_mandate}/signature-link/revoke`,
    `POST /v1/companies/{company}/sepa-batches/{sepa_batch}/issue`,
    `POST /v1/companies/{company}/sepa-batches/{sepa_batch}/send`,
    `POST /v1/companies/{company}/sepa-batches/{sepa_batch}/status-report`,
    `POST /v1/companies/{company}/sepa-batches/{sepa_batch}/close` and
    `POST /v1/companies/{company}/sepa-batches/{sepa_batch}/cancel`.
  - Payments: `POST /v1/companies/{company}/bank-payments` and
    `POST /v1/companies/{company}/bank-payments/{bank_payment}/approve`.

  Creating and approving a payment have demanded the key since their first
  version, with no transition window: `422 idempotency_key_required` without it.
  With a key, a repeat returns the stored result with
  `Idempotent-Replayed: true`, and the same key with different content is
  `422 idempotency_key_reused`. A `422` that asks for a confirmation
  (`filed_period_confirmation_required`, `probable_expense_confirmation_required`,
  `difference_filed_period_confirmation_required`) is not stored against the key:
  ask the person, then resend with the confirmation flag and the **same** key.
- **Scopes and channel.** `bank_accounts:*`, `bank_transactions:read|write|export`,
  `bank_balances:read`, `bank_connections:*`, `treasury:*`, `sepa_mandates:*`,
  `sepa_batches:*` and `bank_payments:*`.
  - No OAuth consent grants `bank_accounts:read`, `bank_transactions:read`,
    `bank_connections:read` or `bank_connections:write`: reading accounts or
    transactions, and anything on connections, takes an API key.
  - `bank_connections:connect`, `bank_payments:read` and `bank_payments:write` are
    privileged: `*` does not cover them, only an API key that was granted them by
    name has them, never a third-party OAuth client, and never a browser.
  - `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/create-expense`
    also needs `purchase_invoices:write` (and `contacts:write` with
    `create_supplier`); confirming a finding needs `purchase_invoices:write` or
    `tax_reports:write` when that is what it writes. Reading `bank_payment.*`
    events, or subscribing a webhook to them, needs `bank_payments:read`.
  - A credential without the scope gets `403 insufficient_scope`; a company
    whose plan lacks the module, `403 feature_not_available_in_plan`. A cap has
    its own code, such as `402 bank_rule_limit_exceeded` or
    `422 bank_connection_limit_reached`.
- **Amounts are decimal strings**, in requests and responses: never floats. The
  IBAN of a third party comes back masked; the complete one leaves only in the
  mandate PDF (`GET /v1/companies/{company}/sepa-mandates/{sepa_mandate}/pdf`) and
  in the batch file (`GET /v1/companies/{company}/sepa-batches/{sepa_batch}/file`).
  The `iban` that
  `POST /v1/companies/{company}/bank-connections/{connection}/accounts/{account}/link`
  returns is `null` without `bank_connections:read`.
- **Files are `multipart/form-data`.** A statement is imported in two steps:
  `POST /v1/companies/{company}/bank-statements/import/preview` writes nothing and
  `POST /v1/companies/{company}/bank-statements/import` creates all or nothing,
  and repeating it duplicates nothing. Attachments are uploaded to
  `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/attachments`.
  Send an `Idempotency-Key` on all three, and a fresh one every time you preview
  again: a repeated key returns the earlier report. The signed document of a
  mandate is not one of them: it is uploaded from the web application, and
  `POST /v1/companies/{company}/sepa-mandates/{sepa_mandate}/evidence` only
  records `signed_on` and `signed_place`.
- **Keep secrets at the moment they arrive, and out of logs.** The `secret` and
  `url` of a mandate signature link come only in the response that generates
  (`POST /v1/companies/{company}/sepa-mandates/{sepa_mandate}/signature-link`) or
  regenerates it: a replay returns them as `null` and no read gives them back,
  and sending the link by email needs the `secret`. The bank `url` of a
  connection authorization also comes only in the `201` that creates it. The
  `authorization_url` of a payment is there only while the order is `pending_sca`,
  also on `GET /v1/companies/{company}/bank-payments/{bank_payment}`, and is
  `null` in a replay and in webhooks: redirect the holder to it, do not store it.
- **Paying has checks of its own.** Verify the payee before ordering
  (`POST /v1/companies/{company}/bank-payments/verify-payees`, a paid query to the
  bank); a result other than `match` has to be accepted in `payee_decisions`.
  Creating the order moves no money until the holder authorizes it at their
  bank, and a batch also needs the approval of a second person
  (`POST /v1/companies/{company}/bank-payments/{bank_payment}/approve`). A
  remittance has to be issued before it can be paid: a `draft` one answers
  `422 bank_payment_remittance_not_payable`.
- **Details that are easy to get wrong.**
  - A bank connection is granted only when
    `GET /v1/companies/{company}/bank-connections/authorizations/{authorization}`
    shows `completed_at`: `status` `completed` also covers a rejected or replaced
    authorization.
  - A manual cash movement (`POST /v1/companies/{company}/bank-transactions`) takes
    `category_id` only on an outflow and has no value date of its own: it is the
    operation date, and a `value_date` you send is ignored.
  - A statement that does not add up is not an error in the preview
    (`POST /v1/companies/{company}/bank-statements/import/preview`): it answers
    `200` with `balance_check` `mismatch` and a `blocked_reason`. Do not retry it;
    confirming it answers `422 statement_balance_mismatch`.
  - `POST /v1/companies/{company}/bank-transactions/{bank_transaction}/create-expense`
    with `create_supplier` requires `counterparty_tax_id` and
    `counterparty_name`.
  - `PATCH /v1/companies/{company}/bank-loans/{loan}/installments/{installment}`
    rewrites every later pending installment, with `kind` `regular` as with any
    other: they all come back `regular`, also the ones edited before, and no
    operation previews it.
  - A loan with matched installments rejects a change of its schedule
    (`PATCH /v1/companies/{company}/bank-loans/{loan}`) with
    `422 bank_loan_installment_locked`; resending a value equal to the current
    one does not fail.
  - A finding with a `historical_before` date is confirmed
    (`POST /v1/companies/{company}/bank-detection-findings/{finding}/confirm`) only
    with `confirm_historical` `true`; otherwise it is
    `422 bank_detection_finding_not_confirmable`.
  - `POST /v1/companies/{company}/sepa-batches/{sepa_batch}/items` takes expenses
    only on a `draft` payment batch, never mixed with invoices or manual items.
  - `GET /v1/companies/{company}/treasury/forecast` with `all_items` returns up to
    1000 items, and `items_truncated` says when there were more.
- **Tolerate what grows.** The banking events (`bank_account.*`, `bank_statement.*`,
  `bank_transaction.*`, `bank_connection.*`, `bank_rule.*`, `bank_settlement.*`,
  `treasury.*`, `sepa_mandate.*`, `sepa_batch.*` and `bank_payment.*`) are
  additive values: take their names from the event catalog, not from memory, and
  give every exhaustive `switch` a default branch. `bank_settlement.detected`
  fires for any finding waiting for confirmation, not only settlements:
  `data.object.kind` says which.

→ **`factuarea-implement`** for the calls, **`factuarea-webhooks`** for the
receiver, **`factuarea-audit`** before production.

**"What do the docs say about X?"** Stay here: `factuarea docs grep "X"` to find
the sections, `factuarea docs get <path>` to read one whole. Quote what it says;
do not fill gaps from memory.

**"Can you just create the invoice for me?"** That is not an integration task —
it is operating an account, and it belongs to the other plugin. See below.

## Which plugin the user actually needs

This plugin (`factuarea-api`) is for **writing code**. It declares no MCP
server, so it costs nothing at startup and needs no OAuth: the four specialised
skills work from the SDKs, the live spec and the published docs.

If what the user wants is Claude **acting on their real account** — listing this
quarter's unpaid invoices, creating a draft for a client, checking the VeriFactu
chain, registering a webhook endpoint — that is the **`factuarea-mcp`** plugin,
which connects to `https://mcp.factuarea.com` over OAuth or an API key and
exposes the API as tools. Point them at it:

```text
/plugin install factuarea-mcp@factuarea
```

The two are **complementary**, not alternatives. A team building an integration
typically installs both: this one to write the code, that one to inspect the
account the code is writing to.

## Documentation (source of truth)

- Docs home: <https://docs.factuarea.com>
- Live OpenAPI spec: <https://api.factuarea.com/v1/openapi.json> — **root route**: it describes the whole v1 surface, so it takes no `/companies/{company}` segment
- Guides: [pagination](https://docs.factuarea.com/guides/pagination) ·
  [idempotency](https://docs.factuarea.com/guides/idempotency) ·
  [errors](https://docs.factuarea.com/guides/errors) ·
  [webhooks](https://docs.factuarea.com/guides/webhooks) ·
  [versioning](https://docs.factuarea.com/guides/versioning) ·
  [document templates](https://docs.factuarea.com/guides/document-templates) ·
  [PDF previews and artifacts](https://docs.factuarea.com/guides/pdf-template-previews) ·
  [document presentations](https://docs.factuarea.com/guides/document-presentations) ·
  [invoice business data](https://docs.factuarea.com/guides/invoice-business-data)
- Account model: [accounts and tax IDs](https://docs.factuarea.com/guides/accounts-and-nifs) ·
  [additional tax IDs](https://docs.factuarea.com/guides/additional-nifs) ·
  [granted access](https://docs.factuarea.com/guides/granted-access) ·
  [managed accounts](https://docs.factuarea.com/guides/managed-accounts) ·
  [bulk import](https://docs.factuarea.com/guides/bulk-import) ·
  [account webhooks](https://docs.factuarea.com/guides/account-webhooks)
- Banking: [bank connections](https://docs.factuarea.com/payments/bank-connections) ·
  [statement import](https://docs.factuarea.com/payments/bank-statement-import) ·
  [reconciliation](https://docs.factuarea.com/payments/bank-reconciliation) ·
  [bank rules](https://docs.factuarea.com/payments/bank-rules) ·
  [SEPA remittances](https://docs.factuarea.com/payments/sepa-remittances) ·
  [treasury forecast](https://docs.factuarea.com/payments/treasury-forecast) ·
  [bank payments](https://docs.factuarea.com/payments/bank-payments) ·
  [changelog](https://docs.factuarea.com/changelog/banking-treasury-public-api)
- SDKs: <https://docs.factuarea.com/sdks>
- CLI: <https://docs.factuarea.com/cli>
- API keys: <https://app.factuarea.com/settings/developers/api-keys>
- Support: <https://docs.factuarea.com/support> · contact: `info@factuarea.com`
