---
name: factuarea-mcp
description: Operate the Factuarea MCP server — invoicing, quotes, pro-formas, delivery notes, transport control documents (DeCA), recurring invoices & expenses, banking and treasury (bank accounts, statements and movements, the PSD2 bank connection, reconciliation, bank rules and expense capture from movements, settlement and loan detection, cash forecasts, SEPA mandates and remittances, bank payment orders), sales orders, purchase orders and goods receipts, warehouses with stock transfers and reservations, fulfilment and carriers, returns, storefront credentials, contacts (customers and suppliers are roles of one contact), products, price lists, document series, taxes, VeriFactu (AEAT), FacturaE, tax reports (Modelo 303, 130 and 347, the Modelo 130 filing mark and the VAT registers), expense categories, the economic activity of an expense and the deductible share of its VAT and IRPF, the VAT classification of expenses and fixed assets (bienes de inversión), PDF templates and per-document presentation (orders and warehouse sheets included), time tracking, tasks and projects, automations and webhooks for Spanish companies. Use this when the user has the Factuarea MCP connected (or wants to connect it) and asks Claude to read or act on their business data — search/create/send invoices, reconcile a bank movement or undo a reconciliation, issue a SEPA remittance, order a bank payment, read the cash forecast, confirm a sales order and serve it from a warehouse, post a goods receipt, move stock between warehouses, ship a delivery, process a return, manage contacts, classify an expense, assign it to an activity, deduct only part of its VAT or register an investment good, mark a Modelo 130 quarter as filed, export the VAT registers, choose or revise the PDF template of a document, issue the DeCA for a road freight transport (also proposed from shipments and stock transfers), follow tasks and projects and link them to ERP documents, import warehouses, initial stock and orders from a file, check VeriFactu, configure webhooks — and to interpret scopes, cursor pagination, tool errors (`isError` results with their `_meta` contract), ETag/CAS preconditions, pending PDFs, and test (sandbox) mode.
---

# Factuarea MCP server

Factuarea is a multi-tenant invoicing and ERP SaaS for Spanish businesses. This
plugin connects Claude Code to the **Factuarea MCP server** at
`https://mcp.factuarea.com` (HTTP transport), exposing the Factuarea public API
as MCP tools. Every tool is bound to one company and one environment, and is
gated by OAuth scopes, the company's subscription module, and feature flags.

> The canonical endpoint is the root `https://mcp.factuarea.com`; the older
> `https://mcp.factuarea.com/mcp` keeps working as a compatibility alias.

This skill is the context Claude needs to drive those tools correctly. It is a
summary — the **source of truth is the published docs** (links below). When you
need an exact tool argument, schema, or scope, read the docs; do not invent tool
names, fields or scopes.

## Connecting (two channels)

The server is the same; the difference is how you authenticate.

### Recommended: OAuth (no key handling)

The plugin declares the server **without an auth header**, so on first use the
server answers `401` and Claude Code starts the OAuth flow:

1. Run `/mcp`, pick **factuarea**, choose **Authenticate**.
2. A browser opens the Factuarea consent screen. Dynamic Client Registration
   (DCR) + PKCE happen automatically — no client id/secret to paste.
3. On the consent screen you **select the company and the environment**
   (live or test) and approve the requested scopes. Sensitive scopes (deletes,
   `invoices:void`) are shown with a warning and are **not** pre-checked.
4. Claude Code stores the token and refreshes it transparently.

This is the camino recomendado for end users: nothing secret is ever pasted into
a config file.

### Alternative: API key (the account owner's own key)

For headless setups or when the user already has a `fact_` key, connect with a
static header instead of OAuth:

```bash
claude mcp add --transport http factuarea https://mcp.factuarea.com \
  --header "Authorization: Bearer fact_live_xxxxxxxxxxxxxxxxxxxxxxxx"
```

Use a `fact_test_` key to point at the sandbox. The API surface is identical;
only the prefix changes the environment.

> If you connect with an API key header, you do **not** need the OAuth flow — the
> key authenticates every request directly.

## Channel policy — what tools you actually get

The catalog is the same set of tools, but the two channels resolve a **different
maximum reach**:

- **API key (owner's own key, scope `*`)** → the whole catalog a `*` holder
  sees, **1077 tools**. The owner is acting on their own account, so the key can
  cover everything, including the privileged operations below. The managed-account
  tools (provisioning, plan changes, ending a management) are
  **not** in that figure: they need the privileged scope `accounts:read` /
  `accounts:write`, which `*` does **not** cover, so they only appear for a key
  that carries `accounts:*`, granted by a superadmin. OAuth never grants it.
  The account-administration tools (members, invitations, NIF transfers and the
  ownership transfer) are outside the figure too: their scopes (`members:*`,
  `invitations:*`, `nif_transfers:*`, `account:owner`) must be granted one by
  one, because `*` does not cover them either.
  So are nine banking tools: `start_bank_connection`,
  `reauthorize_bank_connection` and `revoke_bank_connection`
  (`bank_connections:connect`); `verify_bank_payees`, `get_bank_payment` and
  `list_bank_payments` (`bank_payments:read`); and `create_bank_payment`,
  `approve_bank_payment` and `cancel_bank_payment` (`bank_payments:write`). `*`
  does not cover these three scopes and OAuth never grants them: only an API key
  that names the scope sees them.
- **OAuth (third-party app, curated scopes)** → **905 tools**. The remaining
  **172** are unreachable by consent: the OAuth scope catalog has no dotted
  scope that translates to them, so a third-party app can never reach them on
  the user's behalf. They fall into six groups:
  - **Account and credential administration** — `account:write`,
    `companies:read`, `companies:write`, `companies:delete`, `developers:read`,
    plus the privileged `accounts:read` / `accounts:write`. Who holds the keys
    to the account and which NIFs it has is decided by the owner from their own dashboard or with their own key,
    never by a delegated app.
    Account webhooks (`webhooks:*` at account level) and account request logs
    (`developers:read`) are the same: **API key only**.
    Bulk import of managed accounts has **no MCP tool**, by design (it is
    privileged and uploads a file, which the MCP transport does not carry): use
    the REST API.
  - **VeriFactu writes** — `verifactu:write`: creating/retrying VeriFactu
    records, editing VeriFactu settings, and uploading/activating/revoking FNMT
    certificates. VeriFactu **reads** (`verifactu:read`) stay available.
  - **Connected stores and money movement** — `stores:read`, `stores:write`,
    `woocommerce_store:write`, `shopify_store:write`, `integration_events:read`,
    `integration_events:write`, `payouts:read`, `stripe_autoinvoicing:read`,
    `stripe_autoinvoicing:write`, `emails:read`.
  - **Bank data and connection** — `bank_accounts:read`,
    `bank_transactions:read`, `bank_connections:read` and
    `bank_connections:write`: listing accounts, statements, movements,
    reconciliation suggestions and previews, bank rules, detection findings and
    loans, and reading, syncing and linking bank connections. A consent cannot
    grant them: **API key only**.
  - **Workforce actions taken on someone's behalf** — `absences:write`,
    `absences:transition`, `time_entries:write`, `work_schedules:write`.
  - **Irreversible or credential-shaped operations** —
    `delivery_notes:gdpr_forget` (forgetting a delivery-note signature audit
    trail), `automations:delete`, the deletion of tasks and projects
    (`tasks:delete`, `projects:delete`), which takes comments, attachments and
    logged time with it, and the two ERP entries: `warehouses:delete` (dropping a
    warehouse that still has stock and movements behind it) and
    `storefront_keys:read` / `storefront_keys:write` / `storefront_keys:delete`
    (managing the publishable storefront credential — same rule as the credential
    administration above).

  Everything else in the ERP surface **is** reachable by OAuth: across the six
  ERP families (sales orders, purchase orders and goods receipts, warehouses,
  fulfilment, returns and storefront credentials) only those nine tools are not
  (two under `warehouses:delete`, seven under `storefront_keys:*`). The buyer-lane
  scopes `storefront:read` / `storefront:write` are not in this list because no
  MCP tool declares them at all — that lane is the anonymous shopper's browser
  key, not an agent channel. The two reads of the product links of a connected
  store (`list_store_product_links`, `get_store_product_link`) take
  `warehouses:read`, so they are the only tools of the connected-store domain
  that consent does reach.

  In banking, consent does reach `bank_balances:read`, `bank_accounts:write`,
  `bank_transactions:write`, `bank_transactions:export`, treasury
  (`treasury:read`, `treasury:write`) and SEPA mandates and remittances
  (`sepa_mandates:read`, `sepa_mandates:write`, `sepa_batches:read`,
  `sepa_batches:write`). All of them are sensitive, reads included: shown with a
  warning and not pre-checked. An OAuth session can therefore write things it
  cannot read (see *Banking and treasury*).

  OAuth apps do reach the reading and writing of tasks and projects (the writes
  are shown with a warning and not pre-checked), the member directory
  (`users:read`) and the user's own notifications.

Beyond the channel, the tools you see in `tools/list` are further narrowed by:

- the **scopes** actually granted (a tool whose `RequiredScope` you lack is
  hidden, and invoking it returns `insufficient_scope`);
- the company's **subscription plan / module** (the six ERP modules —
  `sales_orders`, `purchase_orders`, `warehouses`, `fulfilment`, `returns` and
  `storefront_api` — come with Avanzado (`integral`) and Enterprise only, so on
  Esencial (`emprendedor`) and Profesional (`empresario`) none of their tools is
  listed). Banking and treasury need the `banking` module, which the Esencial,
  Profesional, Avanzado and Enterprise plans include; SEPA mandates and
  remittances also need `sepa_remittances`, which Esencial does not include.
  Without the module or the scope a tool is not listed: if a company on one of
  those plans lists no banking tool at all with a credential that carries the
  scopes, report that the module is not active for it. On Esencial the company's
  own bank rules are locked (creating one or accepting a proposal answers
  `402 bank_rule_limit_exceeded`, and existing rules are not applied) and bank
  payments are not included (`422 bank_payment_plan_limit_reached`, even with the
  explicit grant); and
- **feature flags**.

So an OAuth session with read-only scopes on an Esencial (`emprendedor`) plan will list far
fewer than 905 tools — that's expected, not an error.

**Discovery is `tools/list`, nothing else.** The tools a session sees depend on
its scopes, the plan and the active modules (for example the template and brand
write tools need the `pdf_templates` module, while their reads, `preview_pdf_template`
and the artifact tools do not). Do not assume a tool exists because this skill
or a guide names it: list first, and if it is missing, report which scope or
module would unlock it instead of improvising another tool. The counts below
measure the whole catalog on a given date; they never tell you what the current
session can call.

## Product terminology and stable contracts

The product calls purchases **Expenses** (ES: Gastos; CA: Despeses) and sales
**Invoices** (ES: Facturas; CA: Factures). Recognize the former names “purchase
invoices” and “sales invoices” in user requests, but use the current names in
responses. A supplier invoice is still a fiscal supporting document for an expense.
Resource names such as `purchase_invoices`, scopes, event IDs, tool names, SDK
methods and routes stay unchanged. Never invent an `expenses` resource or rename
a tool to match a display label.

## Tool domains (52)

Tools are named `<verb>_<noun>` (e.g. `search_invoices`, `create_contact`,
`mark_invoice_as_paid`). **Tools** is what an API key with scope `*` sees;
**OAuth** is what a consent grant can reach (`all` when the whole domain is
reachable). Rows marked ✦ are the ERP surface — orders, stock and fulfilment.

The catalog is **1077 tools** across **52 domains**, of which **905** are
reachable by an OAuth consent grant and **172** are API-key only. Privileged
`accounts:*` tools (managed accounts), the account-administration tools and the
nine privileged banking tools (`bank_connections:connect`,
`bank_payments:read`, `bank_payments:write`) are outside these figures: only a
credential granted those scopes sees them.

