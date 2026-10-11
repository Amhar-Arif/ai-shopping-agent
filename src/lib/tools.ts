/**
 * tools.ts
 * ---------------------------------------------------------------------------
 * 5-Pillar Tool Layer for the Kapruka AI Agent.
 *
 * Each Pillar maps to a group of tools. Tools call the Kapruka MCP server
 * via mcpClient.ts (Pillars 1–2) or implement custom logic (Pillars 3–5).
 *
 * Pillar 1 — Domestic E-Commerce  (MCP: search, details, checkout)
 * Pillar 2 — Grasshoppers Logistics (MCP: delivery check, tracking, cities)
 * Pillar 3 — Partner Central / SME  (MCP search + SME tagging)
 * Pillar 4 — Services Platform      (Custom: stub service provider registry)
 * ---------------------------------------------------------------------------
 */

import {
  searchProducts,
  getProduct,
  createOrder,
  checkDelivery,
  trackOrder,
  listDeliveryCities,
  getCachedCategories,
  KaprukaProduct,
  KaprukaOrderResult,
  KaprukaDeliveryResult,
  KaprukaTrackingResult,
  KaprukaCity,
  KaprukaCategoryDeep,
} from "./mcpClient";

import { scrapeProductsFromCategoryUrl, scrapeMultipleCategoryUrls } from "./categoryPageScraper";

// Re-export shared types so API route can use them
export type {
  KaprukaProduct,
  KaprukaOrderResult,
  KaprukaDeliveryResult,
  KaprukaTrackingResult,
  KaprukaCity,
  KaprukaCategoryDeep,
};

// Re-export functions for category browse
export { getCachedCategories, scrapeMultipleCategoryUrls };

// ── Pillar 1 — Domestic E-Commerce ────────────────────────────────────────

/**
 * Search Kapruka's live catalog via MCP.
 * SME products are tagged with isSME = true for Pillar 3 highlighting.
 */
export async function pillar1_searchProducts(
  query: string,
  options: { maxPriceLKR?: number; smeFirst?: boolean; currency?: string } = {}
): Promise<KaprukaProduct[]> {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    return [];
  }
  const result = await searchProducts(trimmedQuery, {
    maxPrice: options.maxPriceLKR,
    inStockOnly: false,
    currency: options.currency,
  });

  if (!result.success || !result.data) {
    console.error("[Pillar1] searchProducts failed:", result.error);
    return [];
  }

  let products = result.data;

  // Pillar 3 SME tagging: heuristic — tag products from local/artisan categories
  if (options.smeFirst) {
    const smeKeywords = [
      "handmade", "artisan", "local", "traditional", "ceylon", "batik",
      "craft", "sme", "small", "homemade", "natural", "organic", "sri lanka"
    ];
    products = products.map((p) => {
      const combined = `${p.name} ${p.category || ""} ${p.description || ""}`.toLowerCase();
      const isSME = smeKeywords.some((kw) => combined.includes(kw));
      return { ...p, isSME };
    });
    // Sort SME products first
    products.sort((a, b) => (b.isSME ? 1 : 0) - (a.isSME ? 1 : 0));
  }

  return products.slice(0, 50);
}

/**
 * Fetch full product details by Kapruka product ID.
 */
export async function pillar1_getProductDetails(
  productId: string
): Promise<KaprukaProduct | null> {
  const result = await getProduct(productId);
  if (!result.success || !result.data) {
    console.error("[Pillar1] getProduct failed:", result.error);
    return null;
  }
  return result.data;
}

/**
 * Create a guest checkout order on Kapruka.
 * Returns a 60-min locked click-to-pay URL.
 */
export async function pillar1_createOrderLink(
  productIdOrItems: string | Array<{ productId: string; quantity: number }>,
  quantityOrRecipient: number | { name: string; phone: string; address: string; city: string },
  recipientDetail?: { name: string; phone: string; address: string; city: string },
  deliveryDate?: string,   // YYYY-MM-DD — passed through to kapruka_create_order
  giftMessage?: string     // optional gift message — passed as gift_message to MCP
