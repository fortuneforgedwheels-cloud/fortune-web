#!/usr/bin/env node
/**
 * Sync Shopify orders and QuickBooks invoices into ff_build_tracker metaobjects.
 *
 * Shopify:
 *   SHOPIFY_ADMIN_TOKEN=shpat_... node scripts/sync-build-tracker.mjs
 *
 * QuickBooks invoices can be passed as a JSON export from the connected
 * QuickBooks company (MCP invoice list or a saved export):
 *   QBO_INVOICE_EXPORT=/tmp/qbo-invoices.json node scripts/sync-build-tracker.mjs
 *
 * Optional live QuickBooks pull when a company token is available:
 *   QBO_ACCESS_TOKEN=... QBO_REALM_ID=... node scripts/sync-build-tracker.mjs
 *
 * Giveaway, cap-only, and surcharge-only Shopify orders are skipped.
 * Records without an email are skipped because lookup requires the order email.
 */
import { readFileSync } from "node:fs";

const STORE = process.env.SHOPIFY_FLAG_STORE || "bb6223-6f.myshopify.com";
const TOKEN = process.env.SHOPIFY_ADMIN_TOKEN || "";
const API = "2025-10";
const QBO_EXPORT = process.env.QBO_INVOICE_EXPORT || "";
const QBO_TOKEN = process.env.QBO_ACCESS_TOKEN || "";
const QBO_REALM = process.env.QBO_REALM_ID || "";

if (!TOKEN) {
  console.error("Missing SHOPIFY_ADMIN_TOKEN with read_orders and write_metaobjects.");
  process.exit(1);
}

const SKIP = ["sweepstakes", "1998 bmw m3", "style 21", "entry to win", "drag-pack"];

async function gql(query, variables = {}) {
  const res = await fetch(`https://${STORE}/admin/api/${API}/graphql.json`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": TOKEN,
    },
    body: JSON.stringify({ query, variables }),
  });
  const payload = await res.json();
  if (payload.errors) {
    throw new Error(JSON.stringify(payload.errors));
  }
  return payload.data;
}

function titlesOf(order) {
  return (order.lineItems?.nodes || []).map((item) => item.title || "").join(" | ");
}

function shouldSkip(order) {
  const titles = titlesOf(order).toLowerCase();
  return !order.email || SKIP.some((word) => titles.includes(word));
}

function attrMap(order) {
  const merged = {};
  for (const item of order.lineItems?.nodes || []) {
    for (const attr of item.customAttributes || []) {
      const key = (attr.key || "").trim();
      const value = (attr.value || "").trim();
      if (key && value && !merged[key]) merged[key] = value;
    }
  }
  return merged;
}

function primaryItem(order) {
  const items = order.lineItems?.nodes || [];
  return (
    items.find((item) => {
      const title = (item.title || "").toLowerCase();
      return !title.includes("surcharge") && !title.includes("selections");
    }) || items[0] || {}
  );
}

function seriesOf(title) {
  const value = (title || "").toLowerCase();
  if (value.includes("beadlock")) return "Beadlock";
  if (value.includes("two-piece") || value.includes("two piece") || value.includes("2-piece")) {
    return "Two-Piece";
  }
  return "Monoblock";
}

function grab(label, text) {
  const match = String(text || "").match(new RegExp(`${label}\\s*:\\s*(.+)`, "i"));
  return match ? match[1].split("\n")[0].trim() : "";
}

function fitmentFromText(text) {
  const front = String(text || "").match(/Front\s*:\s*([^\n|/]+)/i);
  const rear = String(text || "").match(/Rear\s*:\s*([^\n|/]+)/i);
  if (front && rear) {
    return {
      fitment: `Front ${front[1].trim()} / Rear ${rear[1].trim()}`,
      front_spec: front[1].trim(),
      rear_spec: rear[1].trim(),
    };
  }
  return { fitment: "", front_spec: "", rear_spec: "" };
}

