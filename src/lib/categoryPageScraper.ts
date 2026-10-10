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
