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
): Promise<KaprukaOrderResult | null> {
  const result = await createOrder(productIdOrItems as any, quantityOrRecipient as any, recipientDetail as any, deliveryDate, giftMessage);
  if (!result.success || !result.data) {
    console.error("[Pillar1] createOrder failed:", result.error);
    return null;
  }
  return result.data;
}

// ── Pillar 2 — Grasshoppers Logistics ─────────────────────────────────────

/**
 * Verify delivery availability to a Sri Lankan city on a given date.
 */
export async function pillar2_checkDelivery(
  city: string,
  date: string,
  productId: string
): Promise<KaprukaDeliveryResult | null> {
  const result = await checkDelivery(city, date, productId);
  if (!result.success || !result.data) {
    console.error("[Pillar2] checkDelivery failed:", result.error);
    return null;
  }
  return result.data;
}

/**
 * Get live order tracking status and step timeline.
 */
export async function pillar2_trackOrder(
  orderId: string
): Promise<KaprukaTrackingResult | null> {
  const result = await trackOrder(orderId);
  if (!result.success || !result.data) {
    console.error("[Pillar2] trackOrder failed:", result.error);
    return null;
  }
  return result.data;
}

/**
 * Search for valid Grasshoppers delivery cities by partial name.
 */
export async function pillar2_findCity(partialName: string): Promise<KaprukaCity[]> {
  const result = await listDeliveryCities(partialName);
  if (!result.success || !result.data) {
    console.error("[Pillar2] listDeliveryCities failed:", result.error);
    return [];
  }
  return result.data;
}

// ── Pillar 3 — Partner Central / SME ──────────────────────────────────────

/**
 * Search products with SME/local artisan prioritisation.
 * Thin wrapper over Pillar 1 search with smeFirst = true.
 */
export async function pillar3_searchSMEProducts(
  query: string,
  options: { maxPriceLKR?: number; limit?: number; currency?: string } = {}
): Promise<KaprukaProduct[]> {
  return pillar1_searchProducts(query, { smeFirst: true, maxPriceLKR: options.maxPriceLKR, currency: options.currency });
}



// ── Pillar 5 — Services Platform ───────────────────────────────────────────

export type ServiceCategory =
  | "electrical"
  | "plumbing"
  | "ac_repair"
  | "cleaning"
  | "pest_control"
  | "painting"
  | "carpentry"
  | "unknown";

export interface ServiceProvider {
  id: string;
  name: string;
  category: ServiceCategory;
  specialization: string;
  rating: number;        // 1–5
  reviewCount: number;
  experienceYears: number;
  coverageAreas: string[];
  pricingLKR: string;    // e.g. "Rs. 1,500 – 5,000 per visit"
  phone: string;         // Masked for stub
  verified: boolean;
  responseTime: string;  // e.g. "Within 2 hours"
}

/** Stub service provider registry — realistic Sri Lankan service providers */
const SERVICE_REGISTRY: Record<ServiceCategory, ServiceProvider[]> = {
  electrical: [
    {
      id: "sv-elec-001", name: "Nimal Electrical Services", category: "electrical",
      specialization: "Domestic wiring, MCB panels, fault diagnosis",
      rating: 4.8, reviewCount: 142, experienceYears: 12,
      coverageAreas: ["Colombo", "Gampaha", "Kalutara"],
      pricingLKR: "Rs. 1,500 – 6,000 per visit",
      phone: "+94 77 *** ****", verified: true, responseTime: "Within 2 hours",
    },
    {
      id: "sv-elec-002", name: "Lanka Power Solutions", category: "electrical",
      specialization: "Solar installations, 3-phase wiring, generator setups",
      rating: 4.6, reviewCount: 89, experienceYears: 8,
      coverageAreas: ["Colombo", "Kandy", "Galle"],
      pricingLKR: "Rs. 2,000 – 15,000 per visit",
      phone: "+94 71 *** ****", verified: true, responseTime: "Same day",
    },
    {
      id: "sv-elec-003", name: "Suresh Home Electricals", category: "electrical",
      specialization: "Plug repairs, fan/light fittings, socket replacement",
      rating: 4.4, reviewCount: 56, experienceYears: 6,
      coverageAreas: ["Colombo", "Nugegoda", "Maharagama"],
      pricingLKR: "Rs. 800 – 3,000 per visit",
      phone: "+94 76 *** ****", verified: false, responseTime: "Within 3 hours",
