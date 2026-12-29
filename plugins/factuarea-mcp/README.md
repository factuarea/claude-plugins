# factuarea-mcp

Connects [Claude Code](https://claude.com/claude-code) to the
**[Factuarea](https://factuarea.com) MCP server** — the Factuarea public API
exposed as tools for invoicing, quotes, pro-formas, delivery notes, transport
control documents (DeCA), recurring & purchase invoices, sales orders, purchase
orders and goods receipts, warehouses with stock transfers and reservations,
fulfilment and carriers, returns, storefront credentials, contacts — customers and
suppliers are roles of one contact — products, price lists, document series,
banking and treasury (bank accounts, statements, reconciliation, SEPA remittances
and payments), taxes, VeriFactu (AEAT), tasks and projects, and webhooks for
Spanish companies.

The plugin ships two things:

- the **MCP server** declaration (`https://mcp.factuarea.com`, HTTP
  transport) — the full server, with the whole tool catalog — so Claude can call
  Factuarea tools directly; and
- a **skill** that gives Claude the context to use them well — scopes, cursor
  pagination, UUID v7 identity, the error envelope, and test (sandbox) mode.

The titles, descriptions, prompts and resources of the tools are in English.
Error messages still come back in Spanish, so branch on the error `code`, never
on the message. A compact server for clients with little context is available
separately: see [Compact alternative: `/core`](#compact-alternative-core).

## Install

In Claude Code:

```text
/plugin marketplace add factuarea/claude-plugins
/plugin install factuarea-mcp@factuarea
```

`/plugin marketplace add` registers this catalog; `/plugin install` installs the
plugin from it. To update later, run `/plugin marketplace update factuarea`.

## Connect the server

The plugin declares the server **without an auth header**, so the recommended
path is OAuth:

1. Run `/mcp`, pick **factuarea**, choose **Authenticate**.
2. Approve in the browser — Dynamic Client Registration + PKCE are automatic. On
   the consent screen you **select the company and the environment** (live or
   test) and the scopes to grant.

Prefer to use your own API key instead? Connect with a static header:

```bash
claude mcp add --transport http factuarea https://mcp.factuarea.com \
  --header "Authorization: Bearer fact_live_xxxxxxxxxxxxxxxxxxxxxxxx"
```

The canonical endpoint is the root `https://mcp.factuarea.com`; the older
`https://mcp.factuarea.com/mcp` keeps working as a compatibility alias. Both
serve the full catalog: the plugin does not connect the compact server below and
has no Code Mode.

Use a `fact_test_` key for the isolated sandbox (external effects off).

## Compact alternative: `/core`

For clients with little context, Factuarea also publishes a compact server at
`https://mcp.factuarea.com/core`: a short catalog of the most used tools plus
**Code Mode**, five tools to search the catalog, describe one tool and run
read, write or destructive scripts, so Claude can find any tool of the full
catalog and chain several of them in one short script instead of loading every
schema up front. It keeps the same scopes, plan and module checks, idempotency
keys and company isolation as the full server. Add it as a separate server:

```bash
claude mcp add --transport http factuarea-core https://mcp.factuarea.com/core
```

The plugin keeps connecting the full server. Code Mode, the recipes and the dry
run are documented at <https://docs.factuarea.com/mcp/code-mode>.

## Use it

Once connected, just ask Claude to work with your Factuarea data — "list this
quarter's unpaid invoices", "create a draft invoice for Acme S.L.", "check the
VeriFactu chain", "add a webhook endpoint", "list the tasks assigned to me this
week", "record this supplier invoice as an expense of my music lessons",
"prepare the DeCA for tomorrow's delivery notes", "show me the serving plan of
this sales order", "what is still pending to receive on this purchase
order", "move 20 units to the second warehouse", "reconcile this bank movement
with its invoice", "what will my cash look like in three months", "prepare a
SEPA direct debit remittance". The skill loads automatically to guide those
calls; you can also invoke it manually:

```text
/factuarea-mcp:factuarea-mcp
```

## What the skill knows

- **Connecting** via OAuth (consent with company + environment selection) or an
  API key header.
- **Channel policy** — an API key with scope `*` reaches **1077 tools**; OAuth reaches
  **905**, because **172** sit behind scopes the consent catalog never grants —
  account and credential administration, account
  webhooks and request logs, `verifactu:write`,
  connected stores, workforce actions taken on someone's behalf,
  irreversible operations such as `delivery_notes:gdpr_forget`,
  `automations:delete`, `warehouses:delete` or the storefront credentials
  (`storefront_keys:*`), and reading bank accounts and movements or working with
  the bank connection (`bank_accounts:read`, `bank_transactions:read`,
  `bank_connections:read`, `bank_connections:write`). Managed-account tools need
  the privileged scope `accounts:*`, which `*` does not cover and OAuth never
  grants, and the account-administration tools need their own scopes too; bulk
  import of managed accounts has no MCP tool. Bank payments
  (`bank_payments:read`, `bank_payments:write`) and starting, renewing or
  revoking a bank connection (`bank_connections:connect`) are privileged too:
  only an API key that names the scope reaches them, and neither of the two is
  available yet: they answer `422` (`provider_not_released`,
  `bank_payment_not_released`).
- **52 tool domains** with their tool counts, OAuth reach and scopes — tasks and
  projects (deleting them is API-key only), the ERP families (sales orders,
  purchase orders and goods receipts, warehouses and stock, fulfilment and
  carriers, returns, storefront credentials), banking and treasury, users,
  notifications, the agenda and the PDF template library among them — plus which
  tools also need a plan module (the six ERP modules come with Avanzado and
  Enterprise, banking with every plan and SEPA remittances from Profesional) and
  how feature flags further narrow what's listed.
- **Discovery** — the tools you get come from `tools/list` (scopes, plan and
  modules), never from a fixed list.
- **Expenses** — categories, the economic activity of each expense
  (`list_company_activities`) or its mark as shared by several, the share of the
  VAT deducted on each line (Modelo 303) as opposed to the share of the expense
  that counts for IRPF (Modelo 130), the VAT classification, fixed assets and the
  VAT registers. Claude asks which activity an expense belongs to when it cannot
  know, and never makes up a percentage or gives tax advice.
- **The ERP** — sales orders (serving plan, delivery notes per warehouse,
  conversion to invoice), purchase orders and goods receipts (receiving plan,
  rejections, reorder suggestions, invoice matching), warehouses, stock
  transfers and reservations, fulfilment with carriers and shipping labels,
  returns with refund preview, which tools are irreversible and need the user's
  confirmation plus an `idempotency_key`, and the import of warehouses, initial
  stock and orders from a file.
- **Banking and treasury** — reconciliation with a read-only preview first
  (`preview_bank_reconciliation`, then `reconcile_bank_transaction`) and its undo
  (`unreconcile_bank_transaction`); SEPA mandates and remittances
  (`create_sepa_mandate`, `create_sepa_batch`, `issue_sepa_batch`); the cash
  forecast and treasury reports (`get_treasury_forecast`); and privileged bank
  payments, from the Profesional plan, that verify the payee first
  (`verify_bank_payees`, `create_bank_payment`, `approve_bank_payment`).
  Irreversible tools need the user's confirmation plus an `idempotency_key`,
  reused only to retry the same call. An OAuth connection can reconcile and undo
  but cannot list movements or run the preview, so previewing first needs an API
  key. Statement imports, attachment uploads and downloads, loan schedule files
  and the bank's status report of a remittance have no tool (use the REST API),
  and a signed mandate document is uploaded from the web app.
- **PDF templates and presentation** — the template, brand, preview and artifact
  tools (`pdf_templates:read` / `pdf_templates:write`, previews also `pdfs:read`),
  sales and purchase orders and the six warehouse sheets as part of the library,
  the public link that follows the latest shared version or pins one,
  assets as base64 (REST uses multipart), versions as `expected_version`, the `428`
  presentation precondition, `412`/`409` recovery, pending PDFs with `Retry-After`,
  `idempotency_key` on irreversible tools and no blind FACe retries.
- **Task links to ERP documents and DeCA proposals** — tasks linked to
  orders, receipts and stock transfers, a transport document proposed from a
  shipment or a stock transfer, and the company-wide stock ledger.
- **Transport control documents (DeCA)** — what the DeCA is (not a delivery
  note, an invoice or a VeriFactu record), its lifecycle (draft, issued,
  closed, cancelled, superseded; modifying an issued one adds a version), and
  the irreversible tools that need the user's confirmation.
- **Identity** — opaque `id` (UUID v7), foreign keys as `*_id`.
- **Cursor pagination** — `{ data, has_more, next_cursor }`, no page numbers
  (the template, brand and presentation-history lists are offset lists with
  `page` / `per_page`).
- **Errors** — a failure inside a tool comes back as a result with
  `isError: true` and the REST error contract in `_meta["com.factuarea/error"]`
  (`code`, `http_status`, `hint`, `param`, `subcode`, `details`); the checks that
  run before the tool answer a JSON-RPC error with the same `code` in
  `error.data`. Then `insufficient_scope`, `module_not_in_plan`, `422`
  business-rule violations, `422 idempotency_key_reused`, `409` stale versions
  and `429` with `Retry-After`.
- **Test mode** — the `fact_test_` prefix / test OAuth grant points at an
  isolated sandbox with external effects switched off.

## Resources

- MCP docs: <https://docs.factuarea.com/mcp> — connect · authentication · tools ·
  scopes · errors · test-mode
- PDF templates: [library](https://docs.factuarea.com/guides/document-templates) ·
  [previews and artifacts](https://docs.factuarea.com/guides/pdf-template-previews) ·
  [presentations](https://docs.factuarea.com/guides/document-presentations) ·
  [invoice business data](https://docs.factuarea.com/guides/invoice-business-data)
- ERP: [sales orders](https://docs.factuarea.com/guides/sales-orders) ·
  [purchasing and receiving](https://docs.factuarea.com/guides/purchasing-and-receiving) ·
  [inventory and warehouses](https://docs.factuarea.com/guides/inventory-and-warehouses) ·
  [fulfilment and returns](https://docs.factuarea.com/guides/fulfilment-and-returns) ·
  [storefront](https://docs.factuarea.com/guides/storefront) ·
  [ERP imports](https://docs.factuarea.com/guides/erp-imports)
- Docs home: <https://docs.factuarea.com>
- Dashboard / API keys: <https://app.factuarea.com/settings/developers/api-keys>
- Contact: `info@factuarea.com`
- MCP server repository: <https://github.com/factuarea/factuarea-mcp>

## License

[MIT](../../LICENSE)