function fieldList(fields) {
  return Object.entries(fields)
    .filter(([, value]) => value)
    .map(([key, value]) => ({ key, value: String(value) }));
}

function fieldsFromOrder(order) {
  const item = primaryItem(order);
  const attrs = attrMap(order);
  const title = item.product?.title || item.title || "";
  const variant = item.variantTitle || "";
  let fitment = attrs["Certified Fitment"] || "";
  if (!fitment && variant) {
    fitment = variant.replace(/\s*\/\s*RE-USE MY FACTORY CAPS/i, "").trim();
    if (/re-use my factory caps/i.test(fitment)) fitment = "";
  }
  let finish = attrs["FACE COLOR"] || attrs.COLOR || attrs.Finish || "";
  if (finish.includes("|")) finish = finish.split("|")[0].trim();
  const orderNumber = String(order.name || "").replace("#", "");
  const fields = {
    order_number: orderNumber,
    invoice_number: orderNumber,
    confirmation_number: order.confirmationNumber || "",
    email: String(order.email || "").trim(),
    first_name: order.customer?.firstName || "",
    started_at: order.createdAt,
    product_title: title,
    design: attrs.Design || title,
    series: seriesOf(title),
    finish,
    vehicle: (attrs["Year / Make / Model"] || attrs["year/make/model"] || "").trim(),
    fitment,
    image_url: item.image?.url || "",
    fulfillment_status: order.displayFulfillmentStatus || "",
    financial_status: order.displayFinancialStatus || "",
  };
  const certified = attrs["Certified Fitment"] || "";
  const split = certified.match(/Front\s+([^/]+)\/\s*Rear\s+(.+)/i);
  if (split) {
    fields.front_spec = split[1].trim();
    fields.rear_spec = split[2].trim();
  }
  return fieldList(fields);
}

function invoiceLines(invoice) {
  return (invoice.lines || invoice.Line || []).filter((line) => line && (line.description || line.Description || line.item_name));
}

function invoiceText(invoice) {
  return invoiceLines(invoice)
    .map((line) => [line.description || line.Description || "", line.item_name || line.SalesItemLineDetail?.ItemRef?.name || ""].join("\n"))
    .join("\n");
}

function invoiceDoc(invoice) {
  return String(invoice.reference_number || invoice.DocNumber || invoice.doc_number || "").trim();
}

function invoiceEmail(invoice) {
  return String(invoice.contact?.email || invoice.BillEmail?.Address || invoice.email || "").trim();
}

function invoiceDate(invoice) {
  const raw = invoice.txn_date || invoice.TxnDate || invoice.created_at || "";
  if (!raw) return "";
  return raw.includes("T") ? raw : `${raw}T12:00:00Z`;
}

function fieldsFromInvoice(invoice) {
  const text = invoiceText(invoice);
  const firstLine = invoiceLines(invoice)[0] || {};
  const title = firstLine.item_name || firstLine.SalesItemLineDetail?.ItemRef?.name || firstLine.description || "Forged wheels";
  const specs = fitmentFromText(text);
  const display = String(invoice.contact?.display_name || invoice.CustomerRef?.name || "").trim();
  const firstName = display && !display.includes("@") ? display.split(/\s+/)[0] : "";
  const balance = invoice.balance_amount ?? invoice.Balance ?? 0;
  const paid = Number(balance) === 0;
  const doc = invoiceDoc(invoice);
  return fieldList({
    order_number: doc,
    invoice_number: doc,
    email: invoiceEmail(invoice),
    first_name: firstName,
    started_at: invoiceDate(invoice),
    product_title: title,
    design: title,
    series: seriesOf(`${title} ${text}`),
    finish: grab("Finish", text) || grab("Face", text),
    vehicle: grab("Vehicle", text),
    fitment: specs.fitment,
    front_spec: specs.front_spec,
    rear_spec: specs.rear_spec,
    fulfillment_status: "UNFULFILLED",
    financial_status: paid ? "PAID" : "PENDING",
  });
}

