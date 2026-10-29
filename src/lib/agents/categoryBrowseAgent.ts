/**
 * Category Browse Agent
 *
 * An LLM-based agent that receives a user's broad or generic shopping query
 * together with the full Kapruka category tree (fetched from MCP) and uses
 * Gemini to select the 1–3 best-matching subcategories with their URLs.
 *
 * The agent builds a compressed, numbered representation of the tree, asks
 * the LLM for structured JSON, groups the categories by concept, and validates 
 * every returned URL against the original tree before handing the result back to the caller.
 */

import { GoogleGenAI } from "@google/genai";

// ── Types ────────────────────────────────────────────────────────────────────

/** A single main category with optional subcategories, as returned by MCP. */
export interface KaprukaCategoryDeep {
  name: string;
  url?: string;
  subcategories?: Array<{
    name: string;
    url?: string;
  }>;
}

/** The structured result returned by {@link categoryBrowseAgent}. */
export interface CategoryBrowseDecision {
  categoryGroups: Array<{
    groupName: string;
    categories: Array<{
      mainCategory: string;
      subcategory: string;
      url: string;
      reason: string;
    }>;
  }>;
  responseIntro: string;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Builds a compact, numbered string representation of the category tree
 * suitable for inclusion in an LLM prompt.
 */
function buildCompressedCategoryList(categoryTree: KaprukaCategoryDeep[]): string {
  return categoryTree
    .map((cat, idx) => {
      const header = `${idx + 1}. ${cat.name}${cat.url ? ` (${cat.url})` : ""}`;
      const subs = (cat.subcategories ?? [])
        .map((sub) => `   - ${sub.name}${sub.url ? ` (${sub.url})` : ""}`)
        .join("\n");
      return subs ? `${header}\n${subs}` : header;
    })
    .join("\n");
}

/**
 * Collects every valid URL present in the category tree into a `Set` for
 * O(1) existence checks during post-LLM validation.
 */
function collectValidUrls(categoryTree: KaprukaCategoryDeep[]): Set<string> {
  const urls = new Set<string>();
  for (const cat of categoryTree) {
    if (cat.url) urls.add(cat.url);
    for (const sub of cat.subcategories ?? []) {
      if (sub.url) urls.add(sub.url);
    }
  }
  return urls;
}

/**
 * Attempts a simple keyword-based fallback match against the category tree.
 * Returns the first main category (and optionally its best subcategory)
 * whose name partially matches any word in the user's query.
 */
function fallbackMatch(
  message: string,
  categoryTree: KaprukaCategoryDeep[],
): CategoryBrowseDecision {
  const queryWords = message
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2);

  for (const cat of categoryTree) {
    const catNameLower = cat.name.toLowerCase();
    const matched = queryWords.some((w) => catNameLower.includes(w));
    if (!matched) continue;

    // Prefer a matching subcategory if one exists
    const matchingSub = (cat.subcategories ?? []).find((sub) =>
      queryWords.some((w) => sub.name.toLowerCase().includes(w)),
    );

    const pick = matchingSub ?? cat;
    if (!pick.url) continue;

    return {
      categoryGroups: [
        {
          groupName: cat.name,
          categories: [
            {