| Domain | Tools | OAuth | Scopes |
| --- | ---: | ---: | --- |
| Banking & treasury | 131 | 96 | `bank_accounts:read` *(API key only)* · `bank_accounts:write` · `bank_balances:read` · `bank_connections:read` *(API key only)* · `bank_connections:write` *(API key only)* · `bank_transactions:export` · `bank_transactions:read` *(API key only)* · `bank_transactions:write` · `purchase_invoices:write` · `sepa_batches:read` · `sepa_batches:write` · `sepa_mandates:read` · `sepa_mandates:write` · `treasury:read` · `treasury:write` |
| Purchase orders & goods receipts ✦ | 54 | all | `goods_receipts:read` · `goods_receipts:transition` · `goods_receipts:write` · `pdfs:read` · `purchase_orders:delete` · `purchase_orders:read` · `purchase_orders:send` · `purchase_orders:transition` · `purchase_orders:write` |
| Invoices | 53 | all | `invoices:delete` · `invoices:read` · `invoices:send` · `invoices:void` · `invoices:write` · `pdfs:read` |
| Tasks | 52 | 46 | `tasks:delete` *(API key only)* · `tasks:read` · `tasks:write` |
| Warehouses, stock transfers & reservations ✦ | 48 | 46 | `pdfs:read` · `products:read` · `stock_reservations:read` · `stock_reservations:write` · `stock_transfers:read` · `stock_transfers:transition` · `stock_transfers:write` · `warehouses:delete` *(API key only)* · `warehouses:read` · `warehouses:write` |
| Products | 43 | all | `products:delete` · `products:read` · `products:write` |
| Sales orders ✦ | 41 | all | `pdfs:read` · `sales_orders:delete` · `sales_orders:read` · `sales_orders:send` · `sales_orders:transition` · `sales_orders:write` |
| VeriFactu | 40 | 28 | `self_billing:read` · `verifactu:read` · `verifactu:write` *(API key only)* |
| Self-billing | 33 | all | `pdfs:read` · `self_billing:read` · `self_billing:write` |
| Contacts | 32 | all | `contacts:delete` · `contacts:read` · `contacts:write` |
| Time tracking | 29 | 17 | `payroll_exports:read` · `time_entries:read` · `time_entries:write` *(API key only)* |
| Connected stores & integrations | 28 | 2 | `integration_events:read` *(API key only)* · `integration_events:write` *(API key only)* · `payouts:read` *(API key only)* · `shopify_store:write` *(API key only)* · `stores:read` *(API key only)* · `stores:write` *(API key only)* · `stripe_autoinvoicing:read` *(API key only)* · `stripe_autoinvoicing:write` *(API key only)* · `warehouses:read` · `woocommerce_store:write` *(API key only)* |
| Delivery notes | 27 | 26 | `delivery_notes:delete` · `delivery_notes:gdpr_forget` *(API key only)* · `delivery_notes:read` · `delivery_notes:transition` · `delivery_notes:write` · `pdfs:read` |
| Absences | 25 | 10 | `absences:read` · `absences:transition` *(API key only)* · `absences:write` *(API key only)* |
| PDF templates & brands | 25 | all | `pdf_templates:read` · `pdf_templates:write` |
| Pro-formas | 25 | all | `pdfs:read` · `proformas:delete` · `proformas:read` · `proformas:send` · `proformas:transition` · `proformas:write` |
| Purchase invoices | 25 | all | `pdfs:read` · `purchase_invoices:delete` · `purchase_invoices:read` · `purchase_invoices:transition` · `purchase_invoices:write` |
| Quotes | 25 | all | `pdfs:read` · `quotes:delete` · `quotes:read` · `quotes:send` · `quotes:transition` · `quotes:write` |
| Projects | 22 | 19 | `invoices:write` · `projects:delete` *(API key only)* · `projects:read` · `projects:write` |
| Fulfilment & carriers ✦ | 21 | all | `carriers:delete` · `carriers:read` · `carriers:write` · `fulfilment:read` · `fulfilment:transition` · `fulfilment:write` · `pdfs:read` |
| Recurring invoices | 20 | all | `recurring_invoices:delete` · `recurring_invoices:read` · `recurring_invoices:transition` · `recurring_invoices:write` |
| Account NIFs & usage | 18 | 1 | `account:read` · `companies:delete` *(API key only)* · `companies:read` *(API key only)* · `companies:write` *(API key only)* |
| Automations | 18 | 17 | `automation_runs:read` · `automations:delete` *(API key only)* · `automations:read` · `automations:write` |
| Employees | 18 | all | `employees:read` · `employees:write` |
| Taxes | 18 | all | `taxes:delete` · `taxes:read` · `taxes:write` |
| Returns ✦ | 16 | all | `pdfs:read` · `returns:read` · `returns:transition` · `returns:write` |
| Series | 15 | all | `series:read` · `series:write` |
| Transport control documents (DeCA) | 15 | all | `pdfs:read` · `transport_documents:delete` · `transport_documents:read` · `transport_documents:transition` · `transport_documents:write` |
| Tax reports | 14 | all | `tax_reports:read` · `tax_reports:write` |
| Price lists | 13 | all | `price_lists:read` · `price_lists:write` |
| Webhooks & events | 13 | all | `events:read` · `webhooks:delete` · `webhooks:read` · `webhooks:write` |
| Employee seats | 12 | all | `employees:read` · `employees:write` |
| Packs | 11 | all | `packs:delete` · `packs:read` · `packs:write` |
| Work schedules | 11 | 5 | `work_schedules:read` · `work_schedules:write` *(API key only)* |
| Account webhooks | 10 | 0 | `webhooks:delete` *(API key only)* · `webhooks:read` *(API key only)* · `webhooks:write` *(API key only)* |
| Purchase scanner | 10 | all | `purchase_invoices:delete` · `purchase_invoices:read` · `purchase_invoices:write` |
| API keys | 7 | 3 | `account:read` · `account:write` *(API key only)* |
| Storefront credentials ✦ | 7 | 0 | `storefront_keys:delete` *(API key only)* · `storefront_keys:read` *(API key only)* · `storefront_keys:write` *(API key only)* |
| Additional-NIF offer redemptions | 6 | 0 | `companies:read` *(API key only)* · `companies:write` *(API key only)* |
| Fixed assets (bienes de inversión) | 6 | all | `purchase_invoices:delete` · `purchase_invoices:read` · `purchase_invoices:write` |
| Promotions | 6 | all | `promotions:delete` · `promotions:read` · `promotions:write` |
| FacturaE | 5 | all | `facturae:read` · `facturae:write` |
| PDF previews & artifacts | 5 | all | `pdf_templates:read` · `pdfs:read` |
| Company account | 4 | 3 | `account:read` · `account:write` *(API key only)* |
| Developer settings & request logs | 4 | 0 | `developers:read` *(API key only)* |
| Emails | 3 | 0 | `emails:read` *(API key only)* |
| Holidays | 3 | all | `holidays:read` |
| Notifications | 3 | all | `notifications:read` · `notifications:write` |
| Presence | 3 | all | `presence:read` |
| Users | 2 | all | `users:read` |
| Agenda | 1 | all | `tasks:read` |
| Consolidated panel (gestoría) | 1 | 0 | `companies:read` *(API key only)* |

The rows are **measured, not hand-maintained**: the domain is the
`App\Mcp\Tools\<Domain>` namespace of every tool the public MCP server actually
publishes, and the scopes are those tools' declared `RequiredScope` (plus any
second scope a tool always checks), counted
through the same code path that answers `tools/list` for a reference holder
(enterprise plan, scope `*`; `php artisan public-api:export-stats`). Measured
**2026-12-22**, with the ERP families (orders, warehouses and stock, fulfilment,
returns, storefront credentials), the expense category, fixed asset, filing
mark and VAT register tools, and banking, treasury and SEPA (counted with the
`banking` module active: a company without it lists none of them). Every scope
belongs to the closed scope catalog of the contract: the ERP brought its own
(`sales_orders:*`, `purchase_orders:*`,
`goods_receipts:*`, `warehouses:*`, `stock_reservations:*`, `stock_transfers:*`,
`fulfilment:*`, `carriers:*`, `returns:*` and `storefront_keys:*`), while the
expense tools reuse `purchase_invoices:*` and `tax_reports:*`. Banking brought
its own too (`bank_accounts:*`, `bank_transactions:*`, `bank_balances:read`,
`bank_connections:*`, `treasury:*`, `sepa_mandates:*`, `sepa_batches:*` and
`bank_payments:*`). `clients:*` and
`suppliers:*` are no longer in it, which is why those two rows are gone.
`preview_pdf_template` needs two scopes at once (`pdfs:read` and
`pdf_templates:read`). Two banking tools check a second scope when they run, so
they are listed without it and then answer `403 insufficient_scope`:
`create_expense_from_bank_transaction` (`purchase_invoices:write`, plus
`contacts:write` with `create_supplier`) and `confirm_bank_detection_finding`
(`purchase_invoices:write` or `tax_reports:write`, by kind of finding).

Some tools also need a module of the company's plan, on top of the scope:

| Module | Tools |
| --- | --- |
| `pdf_templates` | the 14 writes of the template and brand library (`create_`, `update_`, `duplicate_`, `archive_`, `restore_` and `publish_…_revision` of `pdf_template` and `pdf_commercial_identity`, `set_pdf_template_defaults`, `set_pdf_template_contact_default`, `upload_pdf_template_asset`); its reads do not |
| `series_settings` | `assign_series_pdf_template` |
| `invoices`, `quotes`, `proformas`, `delivery_notes` | the presentation tools of that document (`get_`, `list_`, `assign_`, `revise_…_presentation`), plus `list_invoice_administrative_revisions` and `revise_invoice_administrative_routing` for invoices |
| `sales_orders` | the sales order tools, their presentation tools included (Avanzado and Enterprise) |
| `purchase_orders` | the purchase order tools and the goods receipt tools (`goods_receipts:*` has no module of its own), the reorder suggestions and the purchase invoice match tools (Avanzado and Enterprise) |
| `warehouses` | the warehouse, location, stock reservation and stock transfer tools, with the import of warehouses and initial stock; the four stock availability reads follow `products` instead (Avanzado and Enterprise) |
| `fulfilment` | the picking, package, shipment and shipping label tools of a delivery note, and the carriers (Avanzado and Enterprise) |
| `returns` | the return tools (Avanzado and Enterprise) |
| `storefront_api` | the storefront credential tools (Avanzado and Enterprise) |
| `facturae` | `send_invoice_to_face`, `cancel_face_submission`, `get_face_submission`, `list_invoice_face_submissions`, `get_invoice_facturae_link` |
| `recurring_invoices` | `generate_recurring_invoice` |
| `control_horario` | the `*_employee_batch` tools and the `*_employee_seat_offer_redemption` tools |
| `gestoria` | the `*_gestoria_seat_offer_redemption` tools |
| `banking` | the account, statement, movement, bank connection, reconciliation, rule, detection, loan, treasury and bank payment tools |
| `sepa_remittances` | the creditor identifier, mandate, signature link and SEPA batch tools (they need `banking` too; not on Esencial) |

`update_series` edits a series under the fiscal guards of the
numbering: the code and mask are fixed once documents exist, the purpose once it
has an invoice, and all numbering fields lock when the AEAT accepts a record; a
series is never deleted, archive it.

PDF downloads, PDF artifacts and payment receipts use the transversal
`pdfs:read` scope; activity/event logs use `events:read`. Choosing or revising
the presentation of a document uses the scopes the document already has
(`invoices:write`, `quotes:write`, `proformas:write`, `delivery_notes:write`,
`series:write`).

On the company account, the catalogue of personalization templates
(`get_account_personalization_templates`) returns `document_types` for each
template. The PDF of sales orders and purchase orders (`get_sales_order_pdf`,
`get_purchase_order_pdf`) is produced with the PDF template library like any
other document: see *PDF templates, presentation and artifacts*.

The counts above are a snapshot and the catalog grows. **Discover the tools at
runtime with `tools/list`**: it is the authoritative list for the current
session, and a tool missing from this table is not missing from the server. For
example, `list_company_activities` (*Company account* domain,
`purchase_invoices:read`, reachable by OAuth) is newer than that measurement, so
no count above includes it.

### PDF templates, presentation and artifacts