async function fetchOrders() {
  const orders = [];
  let after = null;
  for (;;) {
    const data = await gql(
      `query Orders($after: String) {
        orders(first: 50, after: $after, query: "financial_status:paid", sortKey: CREATED_AT, reverse: true) {
          pageInfo { hasNextPage endCursor }
          nodes {
            name createdAt confirmationNumber displayFinancialStatus displayFulfillmentStatus email
            customer { firstName }
            lineItems(first: 8) {
              nodes { title variantTitle customAttributes { key value } image { url } product { title } }
            }
          }
        }
      }`,
      { after }
    );
    orders.push(...data.orders.nodes);
    if (!data.orders.pageInfo.hasNextPage) break;
    after = data.orders.pageInfo.endCursor;
  }
  return orders;
}

function loadInvoiceExport(path) {
  const payload = JSON.parse(readFileSync(path, "utf8"));
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.invoices)) return payload.invoices;
  if (Array.isArray(payload.QueryResponse?.Invoice)) return payload.QueryResponse.Invoice;
  throw new Error(`Could not read invoices from ${path}`);
}

async function fetchQuickBooksInvoices() {
  if (QBO_EXPORT) return loadInvoiceExport(QBO_EXPORT);
  if (!QBO_TOKEN || !QBO_REALM) return [];
  const invoices = [];
  let start = 1;
  for (;;) {
    const query = encodeURIComponent(`select * from Invoice startposition ${start} maxresults 100`);
    const res = await fetch(
      `https://quickbooks.api.intuit.com/v3/company/${QBO_REALM}/query?query=${query}&minorversion=75`,
      { headers: { Authorization: `Bearer ${QBO_TOKEN}`, Accept: "application/json" } }
    );
    const payload = await res.json();
    const page = payload.QueryResponse?.Invoice || [];
    invoices.push(...page);
    if (page.length < 100) break;
    start += 100;
  }
  return invoices;
}

async function upsert(handle, fields) {
  const data = await gql(
    `mutation Upsert($handle: MetaobjectHandleInput!, $metaobject: MetaobjectUpsertInput!) {
      metaobjectUpsert(handle: $handle, metaobject: $metaobject) {
        metaobject { handle }
        userErrors { field message }
      }
    }`,
    {
      handle: { type: "ff_build_tracker", handle },
      metaobject: {
        capabilities: { publishable: { status: "ACTIVE" } },
        fields,
      },
    }
  );
  const errors = data.metaobjectUpsert.userErrors || [];
  if (errors.length) {
    throw new Error(`${handle}: ${errors.map((err) => err.message).join("; ")}`);
  }
  return handle;
}

function shopifyHandle(order) {
  return String(order.name || "").replace("#", "").toLowerCase();
}

const orders = (await fetchOrders()).filter((order) => !shouldSkip(order));
const usedHandles = new Set();
let shopifySynced = 0;
for (const order of orders) {
  const handle = shopifyHandle(order);
  await upsert(handle, fieldsFromOrder(order));
  usedHandles.add(handle);
  shopifySynced += 1;
}

const invoices = (await fetchQuickBooksInvoices()).filter((invoice) => invoiceDoc(invoice) && invoiceEmail(invoice));
let invoiceSynced = 0;
for (const invoice of invoices) {
  const doc = invoiceDoc(invoice);
  const fields = fieldsFromInvoice(invoice);
  const alias = `inv-${doc}`.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 255);
  await upsert(alias, fields);
  usedHandles.add(alias);
  const bare = doc.toLowerCase();
  if (/^[a-z0-9]+$/.test(bare) && !usedHandles.has(bare)) {
    await upsert(bare, fields);
    usedHandles.add(bare);
  }
  invoiceSynced += 1;
}

console.log(`Synced ${shopifySynced} Shopify orders and ${invoiceSynced} QuickBooks invoices.`);
