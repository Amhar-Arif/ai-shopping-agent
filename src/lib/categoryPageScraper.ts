/**
 * @module categoryPageScraper
 *
 * Server-side scraper for Kapruka.com category pages.
 *
 * This module is a TypeScript port of the original Python category scraper.
 * It extracts product listings from Kapruka category/browse pages using two
 * complementary strategies:
 *
 * 1. **__NEXT_DATA__ extraction (preferred)** — Parses the embedded Next.js
 *    hydration payload (`<script id="__NEXT_DATA__">`) which contains the full
 *    product array in `props.pageProps.products`.
 *
 * 2. **DOM fallback** — When the hydration payload is absent, the scraper falls
 *    back to iterating `.catalogueV2Repeater` elements and pulls data from
 *    JSON-LD blocks, anchor `data-*` attributes, and visible DOM nodes.
 *
 * Both strategies normalise output into the {@link ScrapedProduct} interface,
 * which mirrors the project's {@link KaprukaProduct} shape.
 *
 * @example
 * ```ts
 * import { scrapeProductsFromCategoryUrl } from '@/lib/categoryPageScraper';
 *
 * const products = await scrapeProductsFromCategoryUrl(
 *   'https://www.kapruka.com/shops/specialoccasions/birthday-gifts.asp',
 * );
 * console.log(products.length, 'products scraped');
 * ```
 */

import * as cheerio from 'cheerio';
import { config } from './config';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A product extracted from a Kapruka category page.
 *
 * The shape intentionally mirrors `KaprukaProduct` from `mcpClient.ts` so that
 * scraped data can be used interchangeably with MCP-sourced data.
 */