The company keeps a library of PDF **templates** and **commercial identities**
(brands), and every invoice, quote, pro-forma, delivery note, sales order and
purchase order has a **presentation**: which template, brand and paper format
its PDF uses. Concepts
and exact fields live in the guides:
[templates](https://docs.factuarea.com/guides/document-templates) ·
[previews and artifacts](https://docs.factuarea.com/guides/pdf-template-previews) ·
[document presentations](https://docs.factuarea.com/guides/document-presentations) ·
[invoice business data](https://docs.factuarea.com/guides/invoice-business-data).
Tool families (names as in `tools/list`; read each input schema before calling):

| Family | Tools | Scopes |
| --- | --- | --- |
| Template library | `list_pdf_templates`, `get_pdf_template`, `create_pdf_template`, `update_pdf_template` (name and description only), `publish_pdf_template_revision`, `duplicate_pdf_template`, `archive_pdf_template`, `restore_pdf_template`, `get_pdf_template_impact`, `get_pdf_template_revision` | `pdf_templates:read` / `:write` |
| Brands | the same verbs with `pdf_commercial_identity` / `pdf_commercial_identities` (`create_`, `update_`, `publish_…_revision`, `archive_`, `restore_`, `get_…_impact`, `get_…_revision`, `list_`, `get_`) | `pdf_templates:read` / `:write` |
| Defaults and assets | `get_pdf_template_defaults`, `set_pdf_template_defaults`, `get_pdf_template_contact_default`, `set_pdf_template_contact_default`, `upload_pdf_template_asset`, `get_pdf_template_asset`. `set_pdf_template_defaults` also admits the «control documents» default (`type_defaults` entry `transport-document` / `complete`), which only accepts templates whose `document_kind` is `transport-document` (control templates, so `commercial` ones are rejected), and every version in `get_transport_document` carries a read-only `presentation` with the design it was painted with | `pdf_templates:read` / `:write` |
| Series template | `get_series_pdf_template`, `assign_series_pdf_template` (needs the `series_settings` module) | `series:read` / `series:write` |
| Document presentation | `get_invoice_presentation`, `list_invoice_presentations`, `assign_invoice_presentation`, `revise_invoice_presentation` and the same four for `quote`, `proforma`, `delivery_note`, `sales_order` and `purchase_order` (`get_quote_presentation`, `list_delivery_note_presentations`, `revise_proforma_presentation`, `assign_sales_order_presentation`, `get_purchase_order_presentation`, …); `list_invoice_administrative_revisions`, `revise_invoice_administrative_routing` | the document's own scopes (and its module) |
| Preview and artifacts | `preview_pdf_template`, `prepare_pdf_artifact`, `render_pdf_artifact`, `get_pdf_artifact`, `read_pdf_artifact` | `pdfs:read` (+ `pdf_templates:read` for the preview) |

Rules that keep you out of trouble:

- **Never guess the library state.** List templates and read the document's
  presentation (`get_*_presentation`) before assigning anything. The state tells
  you `can_select`, `can_revise` and the versions to send back.
- **Versions replace headers.** MCP has no `If-Match`: send `expected_version`
  (or `expected_selection_version` on a document create/update) as the tool
  argument, taken from the last read. Publishing, archiving and restoring a
  template or brand also asks for the `expected_impact_fingerprint` of
  `get_*_impact`: read the impact first, show the user which defaults, series,
  contacts or recurring invoices it touches, and only then call. Archive takes
  one decision per association; do not invent them.
- **Recovering from a precondition failure.** `412` (tag mismatch) and `409`
  (`*_version_conflict`, `pdf_presentation_conflict`, `pdf_library_impact_conflict`)
  mean the state moved after you read it: read again, re-evaluate whether the
  user's intent still holds, then retry with the fresh version. Do not loop with
  the old value and never "fix" it by guessing a higher number. `409
  pdf_presentation_context_changed` means the document, template or brand changed
  after the preview: preview again.
- **`428` is a request for proof, not an error to bypass.** Issuing, sending,
  or accepting a document can answer
  `pdf_presentation_precondition_required` when revisioned presentation is active
  for the company. Call `preview_pdf_template` with `source.kind:
  "persisted_draft"` and the `document_id`, then pass the seven fields it returns
  (`expected_selection_version`, `expected_source_token`,
  `expected_preview_context_fingerprint`, `expected_template_revision_id`,
  `expected_commercial_identity_revision_id`, `purpose`, `format`) as the send or
  issue tool's schema declares them. Show the user what will be delivered first.
  The bulk send and bulk status tools of quotes, pro-formas and delivery notes take
  `presentation_preconditions` as a map from each document UUID (it must be in `ids`)
  to its own seven-field precondition, with `purpose` `complete` and `format` `a4`;
  for delivery notes only when delivering.
  `accept_quote` and `accept_proforma` need the seven fields only for the
  document's **first capture**. One that already has a retained capture (shared
  as a draft, for example) is accepted without them; pass the capture the user
  reviewed as `expected_presentation_uuid` if you have it, and a `409
  pdf_presentation_conflict` then means it is no longer the current one: read
  again and ask, nothing was written.
  If the company has not activated revisioned presentation, those arguments are
  ignored and the call behaves as before; the visual actions themselves (assign or
  revise a presentation, artifacts) answer `422 pdf_presentation_not_ready`, which
  is a company state, not something to retry.
- **Omitted is not `null`.** On updates an absent field keeps its value and an
  explicit `null` clears it (`pdf_template_id: null` goes back to inheriting;
  `payment_terms: null` removes the schedule of a draft; `[]` means explicitly no
  schedule). Send `null` only when the user asked to clear. Business data of an issued invoice is frozen; only its administrative
  routing can be revised.
- **With instalments, `due_on` is the last one.** When an invoice has a
  non-empty `payment_terms`, it falls due on the date of its last instalment:
  send that date as `due_on` in `create_invoice`, and in `update_invoice` either
  send it or omit `due_on` while replacing `payment_terms` so it is taken from the
  schedule. A draft stores a different date, but issuing it (`issue_invoice`, or
  `create_invoice` with issuing options), scheduling it (`schedule_invoice`) or
  rescheduling it (`reschedule_invoice`) answers
  `422 invoice_due_date_not_last_instalment`. Nothing changes: the invoice stays
  a draft, or keeps its scheduled date. Fix `due_on` or the instalment dates and
  try again. `duplicate_invoice` dates the new draft today and moves every
  instalment by the days between both issue dates, each keeping its amount, so
  `due_on` is the last moved instalment: review the dates with the user before
  issuing the copy.
- **Assets travel as base64.** `upload_pdf_template_asset` takes `kind`
  (`logo` or `imago`), `image_base64` (JPEG, PNG or WebP, at most 2048 KiB once
  decoded), `mime` and `filename`; REST uses `multipart/form-data` for the same
  operation (`POST /v1/companies/{company}/pdf-templates/assets`). Do not paste a large image through
  the conversation: if it does not fit, tell the user to upload it with the REST
  API or the dashboard and give you the `asset id`.
- **Brands on dark backgrounds and brand size.** A brand revision
  (`create_pdf_commercial_identity`, `publish_pdf_commercial_identity_revision`,
  or the unsaved brand of `preview_pdf_template`) can carry a version of each
  image for dark backgrounds: `logo_dark_asset_id` (an asset of kind `logo`,
  only next to `logo_asset_id`) and `brand_image_dark_asset_id` (kind `imago`,
  only next to `brand_image_asset_id`). Without one, on a dark background where
  the brand does not contrast, `dark_background_fallback` decides: `silhouette`
  (the default, a white silhouette drawn automatically) or `plate` (the brand on
  a light plate). `brand_size` (`small`, `medium` by default, or `large`) is the
  brand's default size, and a template uses it when its `branding.size` is
  `inherit`, the default for new templates; a template that sets its own size
  keeps it. Offer these only when the user asks about dark designs or logo size;
  never upload a dark version they did not provide.
- **PDFs can be pending.** `get_*_pdf` and `render_pdf_artifact` may answer a
  non-ready state (`prepared`, `queued`, `processing`) with `retry_after` seconds,
  not the file. Wait that long, repeat the same read (`get_pdf_artifact`) and stop
  after a bounded number of attempts; do not call `prepare_pdf_artifact` or
  `render_pdf_artifact` again to speed it up. A `get_*_pdf` whose earlier render
  failed in a way that can be retried claims it again by itself instead of
  repeating the old failure: it answers `queued`, the download link or the new
  outcome, so repeat the same call after `retry_after`, bounded.
  `failed` with `error.retryable: true` in `get_pdf_artifact` is the only case for
  a new `render_pdf_artifact` with a new `idempotency_key`. Terminal: a PDF that
  no render can produce fails with its code and `http_status` `500`
  (`pdf_engine_profile_unavailable`, `pdf_payload_resource_unavailable`,
  `pdf_image_resource_unavailable`, `pdf_original_unavailable`,
  `pdf_original_corrupt` or `pdf_original_layout_unavailable`), and
  `pdf_signature_personal_data_forgotten` (`410`).
  `read_pdf_artifact` returns an authorized link, not bytes. A preview expires
  after 24 hours and is never the official PDF. The PDFs of orders and warehouse
  sheets are the exception: they come back in the same response (see *Orders in
  the library*).
- **Public links.** `update_*_public_link` with `action: "publish"` requires
  `publication_context` (`presentation_id` and `expected_binding_version` from the
  document's `presentation` block). Hand the user `publication.public_url` exactly
  as returned, and only when `publication.state` is `ready`; never build a URL
  from an id. Treat every `download_url` the same way. The link's own `url` has
  no version selector and opens the latest version shared publicly, so it
  follows each new publication; `publication.public_url` pins one version. Give
  the user the one that matches what they asked for. The link of a sales order
  (`update_sales_order_public_link`) takes `revoke`, `activate`, `extend` or
  `reset`, never `publish`.
- **FACe.** `send_invoice_to_face` (module `facturae`) creates a durable attempt
  identified by `submission_id`. If it fails with `face_transmission_failed`,
  `face_submission_completion_failed` or answers `409
  face_transmission_uncertain`, the invoice may already be at FACe: **do not call
  it again blindly and do not make up a new `submission_id`**. Keep the
  `attempt_id` from `error.details`, read the attempt with `get_face_submission` /
  `list_invoice_face_submissions` and act on its `status` (see the
  [FACe guide](https://docs.factuarea.com/guides/face-invoicing)). A
  `transmission_uncertain` attempt is reconciled by Factuarea; the user contacts
  support.
- **Orders in the library.** `sales-order` and `purchase-order` are values of
  `document_type` in the library tools (`list_pdf_templates`,
  `create_pdf_template`, `publish_pdf_template_revision`,
  `set_pdf_template_defaults`, `get_pdf_template_contact_default`,
  `set_pdf_template_contact_default`, `preview_pdf_template` and
  `prepare_pdf_artifact`), always with purpose `complete` and format `a4`; the
  contact of a contact default must be a customer for `sales-order` and a supplier
  for `purchase-order`. An order keeps its presentation from the moment it leaves
  draft: a sales order when it is confirmed (`confirm_sales_order`), a purchase
  order at its first send (`send_purchase_order` or `mark_purchase_order_as_sent`).
  The order tools take no presentation field and no precondition, so choose the
  template first with `assign_sales_order_presentation` or
  `assign_purchase_order_presentation`: confirming or sending keeps whatever is
  current. The content is read from the order every time its PDF is produced, so
  a permitted edit after confirmation shows up while the design stays the retained
  one. `get_sales_order_pdf` and `get_purchase_order_pdf` return the PDF in one
  response, never a pending state, and answer `422 pdf_presentation_invalid` when
  the template cannot print the order (`param` names what does not fit, `subcode`
  is `columns_exceed_page_width` or `required_document_content_hidden`).
- **Main template and warehouse sheets.** The main template of the company must
  be able to render all six document types: setting or publishing as main one
  whose `supported_types` lists only invoices, quotes, pro-formas and delivery
  notes answers `422 invalid_pdf_template_configuration` (`param`
  `company_template_id`, `supported_purposes` or `replacements`); a template
  created without `supported_types` serves all six. The six warehouse sheets —
  `get_delivery_note_picking_list_pdf`, `get_delivery_note_packing_list`,
  `get_delivery_note_shipping_label`, `get_stock_transfer_pdf`, `get_return_pdf`
  and `get_goods_receipt_sheet` — take the brand image, typography and colors
  from the library. Their optional template is created with `document_kind`
  `logistic-sheet` (fixed at creation; it only carries `branding`, `typography`
  and `colors`) and assigned as the `logistic-sheet` entry of `type_defaults`
  with purpose `complete`; without it the sheets use the main template. A sheet
  is never retained: each print uses the revision published at that moment.

### Transport control documents (DeCA)

The DeCA (*documento de control*) is the Spanish electronic administrative
control document of public road freight transport, national or cabotage, with
origin and destination in Spain (Orden FOM/2861/2012). It identifies the
parties, shipments, goods, vehicle and dates, and travels with the driver as a
PDF whose QR code opens a permanent public URL. It is **not a delivery note, an
invoice or a VeriFactu record**: it can be pre-filled from delivery notes but
never changes their numbering, stock or invoicing. It is not required in private
complementary transport (own vehicles and drivers), parcel delivery of a few
packages, removals, damaged or broken-down vehicles carried in special vehicles,
or transport that needs no prior authorisation. Each DeCA declares the
company's role in `company_role`: `shipper` (contractual shipper) or `carrier`
(effective carrier).

Its tools need the `transport_documents` module (Documentos de control), which
requires the Delivery notes module and comes with the same plans: Profesional,
Avanzado and Enterprise. All four scopes can be granted over OAuth;
`transport_documents:delete` and `transport_documents:transition` are shown
with a warning and not pre-checked.

Statuses: `draft` → `issued` → `closed`, by hand or automatically 7 days after
the last transport date. A manual close can be reopened back to `issued` before
that deadline; an automatic one cannot. `cancelled` and `superseded` are
terminal. Modifying keeps the DeCA `issued` with a new version under the same
number, URL and QR.

1. **Find** — `search_transport_documents` (filters `status`, transport dates,
   `company_role`, `carrier_tax_id`, `delivery_note_id`, `q`),
   `get_transport_document`, `get_transport_document_statuses`.
2. **Draft** — `create_transport_document` (only `company_role` is required;
   `delivery_note_ids` adds one shipment per delivery note),
   `update_transport_document`, `delete_transport_document` (drafts only: an
   issued DeCA is never deleted).
3. **Issue** — `issue_transport_document` assigns the next number of the `DC`
   series, the public URL with its QR and version 1 of the PDF. It needs the
   shipper (name, tax ID and address), the carrier (name and tax ID), the
   tractor plate and, in every shipment, origin, destination, goods, measure and
   a transport date of today or later (Madrid time). A `422` lists what is
   missing in `error.details.missing`.
4. **Hand the copy to the driver** — `send_transport_document` emails the PDF
   and the URL (up to 5 recipients; without `to`, the carrier contact), or share
   the URL from `get_transport_document_pdf` (URL and metadata, never the bytes).
5. **During the service** — `modify_transport_document` (only what changes, plus
   `reason` and `data_origin`: `company` or `carrier_reported`; the parties never
   change, so cancel and issue a new one), `close_transport_document`,
   `reopen_transport_document` (with `reason`).
6. **End it** — `cancel_transport_document` (with `reason`), or
   `supersede_transport_document` when the carrier's own DeCA replaces it (with
   `reference` and `reason`). `get_transport_document_evidence` returns the
   issuance evidence, the proof of having issued it.

**Always ask the user to confirm before calling `issue_transport_document`,
`modify_transport_document`, `cancel_transport_document`,
`supersede_transport_document` or `send_transport_document`**, stating which
DeCA and what will happen: they are irreversible (a number consumed, a version
published, a terminal state, an email sent). Pass an `idempotency_key` and reuse
it on a retry so the effect does not happen twice. The QR image and the
proof-of-issuance PDF are REST-only downloads, and loading places are managed in
the app. Guide: <https://docs.factuarea.com/guides/transport-documents>.

#### Proposing a transport document from a shipment or a stock transfer

`create_transport_document` can pre-fill its shipments from the company's own
documents: `stock_transfer_ids` or `delivery_note_ids` add one shipment per
document, and each entry of `shipments[]` can carry `stock_transfer_id` or
`delivery_note_id` (never both in the same shipment) and `origin_warehouse_id`,
to take the origin from a company warehouse instead of an address. A delivery
note with a physical fulfilment cycle (a warehouse assigned, a carrier or
packages) proposes the draft from its shipment. `update_transport_document` and
`modify_transport_document` accept `shipments[].stock_transfer_id` too.

- The result is a **draft** without a number, with no PDF and no email, also in
  test mode. It is a proposal, not a new tool and not an irreversible
  operation: issuing is a separate step, `issue_transport_document`, which is
  irreversible and takes an `idempotency_key`.
- Scopes: the one of the operation (`transport_documents:write` to create and
  edit, `transport_documents:transition` to modify) plus `warehouses:read` when
  the body carries stock transfers — when creating, editing and modifying — and
  `delivery_notes:read` only when proposing from a delivery note with a
  physical fulfilment cycle. A delivery note without that cycle, and
  `shipments[].delivery_note_id`, need no additional scope, and creating or
  editing from delivery notes announces no new scope.
- A carrier without a tax ID leaves the proposed draft incomplete (it cannot be
  issued); with one, the proposal copies the carrier's `tax_id` and `address`.
- Reading the document returns `source_type`, `stock_transfer_id` for each
  shipment and `warnings` (`code`, `param`, `message`; notices rather than
  error codes, and empty once the DeCA is issued).
- If the company lacks the module of the origin — `warehouses` for a stock
  transfer, `fulfilment` for a delivery note with a physical cycle — the answer
  is `403 feature_not_available_in_plan`.

### Purchase scanner flow

The purchase scanner turns supplier invoices and receipts into draft
expenses. Its tools live under the `purchase_invoices:*` scopes and need a plan
that includes the scanner. Documents arrive from the app, the scanner mailbox
or the REST API; there is no MCP tool to upload them.

1. **Find** — `search_purchase_scans` (by status, source, dates),
   `get_purchase_scan_stats` for the counters, `list_purchase_scan_emails` for
   what the mailbox received. Search responses include `facets`; use those counts rather than inferring totals from one cursor page.
2. **Inspect** — `get_purchase_scan`: extraction with evidence, issues,
   `available_actions` and the current `version`. Every mutation below sends
   that version as `expected_version`; a stale one fails, so re-read and ask
   again.
   `attempts_total` counts all attempts even when the detail only includes recent ones.
3. **Review** — `save_purchase_scan_review` with the user's corrections;
   `retry_purchase_scan` starts or re-queues a recoverable scan.
4. **Finish** — one of:
   - `convert_purchase_scan` creates the draft expense;
   - `resolve_purchase_scan_duplicate` links it to an existing expense
     (`link_existing`) or archives it (`archive`);
   - `archive_purchase_scan` archives it (`restore_purchase_scan` undoes it).

When the company has purchase orders, `get_purchase_scan` also returns
`order_matching` (the order reference found, candidates, the suggestion and the
chosen order). `save_purchase_scan_review` accepts `order_reference` and
`purchase_order_id` inside `fields` (`null` clears the choice), and
`convert_purchase_scan` accepts `purchase_order_id` to link the draft expense to
that order. No new scope: the tools keep `purchase_invoices:read` and
`purchase_invoices:write`; sending a `purchase_order_id` also needs the existing
`purchase_orders:write`. An order that belongs to another company and one that
does not exist answer the same `purchase_order_not_found` (`404`).

**Always ask the user to confirm before calling `convert_purchase_scan`,
`resolve_purchase_scan_duplicate` or `archive_purchase_scan`**, stating which
scan and what will happen. A `429` with code `ocr_company_quota_exceeded` means
the monthly quota is used up and is not recoverable before `Retry-After`: do
not retry in a loop. Profesional includes 100 scans/month and 10/day; Avanzado includes 400 scans/month and 40/day. Quotas are shared across all company users and channels; Enterprise quotas are per contract. If a saved scan has `deferred_reason=ocr_daily_quota_reached` and `deferred_until`, the original is already safe and processing resumes automatically at that time. Explain the daily wait, preserve the scan ID and do not upload it again or spend retries while deferred. The mailbox always requires human review.

State changes are **discrete tools**, not a generic status setter: e.g.
`mark_invoice_as_paid`, `send_invoice`, `void_invoice`, `accept_quote`,
`convert_quote`, `sign_delivery_note`, `pause_recurring_invoice`,
`generate_recurring_invoice` (generates the next invoice now, and may issue and
send it according to the recurrence's `generation_mode`; it needs the
`recurring_invoices` module and an `idempotency_key`). Pick the tool that names
the transition.

### Expenses: categories, activity, deductible shares, VAT classification, fixed assets and VAT registers

These tools use the scopes the expense and tax report tools already had
(`purchase_invoices:*`, `tax_reports:*`); no new scope exists. Names are as in
`tools/list`; read each input schema before calling.

**Categories.**

1. `list_purchase_invoice_expense_categories` first: it returns the active
   ones, or `status: "archived"` / `"all"`. A company starts with a catalogue of
   twelve everyday categories, so look before creating one. Send the returned
   `id` as `expense_category_id` in `create_purchase_invoice` and
   `update_purchase_invoice`, never the name.
2. `create_purchase_invoice_expense_category` (`name`, 1 to 100 characters, unique
   in the company ignoring case and counting archived ones: `422
   expense_category_name_taken`), `rename_purchase_invoice_expense_category`,
   `archive_purchase_invoice_expense_category` and
   `restore_purchase_invoice_expense_category`. None is irreversible. Archiving
   deletes nothing: the expenses keep the category and keep counting in reports,
   but a new or edited expense cannot take an archived one (`422
   expense_category_archived`).
3. `search_purchase_invoices` filters by `expense_category_id`: a category id
   (archived ones too) or `none` for the expenses without category. An unknown
   id, or one from another company, gives an empty list, not a `404`.

**Activity and deductible shares.** A company can run several economic
activities, and some may not give the right to deduct VAT (for example one whose
sales are exempt). An expense belongs to one activity, is shared by several or has
none. Two percentages say how much of it is deducted, and they are **not
interchangeable**:

| Field | Set on | Tax | What it does |
| --- | --- | --- | --- |
| `vat_deductible_percentage` | each line | VAT, Modelo 303 | Share of the VAT of that line that is deducted. In a domestic purchase the whole base goes to [28] and only that share of the VAT to [29]; at 0 the line stays out of both |
| `deductible_percentage` | the whole expense | IRPF, Modelo 130 | Share of the expense that counts in box [02]. It never changes the VAT |

1. **`list_company_activities` first** (no arguments, not paginated): the main
   activity first and the archived ones last, each with `vat_deduction` (`full` or
   `none`), `is_main` and `archived_at`. The list is empty until the company
   says in the app whether it deducts the VAT of its expenses or registers a
   second activity; with fewer than two active ones there is nothing
   to choose, so do not ask. Activities, the yearly percentage of shared expenses
   and the home-office calculation are managed only in the app: no tool writes
   them.
2. **With two or more active activities, ask when you do not know which one the
   expense belongs to.** Do not guess it from the supplier or the description.
   Send the `id` of an active one as `activity_id`, or `is_common_expense: true`
   for an expense that serves several (accounting fees, the phone line), never
   both. If the user cannot say yet, leave both out and tell them what that means:
   the expense is saved without an activity and with all its VAT deducted (or
   none, if all the activities are exempt) until
   someone assigns one.
3. **Never make up a percentage.** Leave `vat_deductible` and
   `vat_deductible_percentage` out of the lines and the activity proposes the
   share: all the VAT with `vat_deduction` `full`, nothing with `none`, and, in a
   shared expense of a company with activities of both kinds, the percentage the
   company has set for that year (returned as `common_vat_percentage`, read-only).
   Send `vat_deductible_percentage` (0 to 100, up to two decimals; it also works
   without activities) or `deductible_percentage` (100 when omitted) only with a
   figure the user gave you. Which share applies is a decision of the user and
   their tax adviser: say what was applied, do not recommend one.
4. **A partly deductible expense is still one line.** Never split it into a
   deductible line and a non-deductible one: send the line once with its
   `vat_deductible_percentage`. The VAT, the `total` and what the supplier is paid
   do not change.

For example, with 80 set in the app for the shared expenses of 2026, these
arguments of `create_purchase_invoice` record accounting fees shared by a
photography studio and its music lessons:

```json
{ "supplier_id": "<contact id>", "external_invoice_number": "F-2026-118",
  "issued_on": "2026-11-10", "is_common_expense": true,
  "lines": [{ "description": "Accounting services", "quantity": 1,
              "unit_price": 100, "tax_rate": 21 }] }
```

The line comes back with `vat_deductible_percentage` 80: 16.80 of its 21.00 of VAT
are deducted, and the `total` is still 121.00.

- **Editing.** In `update_purchase_invoice` an omitted field keeps its value,
  `activity_id: null` removes the activity, and assigning an activity clears the
  shared mark and the other way round. Change only the activity and the lines that
  followed the previous proposal take the new one, while a share set by hand
  stays. When you do send `lines`, they replace the current ones, so send
  `vat_deductible` and `vat_deductible_percentage` of each line **as you read
  them**: a `null` percentage means nobody stated a share, which is not the same as
  100; with `vat_deductible` alone a partial share is lost, and with neither field
  the line takes the proposal of the activity again. Once the quarter is filed in
  the Modelo 130, the activity and the shares of a `pending` or `paid` expense are
  locked (`422 business_rule_violation`, subcode
  `purchase_invoice_fiscal_period_filed`).
- **Filters.** `search_purchase_invoices` takes `activity_id` (archived ones too,
  or `none` for the expenses that have no activity and are not shared) and
  `is_common_expense`.
- **Expenses that start without an activity.** Those created from a scan, from a
  bank movement or automatically: assign it afterwards with
  `update_purchase_invoice`. When the company has two or more active activities,
  the 303 and the 130 warn about the ones still pending
  (`expenses_without_activity`).
- **Errors.** `422 common_vat_percentage_required`: a shared expense needs the
  percentage of its year and the company has not set it. Have the user set it in
  the app (Settings › Company details; ES: Ajustes › Datos de la empresa) or give
  you the share of each line; do not fill it in yourself.
  `422 vat_deductibility_conflict` (with `line_index`): `vat_deductible` and the
  percentage of a line contradict each other, so send only the percentage.
  `422 business_rule_violation` with subcode `invalid_expense_activity`: an
  archived activity, or an activity together with `is_common_expense`.
  `400 parameter_unknown` on `common_vat_percentage`: it cannot be changed here.
- **In the reports.** Box [02] of the Modelo 130 also counts the VAT that is not
  deducted, and the equivalence surcharge, of every expense with an activity,
  shared or with a stated VAT share, and of **every** expense issued from 1 January
  2027; the other expenses of 2026 keep their figures. In the fourth quarter, once
  the company has set the final percentage of the year in the app, the Modelo 303
  adjusts in box [44] the VAT deducted in the shared expenses of the whole year:
  `totals.resultadoLiquidacion` of `preview_tax_report` already includes it, with
  no key of its own. Two more warnings of that quarter say what is missing,
  `common_vat_definitive_missing` and `common_expenses_without_percentage`. No
  warning blocks a report: read them to the user.

**VAT classification (`operation_class`).** The class decides which boxes of the
Modelo 303 take the input VAT of an expense. It is a closed set:

| Value | Use it for | Input VAT boxes | Self-assessed in |
| --- | --- | --- | --- |
| `corriente` | ordinary domestic purchases | [28][29] | — |
| `bien_inversion` | equipment and other investment goods | [30][31] | — |
| `importacion` | goods from outside the EU | [32][33] | — |
| `intracomunitaria` | goods or services from another EU member state | [36][37] | [10][11] |
| `isp` | services from outside the EU and domestic reverse charge | [28][29] | [12][13] |

`intracomunitaria` and `isp` are self-assessed: the supplier charges no VAT, so
the buyer declares it both as output and as deductible input VAT in the same
Modelo 303, and it is not part of the `total` to pay.

- **Omit `operation_class` on creation and Factuarea proposes it**; it no longer
  applies a fixed `corriente`. The proposal comes from the supplier's country
  and tax identification: a Spanish supplier from the peninsula or the Balearic
  Islands gives `corriente`; an EU supplier with a VAT number, `intracomunitaria`;
  a supplier from outside the EU, `isp` for services or `importacion` for goods
  (judged from the catalogue products the lines link to; with none, services).
  With no supplier (a simplified ticket), an EU supplier without a VAT number or
  a supplier in the Canary Islands, Ceuta or Melilla, it is `corriente` with the
  source `default`, and so it is for any supplier when the company itself is
  outside the peninsula and the Balearic Islands.
- **`operation_class_source` says where the value came from** and is output
  only: `explicit` (you sent it), `supplier_country` (derived from the
  supplier), `default` (not enough data, so `corriente`) or `null` (an expense
  created before the field existed).
- **The proposal is a default, not tax advice.** Tell the user which class was
  applied. When it does not match what they know (for example a Spanish
  supplier that invoiced without VAT under domestic reverse charge), ask and
  send the class explicitly.
- **On `update_purchase_invoice`**, omitting it keeps the stored class and
  source, sending a class stores it as `explicit`, and sending `null` stores
  `corriente` with source `default` (it does not propose again). Only a draft
  expense accepts a change of class.
- In a domestic purchase, the lines that are fixed assets are declared in
  [30][31] of the 303, and `preview_tax_report` returns them as
  `totals.baseInversion` and `totals.cuotaInversion`.

**Fixed assets (bienes de inversión).** Equipment, a vehicle, furniture or
machinery used for several years is amortized instead of counting entirely in the
quarter of the purchase: its quota goes into the Modelo 130 of each quarter.

1. **From the expense.** Give the line a `fixed_asset` block in
   `create_purchase_invoice` or `update_purchase_invoice`: `asset_type` (closed
   catalogue; the input schema lists each type with its maximum yearly rate),
   `in_service_from` (`YYYY-MM-DD`), `depreciation_rate` (yearly %, a decimal
   string such as `"25.00"`, never above the maximum of the type),
   `business_use_percent` (`"100.00"` when it is used only for the activity) and
   an optional `name`. Factuarea derives the amortizable value from the line
   (base after discount plus the part of its VAT that is not deducted) and updates
   it when that share changes: do not send it. A line without the block is an
   ordinary expense; do not use the block for consumables or services.
2. **Editing keeps assets by `id`.** When you resend `lines`, send each asset's
   block with its `id` (read it in `get_purchase_invoice`, `lines[].fixed_asset.id`)
   to keep and update that asset. A line sent without the block, or without the
   `id`, removes the old asset and creates a new one; omitting `lines` keeps all
   of them. An asset with quotas already declared in a filed Modelo 130 cannot be
   removed: `422 purchase_invoice_has_declared_fixed_asset_quotas`, and nothing
   changes. Deleting, cancelling or returning to draft the expense gets the same
   `422`. A block `id` that is not an asset of that expense is `422
   fixed_asset_block_not_of_this_invoice`.
3. **Errors of the block name the line.** `fixed_asset_type_invalid`,
   `fixed_asset_rate_exceeds_type_maximum` and the like carry `line_index` (the
   zero-based position of the line) next to `param`, and neither the expense nor
   the asset is saved.
4. **On their own.** `create_fixed_asset` takes the same fields plus
   `amortizable_value`, required unless `origin` is given. `origin` is
   `{ purchase_invoice_id, line_index }` of an expense line that has no asset yet,
   and then the value is derived. `already_amortized_amount` and
   `already_amortized_until` go together and carry what was amortized before
   Factuarea. `list_fixed_assets` pages by cursor and filters by `status`
   (`draft` while the origin expense is a draft, `amortizing`, `amortized`,
   `disposed`), `asset_type`, `purchase_invoice_id` and `search`;
   `get_fixed_asset` returns the plan by year and quarter, with each quarter
   marked `declared` once it is in a filed Modelo 130, and the history;
   `update_fixed_asset` changes only what you send. Quotas already declared never
   change, `in_service_from` is locked once one is declared (`422
   fixed_asset_in_service_date_locked`) and a disposed asset is not edited.
5. **Irreversible.** `dispose_fixed_asset` (`disposed_on`, and `reason`
   `disposal` or `sale`; `sale_amount` is required with `sale`, `0.00` allowed,
   and rejected with `disposal`) cuts the plan on that date and cannot be
   undone. `delete_fixed_asset` removes the asset, its quotas and its history,
   not the expense, and is refused when a quota is in a filed Modelo 130 (`422
   fixed_asset_has_declared_quotas`): dispose of it instead. **Always ask the user
   to confirm before calling either**, naming the asset and what will happen, and
   pass an `idempotency_key`, reused only to retry that same call.

**Marking a Modelo 130 quarter as filed.** `mark_tax_report_filed` (`year`,
`quarter`, `filed_on`), `reopen_tax_report` (`year`, `quarter`) and
`list_tax_report_filings` (optional `year` and `quarter`, not paginated).
Factuarea does not file the model with the AEAT: the mark is the user's own
declaration of the day they filed it, so ask for the quarter and the date instead
of assuming today. Marking fixes the amortization quotas up to that quarter in
the Modelo 130 already filed; a later one only adds what came after. `filed_on`
must be after the last day of the quarter and not in the future (`422
tax_report_filing_date_invalid`), a quarter already marked is `422
tax_report_already_filed`, and a company under the modules regime gets the same
rejection as when it generates the 130. `reopen_tax_report` only works on the
**last** filed quarter of the year (`422 tax_report_reopen_blocked` otherwise,
`404 tax_report_filing_not_found` without a mark) and lets the quotas be
recalculated; marking again undoes it. Over MCP the Modelo 130
(`generate_tax_report_130`) comes with box [02] already summed with the
amortization and the VAT that is not deducted; the split between invoices,
non-deducted VAT and amortization is shown only in the app.

**VAT registers.** `get_vat_register_summary` (`book`: `issued`, `received` or
`investment_goods`; `year`; optional `quarter`; `accumulated`) returns counts,
base, tax, deductible totals and warnings without rows; `accumulated: true`
runs from 1 January to the quarter, the figures of the official file.
`export_vat_register` (`book`, `year`, optional `quarter`, `file_format` `xlsx`
by default or `csv`) returns a signed, temporary URL: the file does not travel
over MCP, so hand the user the URL as returned and tell them to use it before it
expires. The file is always accumulated from 1 January. With `xlsx`, the official
AEAT format, it holds the three sheets (`EXPEDIDAS`, `RECIBIDAS` and
`BIENES-INVERSIÓN`, the last omitted when empty) and `book` is only validated;
with `csv` you get the book requested. The row cap counts all the sheets (`422
export_limit_exceeded`), a period without rows is `422
insufficient_data_for_report`, an issued invoice without the recipient's
identification stops the export (`422 vat_register_entry_incomplete`, the
message names the invoice to fix) and an unknown book is `422
vat_register_book_invalid`: there are no IRPF books.

### The ERP: orders, stock, fulfilment, returns and storefront credentials

Six modules carry the ERP surface — `sales_orders`, `purchase_orders`,
`warehouses`, `fulfilment`, `returns` and `storefront_api` — and all of them come
with Avanzado (`integral`) and Enterprise: on Esencial and Profesional none of
their tools is listed. The connected online stores (Shopify and WooCommerce) are
a separate module, available from Profesional. Quantities and amounts in the ERP
responses are decimal strings (for example `"10.0000"`): read them as decimals,
never as floats. Names are as in `tools/list`; read each input schema before
calling.

| Family | Module | Start with |
| --- | --- | --- |
| Sales orders | `sales_orders` | `search_sales_orders`, `get_sales_order`, `create_sales_order`, `update_sales_order`, `confirm_sales_order`, `get_sales_order_serving_plan`, `convert_sales_order_to_delivery_note`, `convert_sales_order_to_delivery_notes`, `convert_sales_order_to_invoice`, `convert_quote_to_sales_order`, `convert_proforma_to_sales_order`, `send_sales_order`, `cancel_sales_order`, `close_sales_order`, `get_sales_order_pdf` |
| Purchase orders and goods receipts | `purchase_orders` | `search_purchase_orders`, `create_purchase_order`, `confirm_purchase_order`, `send_purchase_order`, `get_purchase_order_receiving_plan`, `create_purchase_order_receipt`, `create_goods_receipt`, `post_goods_receipt`, `close_purchase_order`, `list_purchase_reorder_suggestions`, `get_purchase_invoice_match` |
| Warehouses, stock transfers and reservations | `warehouses` | `search_warehouses`, `create_warehouse`, `create_warehouse_location`, `get_stock_availability`, `create_stock_reservation`, `create_stock_transfer`, `dispatch_stock_transfer`, `receive_stock_transfer`, `search_stock_movements` |
| Fulfilment and carriers | `fulfilment` | `list_delivery_note_picking_queue`, `open_delivery_note_picking_list`, `pick_delivery_note_picking_line`, `create_delivery_note_package`, `update_delivery_note_shipment`, `transition_delivery_note_fulfilment_status`, `get_delivery_note_shipping_label`, `search_carriers`, `create_carrier` |
| Returns | `returns` | `list_returnable_origins`, `list_returnable_lines`, `create_return`, `approve_return`, `receive_return`, `get_return_refund_preview`, `refund_return`, `send_return`, `get_return_pdf` |
| Storefront credentials | `storefront_api` | `list_storefront_keys`, `list_storefront_key_scopes`, `create_storefront_key`, `rotate_storefront_key_secret`, `revoke_storefront_key` (API key only) |
| Product links of connected stores | — | `list_store_product_links`, `get_store_product_link` (read only, scope `warehouses:read`) |

How to work them:

- **Read the lifecycle first.** `get_sales_order_statuses`,
  `get_purchase_order_statuses`, `get_goods_receipt_statuses`,
  `get_stock_transfer_statuses`, `get_stock_reservation_statuses`,
  `get_warehouse_statuses`, `get_return_statuses` and
  `get_delivery_note_fulfilment_statuses` say what each status admits (for
  example `can_serve` on a sales order). State changes are discrete tools
  (`confirm_sales_order`, `post_goods_receipt`, `dispatch_stock_transfer`,
  `approve_return`…), never a generic status setter, and closing a sales order is
  final: no published tool reopens it.
- **Ask before the irreversible ones, and pass an `idempotency_key`.** Say which
  document and what will happen, and reuse the key only to retry that same call.
  The irreversible ERP tools are: for sales orders `confirm_sales_order`,
  `send_sales_order`, `cancel_sales_order`, `close_sales_order`,
  `convert_quote_to_sales_order`, `convert_proforma_to_sales_order`,
  `convert_sales_order_to_delivery_note`, `convert_sales_order_to_delivery_notes`,
  `convert_sales_order_to_invoice`, `bulk_change_sales_order_status`,
  `delete_sales_order`, `bulk_delete_sales_orders` and `import_sales_orders`; for
  purchasing `send_purchase_order`, `cancel_purchase_order`,
  `close_purchase_order`, `delete_purchase_order`, `bulk_delete_purchase_orders`,
  `bulk_change_purchase_order_status`, `post_goods_receipt`,
  `cancel_goods_receipt`, `bulk_change_goods_receipt_status`,
  `accept_purchase_invoice_match` and `import_purchase_orders`; for stock
  `send_stock_transfer`, `dispatch_stock_transfer`, `receive_stock_transfer`,
  `cancel_stock_transfer`, `release_stock_reservation`,
  `release_stock_reservations_by_holder`, `delete_warehouse`,
  `delete_warehouse_location`, `import_warehouses` and `import_warehouse_stock`;
  for fulfilment `open_delivery_note_picking_list`,
  `transition_delivery_note_fulfilment_status`, `delete_delivery_note_package` and
  `delete_carrier`; for returns `approve_return`, `reject_return`,
  `receive_return`, `refund_return`, `send_return` and `delete_return`; and for
  the storefront `rotate_storefront_key_secret` and `revoke_storefront_key`.
  `confirm_purchase_order` and `mark_purchase_order_as_sent` are not on the list.
  The presentation tools of both orders (`assign_*_presentation`,
  `revise_*_presentation`) declare their own `idempotency_key` too.
- **Sales orders.** `get_sales_order_serving_plan` is read-only: per line it
  reports what is left to serve and to invoice, the reservation, the availability
  per warehouse and the suggested warehouses, and for the order the invoice that
  would be born (`invoice_preview`). `convert_sales_order_to_delivery_notes`
  serves the order with several delivery notes at once, one per warehouse, from
  groups of `{warehouse_id, series_id?, lines}`: it is atomic (if one group fails
  no delivery note is created), the delivery notes are born as drafts, and a
  quantity above what is pending answers `422` with `details` (`line_id`,
  `pending`, `requested`). `convert_sales_order_to_delivery_note` also serves an
  order that is already invoiced and has quantity pending. A confirmed sales order
  accepts changes to the shipping address (`update_sales_order_shipping_address`),
  the warehouse, the expected date and the notes (`update_sales_order`) while
  something remains to be served, and not to lines, prices, series, contact or
  reference (`422 sales_order_not_editable`); `editable_sections` says what it
  admits, and after confirmation `update_sales_order_buyer` only links a contact,
  resending an identity identical to the stored one. `close_sales_order` only
  closes an order with nothing left to serve for the first time or to invoice
  against what was ordered (goods returned and not resent do not prevent it),
  changes nothing and answers `422` otherwise, and releases what was still
  reserved.
  `link_sales_order_contact` takes `mode` `existing` or `create`. Issued from the
  order, the invoice is dated the day it is issued.
- **Purchasing.** `create_purchase_order` anchors every line to an active offer of
  the order's supplier for its article and variant, so an article without an
  offer from that supplier is rejected. Before receiving, read
  `get_purchase_order_receiving_plan` (`can_receive`, `blocked_reason`, the
  warehouse chosen, what is pending and in progress on other receipts).
  `update_goods_receipt` replaces a draft receipt as a whole: what you omit is
  emptied, and a posted one answers `goods_receipt_already_posted`. A goods
  receipt (`create_goods_receipt`, `create_purchase_order_receipt`) accepts a
  rejected quantity per line with a catalogue reason (`rejected_quantity`,
  `rejection_reason`, and `rejection_note` for `other`): rejected goods neither
  enter stock nor reduce the pending quantity. `close_purchase_order` on an order
  with goods still pending needs a `reason` and treats what has not arrived as
  lost. The reorder tools go in three steps: `list_purchase_reorder_suggestions`,
  `preview_purchase_reorder_suggestions` (creates nothing, needs only
  `purchase_orders:read`) and `accept_purchase_reorder_suggestions` (one draft
  order per supplier, skipping an article already on an open order); the preview
  and the acceptance take `warehouse_id`, per request and per item. The match tools (`get_purchase_invoice_match`,
  `list_purchase_invoice_match_candidates`, `link_purchase_invoice_match`,
  `unlink_purchase_invoice_match`, `reject_purchase_invoice_match`) use the
  purchase-order scopes, not those of the purchase invoice.
- **Warehouses and transfers.** `get_stock_availability`,
  `get_stock_availability_batch` and `search_stock_availability` publish physical,
  committed and available quantity per warehouse, plus the goods in transit
  (informative: it neither adds to physical nor subtracts from available);
  `list_stock_availability_commitments` says who holds what. These four follow the
  `products` module, not `warehouses`. `create_stock_transfer` takes `transport`
  and `lines[]` at once, all or nothing; `update_stock_transfer` edits the whole
  transport while the transfer is a draft and, once dispatched, only the tracking
  number and the planned arrival (`422` with subcode
  `stock_transfer_transport_locked` otherwise); `update_stock_transfer_line`
  edits a line of a draft; `prepare_stock_transfer` saves the prepared quantities
  and moves no stock. `cancel_stock_transfer` of a transfer that was already
  dispatched gives back to the origin warehouse what was not received
  (`stock_transfer_cancelled`); what was received stays at the destination, and
  cancelling a draft moves nothing. `receive_stock_transfer` moves only what is
  received: each line states the quantity arriving now, and a partial reception
  can be followed by others.
- **Fulfilment.** The physical cycle rides on the delivery note: picking queue,
  picking list, packages with their `contents` and `fragile` flag, shipment and
  status transitions. There is no carrier API: the tracking URL is composed from
  the carrier's URL template. `open_delivery_note_picking_list` reopening a list
  also empties the contents of the packages, a shipment already handed over to
  the carrier rejects changes to its packages (`fulfilment_already_handed_over`),
  and `update_delivery_note_shipment` takes `tracking_number` and
  `delivery_instructions` (plain text up to 300 characters, `null` clears).
  `get_delivery_note_shipping_label` takes `paper` (`thermal` by default, or
  `a4`) and `package_ids`.
- **Returns.** The path is `list_returnable_origins`, `list_returnable_lines`,
  `create_return`, `approve_return`, `receive_return` (per line a `condition`:
  `sellable`, `defective`, `damaged` or `expired`; only sellable goods go back to
  stock) and `refund_return`. `get_return_refund_preview` shows the corrective
  invoice without issuing it, and the `target_invoice_id` that `refund_return`
  expects. Receiving a return subtracts it from its sales order.
- **Storefront credentials** are API-key only. The buyer lane of the storefront
  (catalogue, stock, cart and order from the shopper's browser) has no MCP tool.
- `list_agenda_items` includes the layers `sales_order_delivery` and
  `purchase_order_receipt`, and `get_automation_catalog` publishes `entity_type`
  on the parameters that point at a company record.

### Importing ERP data

Four entities can be imported from a CSV, XLSX, XLS, ODS or TXT file, each with
the same four tools:

| Entity | Preview | Import | Status | Error report | Scopes |
| --- | --- | --- | --- | --- | --- |
| Warehouses | `preview_warehouses_import` | `import_warehouses` | `get_warehouse_import` | `download_warehouse_import_errors` | `warehouses:write` (preview, import) · `warehouses:read` |
| Initial stock per warehouse | `preview_warehouse_stock_import` | `import_warehouse_stock` | `get_warehouse_stock_import` | `download_warehouse_stock_import_errors` | `warehouses:write` · `warehouses:read` |
| Sales orders | `preview_sales_orders_import` | `import_sales_orders` | `get_sales_order_import` | `download_sales_order_import_errors` | `sales_orders:write` · `sales_orders:read` |
| Purchase orders | `preview_purchase_orders_import` | `import_purchase_orders` | `get_purchase_order_import` | `download_purchase_order_import_errors` | `purchase_orders:write` · `purchase_orders:read` |

- Preview and import take `file_base64` (the file in base64, up to 10 MB once
  decoded; a larger one answers `422 business_rule_violation` with subcode
  `media_too_large`), `filename`, `mapping` (an object that maps each header of
  the file to the target field) and, for orders only, `auto_create_series`. The
  status and error-report tools take the `id` of the import.
- The **preview writes nothing**: it returns the plan row by row. Run it first.
- The **import is irreversible** and takes an `idempotency_key` (without it the
  call is rejected with `idempotency_key_required`). Ask the user to confirm
  before calling it, stating the entity and the file. Only one import per company
  and entity runs at a time (`import_in_progress`, `409`); a large file is queued
  (`status: queued`), so read it back with the status tool.
- Rows that fail validation go to the error report and never stop the rest of
  the batch. A second load of the same initial stock is skipped
  (`already_exists`) and never adds to the stock.
- The monthly row allowance of the plan answers `import_row_quota_exceeded`
  (`429`). Sales orders over the monthly order limit are rejected row by row
  with `sales_orders_monthly_limit_exceeded`.
- The report of failed rows arrives as `file_base64` (a CSV, with `filename`,
  `mime_type` and its SHA-256 hash).
- The import template has no tool: download it with the REST API
  (`GET /v1/companies/{company}/warehouses/import/template`, and the same under
  `warehouse-stock`, `sales-orders` and `purchase-orders`) or with the CLI.
- All sixteen tools are reachable over OAuth; they need no scope of their own
  beyond the ones above.

### Reading the stock ledger

`search_stock_movements` is the stock-movement ledger of the whole company,
newest first (scope `products:read`). Filters, all optional and combinable:
`warehouse_id`, `product_id`, `reason` and `source_type` (one value or several
separated by commas), `direction` (`in` or `out`) and `occurred_from` /
`occurred_to` (ISO 8601, both inclusive; a date without time covers the whole
day). It pages with `limit` and the cursor `starting_after` and returns
`{ data, has_more, next_cursor }`. `list_product_stock_movements` stays as the
ledger of a single product. The catalogue of `reason` values is closed but grows:
an integration that enumerates it must accept `stock_transfer_cancelled`, and the
opening balance loaded by an import carries the reason `initial`.

### Linking tasks to ERP documents

A task can be linked to a document or a contact of the company. Three tools
take the link: `create_task` (with `entity_link {type, id}`, so the task is born
linked), `link_task_entity` (`entity_type`, `entity_id`) and
`list_tasks_linked_to_entity` (`entity_type`, `entity_id`, to find the tasks
linked to one document). `entity_type` has **fourteen values**: the nine that
were already linkable — `invoice`, `quote`, `proforma`, `delivery_note`,
`purchase_invoice`, `recurring_invoice`, `contact`, `product` and `employee` —
and five for the ERP: `sales_order`, `purchase_order`, `return_order`,
`goods_receipt` and `stock_transfer`.

- No new tool and no new scope: linking uses `tasks:write` and reading uses
  `tasks:read`. The summary of the linked document (number, status) is shown
  only when the credential also holds the read scope of that resource —
  `sales_orders:read`, `purchase_orders:read`, `returns:read`,
  `goods_receipts:read` and `stock_transfers:read` for the new types; without
  it the link is listed with `available: false`.
- A type outside the vocabulary (`shipment`, `contract`) is rejected with `422`.
  The shipment of goods is linked as a `delivery_note`.
- A document of another company, one that does not exist and one whose module
  the company does not have (each new type needs its own: `sales_orders`,
  `purchase_orders` for purchase orders and goods receipts, `returns`, or
  `warehouses` for stock transfers) answer the same way:
  `linked_entity_not_found` (`404`) when linking, and nothing is created when
  `create_task` carries the `entity_link`; `list_tasks_linked_to_entity` returns
  an empty list.

### Banking and treasury: accounts, statements, reconciliation, remittances and payments

The `banking` module governs this surface, and `sepa_remittances` the mandates
and remittances (see the module table above). Amounts are decimal strings (for
example `"125.40"`): read them as decimals, never as floats. Ids are UUID v7.
These tools return a third party's IBAN masked, as `****` and its last four
characters; the company's own account IBAN comes back complete (except from
`link_bank_connection_account`, where `iban` is `null` to a credential without
`bank_connections:read`).
**There is no sandbox**: test companies cannot use banking, so never propose
rehearsing it with a `fact_test_` key or a test consent. **An OAuth session can
write things it cannot read**: accounts, statements, movements, suggestions,
previews, rules, findings, loans and connections are API-key only, so before an
irreversible write that this session cannot check, say so instead of writing
blind. Names are as in `tools/list`; read each input schema before calling.

| Family | Start with |
| --- | --- |
| Treasury and collection accounts | `list_bank_accounts`, `create_bank_account`, `set_default_bank_account`, `assign_series_collection_account`, `assign_invoice_collection_account` |
| Statements and movements | `list_bank_statements`, `list_bank_transactions`, `get_bank_transaction`, `update_bank_transaction`, `ignore_bank_transaction`, `split_bank_transaction`, `create_manual_bank_transaction`, `export_bank_transactions`, `get_bank_position` |
| Bank connection (PSD2) | `list_bank_institutions`, `start_bank_connection`, `get_bank_connection`, `sync_bank_connection`, `list_bank_connection_accounts`, `link_bank_connection_account` |
| Reconciliation | `list_bank_reconciliation_suggestions`, `preview_bank_reconciliation`, `reconcile_bank_transaction`, `unreconcile_bank_transaction`, `create_bank_reconciliation_batch`, `get_bank_reconciliation_batch` |
| Rules and expense capture | `list_bank_rules`, `create_bank_rule`, `list_bank_rule_proposals`, `categorize_bank_transaction`, `create_expense_from_bank_transaction` |
| Detection and loans | `list_bank_detection_findings`, `confirm_bank_detection_finding`, `list_bank_loans`, `create_bank_loan`, `update_bank_loan`, `list_bank_loan_installments`, `update_bank_loan_installment` |
| Treasury | `get_treasury_forecast`, `get_treasury_overview`, `get_treasury_position_report`, `get_treasury_unreconciled_aging_report`, `list_treasury_scheduled_items`, `list_treasury_scenarios`, `list_treasury_alert_rules` |
| SEPA mandates and remittances | `create_sepa_mandate`, `get_sepa_mandate_signature_link`, `create_sepa_batch`, `add_sepa_batch_items`, `issue_sepa_batch`, `download_sepa_batch_file` |
| Bank payments | `verify_bank_payees`, `create_bank_payment`, `approve_bank_payment`, `cancel_bank_payment`, `get_bank_payment` |

- **Connecting a bank and ordering payments are not available yet.** The tools of
  the "Bank connection" and "Bank payments" rows are published but refuse today:
  `422` with the subcode `provider_not_released`, or `422
  bank_payment_not_released`. Don't try them or offer them: tell the person, import
  the statement in the app, and pay suppliers with a SEPA remittance.
- **Ask before the irreversible ones, and pass an `idempotency_key`.** Name the
  record and what will happen, wait for the person's explicit confirmation, and
  reuse the key only to retry that same call: a new key is a new intention.
  `create_bank_payment`, `approve_bank_payment` and
  `create_bank_reconciliation_batch` are rejected without one
  (`422 idempotency_key_required`); send it on all the others too. The
  irreversible banking tools are: for accounts and statements
  `archive_bank_account`, `delete_bank_statement`,
  `delete_bank_transaction_attachment` and `delete_manual_bank_transaction`; for
  the connection `revoke_bank_connection`; for reconciliation
  `reconcile_bank_transaction`, `unreconcile_bank_transaction` and
  `create_bank_reconciliation_batch`; for rules and capture `delete_bank_rule`
  and `create_expense_from_bank_transaction`; for detection
  `confirm_bank_detection_finding`, `apply_bank_loan_early_repayment` and
  `archive_bank_loan`; for treasury `delete_treasury_scheduled_item`,
  `delete_treasury_scenario`, `delete_treasury_budget` and
  `delete_treasury_alert_rule`; for mandates and remittances
  `revoke_sepa_mandate`, `regenerate_sepa_mandate_signature_link`,
  `revoke_sepa_mandate_signature_link`, `issue_sepa_batch`,
  `mark_sepa_batch_sent`, `close_sepa_batch` and `cancel_sepa_batch`; and for
  payments `create_bank_payment` and `approve_bank_payment`. Three of them are
  privileged, so a `*` key does not see them: `revoke_bank_connection`,
  `create_bank_payment` and `approve_bank_payment`.
- **Reconciliation.** Read before you write:
  `list_bank_reconciliation_suggestions` and `list_bank_allocations`, then
  `preview_bank_reconciliation`, which is read-only although its REST route is a
  `POST`: it creates no payment, allocation or event. Have the person confirm the
  movement, the destination documents, the amounts and the payment date before
  `reconcile_bank_transaction` (and every item before a batch). A suggestion with
  `confidence_level` `high` needs that confirmation too: no tool reconciles on
  its own. Suggestions, allocations and the preview, like the movement and
  account lists, are API-key only: an OAuth session can reconcile but cannot
  preview, so do not reconcile from it; ask for an API key connection or leave it
  to the app. Recording a
  difference as a bank commission (`register_difference_as_commission`, a single
  sales invoice only) creates an expense that can fall in a quarter already filed
  (`commission.filed_period` in the preview): warn the person, and on
  `422 difference_filed_period_confirmation_required` ask before resending with
  `confirm_filed_period`. `unreconcile_bank_transaction` reverts the payments the
  reconciliation wrote and voids its allocations (all of them, or only the one in
  `allocation_id`); read its report to the person: the resulting `status`, what
  was `undone` and any `advisory` about what could not be reverted.
  `create_bank_reconciliation_batch` takes up to 200 movements and works in the
  background, one failure per item: poll `get_bank_reconciliation_batch` until
  `completed` or `failed`. A movement that is already reconciled answers
  `422 bank_movement_already_reconciled`.
- **Expenses from a movement, and detection findings.** Read the finding
  (`get_bank_detection_finding`) before `confirm_bank_detection_finding` and say
  what confirming will write (`proposed_action`). That tool and
  `create_expense_from_bank_transaction` answer
  `422 filed_period_confirmation_required` (the quarter is in `details.period`) or
  `422 probable_expense_confirmation_required` (the look-alikes are in
  `details.candidates`) when a decision is needed: ask the person, then resend
  with `confirm_filed_period` or `confirm_probable_expense` set to `true` and the
  SAME `idempotency_key` (an error result is not stored against the key).
  `confirm_bank_detection_finding` also takes `confirm_difference` (a settlement
  that differs from the sum of its members), `confirm_historical` and
  `overrides`. A finding with `historical_before` comes from the history
  downloaded when the account was connected: explain that before confirming it
  with `confirm_historical`; without the flag it answers
  `422 bank_detection_finding_not_confirmable` (subcode `historical`).
  Confirming a payroll finding only links it to the month's time-tracking close
  and creates no expense. `create_expense_from_bank_transaction` with
  `create_supplier` set to `true` requires `counterparty_tax_id` and
  `counterparty_name` (`422`, with the field in `param`) and registers (or
  reuses) the supplier with the movement's IBAN in the same transaction as the
  expense: ask
  the person for both values and never repeat that IBAN in full; `supplier_id`
  picks an existing supplier instead. `apply_bank_loan_early_repayment` rewrites
  the loan schedule, lowering the installment or the term (`mode`).
  `suggest_bank_transaction_categories` consumes the plan's AI quota: say so
  before calling it; with none left the result says `skipped` `quota_exhausted`
  instead of failing.
- **SEPA mandates and remittances.** A batch is born a draft. `issue_sepa_batch`
  generates its file and is final (to change it, cancel it and create another),
  and so are `mark_sepa_batch_sent`, `close_sepa_batch` and `cancel_sepa_batch`.
  Full debtor and payee IBANs leave only through `download_sepa_batch_file` and
  `get_sepa_mandate_pdf`, which return a temporary signed URL (share it with
  care); every other SEPA read masks them.
  `generate_sepa_mandate_signature_link` and
  `regenerate_sepa_mandate_signature_link` return `data.secret` and `data.url`
  ONCE and no read gets them back: repeating the call with the same
  `idempotency_key` returns them as `null`. Never store or log them. Hand the URL
  to the person, or pass the secret to `send_sepa_mandate_signature_link`, which
  emails the link (confirm the address first). `get_sepa_mandate_signature_link`
  reads the state, never the secret. Generating a link is reversible;
  regenerating it (the previous one stops working) and revoking it are not. `add_sepa_batch_items` takes
  `purchase_invoice_id` only on a draft payment batch: expenses cannot be mixed
  with invoices or manual items (`422 sepa_batch_item_invalid`), and one that is
  already in another live batch (`409 sepa_invoice_already_in_batch`) or in a
  live bank payment order (`422 sepa_expense_in_payment_order`) is refused,
  because it would be paid twice.
- **Payments and the bank connection.** The payment tools and the three that
  start, renew or revoke a bank consent are privileged (see *Channel policy*):
  only an API key that names the scope sees them, never a third-party OAuth
  client. Call `verify_bank_payees` before `create_bank_payment`: an outcome
  other than `match` needs the person's decision, sent in `payee_decisions`, and
  creation verifies again. Creation answers
  `422 bank_payee_verification_decision_required` without that decision (subcode
  `close_match`, `no_match` or `unavailable`),
  `422 bank_payee_verification_changed` when the bank now answers worse than what
  was accepted, and `422 bank_payee_verification_unavailable` when the bank
  cannot check a payee or returns no check, and nothing is ordered. A batch (an
  issued payment remittance, sent as `remittance_id`; a `draft` one answers
  `422 bank_payment_remittance_not_payable`, so issue it first with
  `issue_sepa_batch`, which is irreversible) needs two different people:
  creating it counts as the first approval and `approve_bank_payment` is the
  second. An API key counts as the person who created it, so another key of
  whoever ordered the batch adds no approval. Money moves only once the account
  holder authorizes at `authorization_url`, and then it cannot be undone. That
  URL is published only while the order is `pending_sca`: give it to the account
  holder to open at their bank, and do not store or log it. Retrying the
  creation with the same key returns it as `null`, but it is not lost: read it
  again with `get_bank_payment` while the order is `pending_sca`.
  `cancel_bank_payment` only works before authorization. A payment order never
  records the payment of the expense: reconciliation writes it when the movement arrives, so do not register it as
  well. `start_bank_connection` and `reauthorize_bank_connection` return the bank
  URL that the account holder opens to grant consent (a retry does not return it
  again); follow it with `get_bank_connection_authorization`: the consent was
  granted only when `completed_at` is set, because `status` `completed` also
  covers a rejected or replaced authorization.
  `revoke_bank_connection` is irreversible: the connection cannot be reconnected,
  though movements and balances stay. Consent expires and is renewed with
  `reauthorize_bank_connection`. `sync_bank_connection` is rate limited
  (`429 bank_sync_throttled`).
- **Manual cash movements, loans and treasury reads.**
  `create_manual_bank_transaction` works only on cash accounts: `amount` is
  signed (negative leaves the cash box), the value date is always the
  `operation_date`, and `category_id` is accepted only on an outflow. A category
  on an inflow, an unknown or archived category, or a date before the cash
  account opened answers `422 manual_movement_not_allowed`, with the field in
  `param`. A statement preview (REST only) whose balances do not add up comes
  back with `balance_check` `mismatch` and a `blocked_reason`: do not confirm it,
  the confirmation answers `422 statement_balance_mismatch`. Editing a pending
  installment with `update_bank_loan_installment` (`kind` `regular`, `atypical`
  or `grace`, or a new `due_date`) recalculates EVERY later installment as
  regular, including the ones edited before, with no preview of the result: read
  `list_bank_loan_installments` first (`outstanding_before`, `period_interest`,
  `regular_amount`) and tell the person what will be recalculated. An installment
  that is matched, or has a later matched one, answers
  `422 bank_loan_installment_locked`; once any installment is matched
  (`schedule_locked`), `update_bank_loan` cannot change principal, rate, term,
  periodicity or first date either. `get_treasury_forecast` with `all_items`
  returns up to 1000 items and sets `items_truncated` when it cuts: ask for it
  only when you need the item keys (for a `remove_item` adjustment of a
  scenario, for instance). The `highlights` of the forecast, the position report
  and the aging report already carry their `text` in Spanish.
- **What has no tool.** Importing a statement (preview and confirm), uploading or
  downloading the attachment of a movement and uploading the bank status report
  of a remittance are done with the REST API (uploads as `multipart/form-data`).
  A signed mandate PDF is uploaded from the web application, not through MCP or
  REST: `record_sepa_mandate_evidence` records only `signed_on` and
  `signed_place`, which activates the mandate. A loan schedule cannot be loaded
  from a CSV here: `create_bank_loan` computes it.
- **Where the tools live.** The banking tools are on the full server this plugin
  connects to, not in the curated `/core` catalog: there only Code Mode reaches
  them, with a token that carries their scope. No script reaches the privileged
  ones, nor `suggest_bank_transaction_categories`.

## Identity & data shapes

- **IDs** are opaque `id` strings (**UUID v7**), not integers. Foreign keys are
  exposed as `*_id` and also carry UUID v7 values. The `entity_id` of a task
  link to a sales order that came from a connected store is the exception: it
  is not v7 (a deterministic UUID), and the tools announce it as a UUID of any
  version. The practical rule does not change: receive the identifier and send
  it back as-is; never parse or generate it. On create, do not pass an `id` —
  the server generates and returns it.
- **Cursor pagination** on list/search tools: pass `limit` and `starting_after`
  (the last item's `id`), and read back:

  ```json
  { "data": [ /* ... */ ], "has_more": true, "next_cursor": "<id>" }
  ```

  Loop while `has_more` is `true`, passing `next_cursor` (or the last `id`) as
  `starting_after`. There are no page numbers, except in the lists the contract
  declares as offset lists: the template and brand libraries
  (`list_pdf_templates`, `list_pdf_commercial_identities`) and the
  `list_*_presentations` tools take `page` / `per_page` and report `meta.total`.
  Read the input schema of the tool before looping.
- **Amounts** are EUR unless stated; **dates** are `YYYY-MM-DD`.
- **File uploads** (product media, purchase-invoice attachments,
  FNMT certificates, PDF template assets, ERP import files) travel as **base64 strings** in the
  tool arguments — the MCP transport has no multipart, and each tool states its
  own decoded size limit. The REST API takes the same files as `multipart/form-data`
  with larger practical room. The server decodes, validates size and magic
  bytes, then processes. Downloads come back as base64 too, except PDF artifacts,
  where `read_pdf_artifact` returns an authorized link.
- **Irreversible tools take `idempotency_key`.** Send one per logical intention
  (a stable value you keep) on creates, sends, issues, assigns, revisions,
  renders and uploads, and reuse it only to retry that same call. A new key means
  a new intention; the same key with different arguments is `422
  idempotency_key_reused`, and a retry while the first call is still running is
  `409 idempotency_key_in_use` (wait, then retry with the same key). A replay
  returns the stored result before any version check, so a retry after a timeout
  does not fail on your own first attempt.

## Errors you'll see

A failure reaches you in one of two shapes. Both carry the `code` of the REST
error contract: branch on it, never on the human message (messages are in
Spanish). Details: <https://docs.factuarea.com/mcp/errors>.

- **Raised inside the tool → a result with `isError: true`.** A business rule, a
  missing resource or a conflict found while the tool runs does **not** come back
  as a JSON-RPC error: `tools/call` answers a normal result flagged
  `isError: true`, so you can read it and correct course. `content[0].text` is
  the domain message, and `_meta["com.factuarea/error"]` carries the contract:
  `http_status`, `code`, `hint` and, when they apply, `param`, `subcode` and
  `details` (for example `existing_resource_id` of a duplicate, or the
  `attempt_id` of a FACe attempt). Read that `_meta` instead of parsing the text.
  An `isError` result **without** it is an unexpected server failure: report it
  and do not retry it in a loop.

  ```json
  { "isError": true,
    "content": [{ "type": "text", "text": "<the domain message, in Spanish>" }],
    "_meta": { "com.factuarea/error": {
      "http_status": 422, "code": "invoice_not_editable_in_current_state",
      "hint": "<the same message>" } } }
  ```

- **Rejected before the tool runs → a JSON-RPC `error`.** Authentication, scopes
  and plan, throttling, the fiscal guardrails, idempotency and retired tool names
  are checked first, and nothing runs when they fail. `error.code` is a number
  in `-32099..-32000` and `error.data` holds the same contract (`code`,
  `http_status`, `hint`, …). One number covers several causes (`-32005` is both
  `insufficient_scope` and `module_not_in_plan`), so read `error.data.code`.

The codes you will meet most, in either shape:

- `insufficient_scope` (`403`) — the token/key lacks the tool's `RequiredScope`.
  The fix is to re-authenticate (`/mcp` → Authenticate) and approve the scope,
  or use a key that has it. Remember that the owner-only groups listed under
  *Channel policy* are **API-key only** (that includes `warehouses:delete` and `storefront_keys:*`).
- `module_not_in_plan` — the tool's module (see *Tool domains*) isn't in the
  company's plan (for example any of the six ERP modules on Esencial or
  Profesional). Not a bug; the plan must include that module.
  `addon_not_active` means the company has no active plan with API access at all
  (an expired trial, a lapsed subscription).
- `employee_seat_payment_method_required` (`402`) — creating or reactivating an
  employee charges a seat whenever the plan bills (also when the subscription is
  `past_due` or the plan was granted); Enterprise, managed companies and an
  active trial are exempt. The company has no payment method: send the user to
  `details.payment_setup_url`. Nothing was created.
- **`422`** — validation or **business-rule violation** (invalid status
  transition, document not in an editable state, payment date out of range).
  Business-rule violations are `422`, not `403`/`409`. Also `422`:
  `idempotency_key_reused` (the same `idempotency_key` with other arguments: use
  a new key for a new intention) and `mcp_guardrail_violation` (a fiscal rule
  rejected the call before anything ran: read the resource named by
  `guardrail_uri` and do the operation that applies, such as annulling instead of
  deleting; retrying the same call fails again). Some banking `422`s ask for a
  decision, not a fix: `filed_period_confirmation_required`,
  `probable_expense_confirmation_required` and
  `difference_filed_period_confirmation_required` are resent with the
  confirmation flag, and the same `idempotency_key`, only after the person
  agrees. On an expense, `common_vat_percentage_required` also waits for the
  person: see *Activity and deductible shares*.
- **`409`** — duplicate creation, a concurrency lock, a stale version (CAS), or
  `idempotency_key_in_use` (the first call with that key is still running). For
  a stale version, read again and retry with the new one.
- **`412` / `428`** — the precondition is stale (`412`) or missing (`428`):
  see *PDF templates, presentation and artifacts*. Both are recoverable by
  reading the current state, not by retrying the same arguments.
- **`429`** / **`503`** — throttled, or a PDF not ready
  (`pdf_artifact_not_ready`). Honour `Retry-After` (or the `retry_after` field of
  the result): wait that many seconds before retrying; don't hammer.
- **`500` with a PDF code** — `pdf_original_unavailable`, `pdf_original_corrupt`,
  `pdf_original_layout_unavailable` (the original is intact, but this release no
  longer serves the layout a signature or legal-QR capture keeps),
  `pdf_engine_profile_unavailable`, `pdf_payload_resource_unavailable` or
  `pdf_image_resource_unavailable`. The render failed terminally and nothing
  was queued: do not retry it in a loop; tell the user and point them to support.
- **Banking** (see *Banking and treasury*): `422 idempotency_key_required`,
  `422 bank_movement_already_reconciled`,
  `422 difference_filed_period_confirmation_required`,
  `422 filed_period_confirmation_required`,
  `422 probable_expense_confirmation_required`,
  `422 bank_detection_finding_not_confirmable`, `422 manual_movement_not_allowed`,
  `422 statement_balance_mismatch`, `422 bank_loan_installment_locked`,
  `422 sepa_batch_item_invalid`, `409 sepa_invoice_already_in_batch`,
  `422 sepa_expense_in_payment_order`,
  `422 bank_payee_verification_unavailable`,
  `422 bank_payee_verification_decision_required`,
  `422 bank_payee_verification_changed` and `429 bank_sync_throttled`. The plan
  caps (`402 bank_rule_limit_exceeded`, `422 bank_connection_limit_reached`,
  `422 sepa_mandate_limit_reached`, `422 sepa_batch_limit_reached`,
  `422 bank_payment_plan_limit_reached`) are not solved by retrying: tell the
  person which cap was reached.
- `401` — not authenticated (kicks off OAuth) or an invalid/expired key.

## Test mode (sandbox)

Always build and rehearse in **test mode** first (banking excepted, see the last
bullet):

- Authenticate via OAuth and pick the **Test** environment, or connect with a
  `fact_test_` key.
- A `fact_test_` key (or test OAuth grant) targets an **isolated sandbox
  company**. External effects are **switched off**: no VeriFactu submission to
  AEAT, no emails to clients, no outbound webhooks. The API surface is identical
  to live, so you can exercise create/send/convert flows safely.
- The **prefix is the source of truth** for the environment — there is no request
  parameter that flips it.
- **Banking has no sandbox.** Test companies cannot use banking, treasury or
  SEPA (the REST API answers `403 module_not_available_in_sandbox`, and a test
  key cannot be issued with those scopes): do not propose trying them there.

## Documentation (source of truth)

- MCP overview: <https://docs.factuarea.com/mcp>
- Connect: <https://docs.factuarea.com/mcp/connect>
- Authentication (OAuth + API keys): <https://docs.factuarea.com/mcp/authentication>
- Tools catalog: <https://docs.factuarea.com/mcp/tools>
- Scopes: <https://docs.factuarea.com/mcp/scopes>
- PDF templates: <https://docs.factuarea.com/guides/document-templates> · <https://docs.factuarea.com/guides/pdf-template-previews> · <https://docs.factuarea.com/guides/document-presentations> · <https://docs.factuarea.com/guides/invoice-business-data>
- ERP guides: <https://docs.factuarea.com/guides/sales-orders> · <https://docs.factuarea.com/guides/purchasing-and-receiving> · <https://docs.factuarea.com/guides/inventory-and-warehouses> · <https://docs.factuarea.com/guides/fulfilment-and-returns> · <https://docs.factuarea.com/guides/storefront> · <https://docs.factuarea.com/guides/erp-imports> · <https://docs.factuarea.com/guides/scopes-and-irreversibility>
- Banking and treasury guides: <https://docs.factuarea.com/payments/bank-connections> · <https://docs.factuarea.com/payments/bank-statement-import> · <https://docs.factuarea.com/payments/bank-reconciliation> · <https://docs.factuarea.com/payments/bank-rules> · <https://docs.factuarea.com/payments/sepa-remittances> · <https://docs.factuarea.com/payments/treasury-forecast> · <https://docs.factuarea.com/payments/bank-payments>
- What's new in banking and treasury: <https://docs.factuarea.com/changelog/banking-treasury-public-api>
- Errors: <https://docs.factuarea.com/mcp/errors>
- Test mode: <https://docs.factuarea.com/mcp/test-mode>
- Docs home: <https://docs.factuarea.com> · OpenAPI: <https://docs.factuarea.com/api/openapi>
- Dashboard / API keys: <https://app.factuarea.com/settings/developers/api-keys>

The public API and the MCP server are **included in every Factuarea plan**,
trial included. Create keys in the dashboard or connect over OAuth.

## Typical workflow

1. **Read before you write.** Use `search_*` to find documents and `get_*` for
   full detail before mutating. To bill a customer, first `search_contacts` and
   `search_products` (or `find_contact_by_tax_id`), then `create_invoice`. There
   is no `search_clients` / `create_client`: a customer is a **role** of a
   contact (`roles: ["customer"]`), and so is a supplier — `assign_contact_role`
   adds the other role to the same tax id instead of duplicating it.
2. **Stay in the sandbox** until the flow is correct (banking has no sandbox).
3. **Use the discrete transition tool** for state changes, and surface the
   Spanish `message` (or map by `code`) when a tool returns an error.
4. **Page with the cursor** (`has_more` / `next_cursor`), never with page numbers
   (the template, brand and presentation-history lists are offset lists: use
   `page` / `per_page` and `meta.total`).
5. **Plan before you move goods.** For orders, receipts, transfers and returns,
   read the plan or the statuses first (`get_sales_order_serving_plan`,
   `get_purchase_order_receiving_plan`, `get_*_statuses`), then ask the user to
   confirm each irreversible tool listed under *The ERP* and pass an
   `idempotency_key`.
6. **Reconcile and pay with a preview and a confirmation.** Read the
   suggestions (`list_bank_reconciliation_suggestions`) or verify the payees
   (`verify_bank_payees`), preview the reconciliation
   (`preview_bank_reconciliation`), tell the person what will happen and wait for
   their explicit yes, write with an `idempotency_key`, then read the resulting
   state back (`get_bank_transaction`, `get_bank_payment`).
