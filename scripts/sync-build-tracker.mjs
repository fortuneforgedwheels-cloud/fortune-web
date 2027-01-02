#!/usr/bin/env node
/**
 * Sync paid wheel orders into ff_build_tracker metaobjects.
 *
 * Requires an Admin API token with read_orders and write_metaobjects:
 *   SHOPIFY_ADMIN_TOKEN=shpat_... node scripts/sync-build-tracker.mjs
 *
 * Giveaway, cap-only, and surcharge-only orders are skipped.
 */
import { readFileSync } from "node:fs";

const STORE = process.env.SHOPIFY_FLAG_STORE || "bb6223-6f.myshopify.com";
const TOKEN = process.env.SHOPIFY_ADMIN_TOKEN || "";
const API = "2025-10";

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
  return Object.entries(fields)
    .filter(([, value]) => value)
    .map(([key, value]) => ({ key, value: String(value) }));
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

async function upsert(order) {
  const handle = String(order.name || "").replace("#", "").toLowerCase();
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
        fields: fieldsFromOrder(order),
      },
    }
  );
  const errors = data.metaobjectUpsert.userErrors || [];
  if (errors.length) {
    throw new Error(`${handle}: ${errors.map((err) => err.message).join("; ")}`);
  }
  return handle;
}

const orders = (await fetchOrders()).filter((order) => !shouldSkip(order));
let synced = 0;
for (const order of orders) {
  await upsert(order);
  synced += 1;
}
console.log(`Synced ${synced} build tracker records.`);