export interface ScrapedProduct {
  id: string;
  name: string;
  price: number;
  currency: string;
  imageUrl?: string;
  url?: string;
  inStock: boolean;
  category?: string;
  description?: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Browser-like User-Agent to avoid bot-detection blocks. */
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/** Timeout (ms) for each HTTP request. */
const FETCH_TIMEOUT_MS = 12_000;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Safely reads a nested property from an object using a dot-separated path.
 *
 * @param obj  - The source object.
 * @param path - Dot-separated key path, e.g. `"price.amount"`.
 * @returns The resolved value, or `undefined` if any segment is missing.
 */
function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc !== null && acc !== undefined && typeof acc === 'object') {
      return (acc as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

/**
 * Converts a raw `__NEXT_DATA__` product object into a {@link ScrapedProduct}.
 *
 * Handles the common field-name variations found across different Kapruka
 * category responses.
 */
function normalizeRawProduct(raw: Record<string, unknown>): ScrapedProduct | null {
  // --- name (required) ---
  const name = (raw['name'] ?? raw['title'] ?? '') as string;
  if (!name) return null;

  // --- id ---
  const id = String(raw['id'] ?? raw['productId'] ?? '');

  // --- price ---
  let price = 0;
  if (typeof raw['price'] === 'number') {
    price = raw['price'];
  } else if (raw['price'] && typeof raw['price'] === 'object') {
    const priceObj = raw['price'] as Record<string, unknown>;
    price = typeof priceObj['amount'] === 'number' ? priceObj['amount'] : 0;
  }

  // --- currency ---
  let currency = 'LKR';
  if (typeof raw['currency'] === 'string') {
    currency = raw['currency'];
  } else if (raw['price'] && typeof raw['price'] === 'object') {
    const priceObj = raw['price'] as Record<string, unknown>;
    if (typeof priceObj['currency'] === 'string') {
      currency = priceObj['currency'];
    }
  }

  // --- imageUrl ---
  const imageUrl = (raw['image'] ?? raw['imageUrl'] ?? raw['image_url'] ?? undefined) as
    | string
    | undefined;

  // --- url ---
  const url = (raw['url'] ?? raw['link'] ?? undefined) as string | undefined;

  // --- inStock ---
  const inStockRaw = raw['inStock'] ?? raw['in_stock'];
  const inStock = inStockRaw !== undefined ? Boolean(inStockRaw) : true;

  // --- category ---
  let category: string | undefined;
  if (typeof raw['category'] === 'string') {
    category = raw['category'];
  } else if (raw['category'] && typeof raw['category'] === 'object') {
    category = (raw['category'] as Record<string, unknown>)['name'] as string | undefined;
  }

  // --- description ---
  const description = (raw['description'] ?? raw['summary'] ?? undefined) as
    | string
    | undefined;

  return { id, name, price, currency, imageUrl, url, inStock, category, description };
}

/**
 * Normalises an array of raw product objects from `__NEXT_DATA__` into
 * {@link ScrapedProduct ScrapedProduct[]}, discarding entries that lack a name.
 */
function normalizeProducts(rawProducts: Record<string, unknown>[]): ScrapedProduct[] {
  const results: ScrapedProduct[] = [];
  for (const raw of rawProducts) {
    const product = normalizeRawProduct(raw);
    if (product) {
      results.push(product);
    }
  }
  return results;
}

/**
 * Extracts products from the Next.js `__NEXT_DATA__` script tag.
 *
 * @returns An array of {@link ScrapedProduct} if the tag exists and contains
 *          products, otherwise `null` so the caller can fall back to DOM parsing.
 */
function extractFromNextData($: cheerio.CheerioAPI): ScrapedProduct[] | null {
  const scriptEl = $('script#__NEXT_DATA__');
  if (!scriptEl.length) return null;

  try {
    const json = JSON.parse(scriptEl.html() ?? '{}') as Record<string, unknown>;
    const products = getNestedValue(json, 'props.pageProps.products');
    if (Array.isArray(products) && products.length > 0) {
      return normalizeProducts(products as Record<string, unknown>[]);
    }
  } catch {
    // Malformed JSON — fall through to DOM strategy.
  }

  return null;
}

/**
 * Parses a price string like `"Rs. 3,450.00"` or `"LKR 2500"` into a number.
 *
 * @returns The numeric price, or `0` if parsing fails.
 */
function parsePrice(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const value = parseFloat(cleaned);
  return Number.isFinite(value) ? value : 0;
}

/**
 * Extracts products from the DOM by iterating `.catalogueV2Repeater` elements.
 *
 * For each repeater the function tries three data sources in order:
 * 1. Embedded `<script type="application/ld+json">` (JSON-LD)
 * 2. Anchor tag `data-dfid` / `data-dfcustomresultid` attributes
 * 3. Visible DOM elements (heading, price, image)
 */
function extractFromDom($: cheerio.CheerioAPI): ScrapedProduct[] {
  const products: ScrapedProduct[] = [];

  $('.catalogueV2Repeater').each((_idx, el) => {
    const $card = $(el);

    let name = '';
    let price = 0;
    let currency = 'LKR';
    let imageUrl: string | undefined;
    let url: string | undefined;
    let inStock = true;
    let id = '';

    // --- 1. JSON-LD ---
    const ldScript = $card.find('script[type="application/ld+json"]');
    if (ldScript.length) {
      try {
        const ld = JSON.parse(ldScript.html() ?? '{}') as Record<string, unknown>;
        name = (ld['name'] as string) ?? '';
        imageUrl = (ld['image'] as string) ?? undefined;
        url = (ld['url'] as string) ?? undefined;

        const offers = ld['offers'] as Record<string, unknown> | undefined;
        if (offers) {
          const offerPrice = offers['price'];
          price =
            typeof offerPrice === 'number'
              ? offerPrice
              : typeof offerPrice === 'string'
                ? parsePrice(offerPrice)
                : 0;
          currency = (offers['priceCurrency'] as string) ?? 'LKR';
          const availability = (offers['availability'] as string) ?? '';
          inStock = !availability.toLowerCase().includes('outofstock');
        }
      } catch {
        // Invalid JSON-LD — continue to other sources.
      }
    }

    // --- 2. Anchor data-attributes & href ---
    const anchor = $card.find('a[data-dfid], a[data-dfcustomresultid], a[href]').first();
    if (anchor.length) {
      id = id || (anchor.attr('data-dfid') ?? anchor.attr('data-dfcustomresultid') ?? '');
      url = url || anchor.attr('href') || undefined;
    }

    // --- 3. Fallback DOM elements ---
    if (!name) {
      const headingEl = $card.find('.catalogueV2heading');
      name = headingEl.text().trim();
    }

    if (price === 0) {
      const priceEl = $card.find('.CatalogueV2price, .catalogueV2converted').first();
      if (priceEl.length) {
        price = parsePrice(priceEl.text());
      }
    }

    if (!imageUrl) {
      const imgEl = $card.find('img').first();
      imageUrl = imgEl.attr('src') || imgEl.attr('data-src') || undefined;
    }

    // Only include products that have at least a name.
    if (name) {
      products.push({ id, name, price, currency, imageUrl, url, inStock });
    }
  });

  return products;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Fetches a single Kapruka category page URL and extracts products.
 *
 * The function first attempts to read the `__NEXT_DATA__` hydration payload
 * (Method 1). If that is unavailable or empty it falls back to DOM-based
 * extraction via `.catalogueV2Repeater` elements (Method 2).
 *
 * @param url - Full URL of a Kapruka category / browse page.
 * @returns A promise that resolves to the array of scraped products.
 *
 * @example
 * ```ts
 * const products = await scrapeProductsFromCategoryUrl(
