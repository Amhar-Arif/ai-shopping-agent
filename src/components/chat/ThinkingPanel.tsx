"use client";

import type { InlineProduct } from "@/types/sourcing";
import { Box, Check, ChevronDown, Loader2 } from "lucide-react";
import { useState } from "react";

interface ThinkingStep {
  step: string;
  status: "running" | "completed";
  content: string;
  durationMs?: number;
  terms?: string[];  // baseLlmTerms: one capsule per user-intent term
  term?: string;     // per-pipeline term (searching_kapruka, validating_relevance)
  _key?: string;     // internal dedup key (step__term)
}

interface ThinkingPanelProps {
  steps: ThinkingStep[];
  activeToolCall?: { name: string; args: unknown } | null;
  activeToolCalls?: Array<{ name: string; args: unknown }>; // for parallel search display
  isGenerating: boolean;
  hasText: boolean;
  inlineProducts?: InlineProduct[];
  productGroups?: Array<{ title: string; products: InlineProduct[] }>; // pre-filtered backend groups
  activeQueryText?: string;
  onViewDetails?: (products: InlineProduct[], queryHint?: string) => void; // opens product modal from thought panel
}

// Maps step keys to B2B capsule badge titles
function getStepBadge(stepKey: string): string | null {
  const badgeMap: Record<string, string> = {
    searching_kapruka:   "Product search",
    validating_relevance: "Relevance check",
    sme_filter:          "SME filtering",
    checking_delivery:   "Delivery check",
    tracking_order:      "Order tracking",
    calculating_import:  "Import calculator",
    finding_providers:   "Service search",
    google_search_query: "Google Search",
  };
  return badgeMap[stepKey] || null;
}

// Maps tool call names to B2B capsule badge titles
function getToolBadge(toolName: string): string | null {
  const toolMap: Record<string, string> = {
    kapruka_search_products: "Product search",
    kapruka_search_products_sme: "SME filtering",
    kapruka_check_delivery: "Delivery check",
    kapruka_track_order: "Order tracking",
    kapruka_import_estimate: "Import calculator",
    kapruka_service_search: "Service search",
    google_search: "Google Search",
  };
  return toolMap[toolName] || null;
}

// Extracts quote strings or keywords array from content text
function extractQueryFromContent(content: string, fallback: string): string {
  const match = content.match(/"([^"]+)"/);
  if (match && match[1]) {
    return match[1];
  }
  const bracketMatch = content.match(/Keywords:\s*\[([^\]]+)\]/);
  if (bracketMatch && bracketMatch[1]) {
    return bracketMatch[1];
  }
  return fallback;
}

// Helper to extract clean query string or value from tool call arguments
function getToolCallQuery(toolName: string, args: unknown): string | null {
  if (!args || typeof args !== "object") return null;
  const params = (args as Record<string, unknown>).params || args;
  const obj = params as Record<string, unknown>;
  
  if (toolName === "kapruka_search_products" || toolName === "kapruka_search_products_sme") {
    return (obj.query || obj.q || null) as string | null;
  }
  if (toolName === "kapruka_check_delivery" || toolName === "kapruka_list_delivery_cities" || toolName === "kapruka_service_search") {
    return (obj.city || obj.query || null) as string | null;
  }
  if (toolName === "kapruka_track_order") {
    return (obj.order_id || obj.order_number || null) as string | null;
  }
  if (toolName === "kapruka_import_estimate") {
    return (obj.url || null) as string | null;
  }
  return null;
}

export default function ThinkingPanel({
  steps,
  activeToolCall,
  activeToolCalls,
  isGenerating,
  activeQueryText = "",
}: ThinkingPanelProps) {
  const [isCollapsed, setIsCollapsed] = useState(true);

  // Auto-expand when generating
  const showContent = isGenerating || !isCollapsed;

  // Filter out duplicate log items
  const visibleSteps = steps.filter(s => s.content && s.step !== "generating_response");



  return (
    <div className="w-full select-none pb-2 transition-all duration-300">
      {/* ── Header State Toggle ── */}
      {isGenerating ? (
        <div className="w-full">
          {/* Active Header */}
          <div className="flex items-center gap-2 text-black text-[13px] font-medium py-1.5 select-none">
            <Loader2 size={13} className="text-[#402970] animate-spin shrink-0" />
            <span>Working on your task</span>
          </div>
          {/* Linear Progress Bar */}
          <div className="w-full h-[2px] bg-slate-100/80 relative overflow-hidden rounded-full mt-1.5 mb-4">
            <div className="absolute top-0 bottom-0 left-0 bg-[#402970] rounded-full animate-progress-slide" style={{ width: "30%" }} />
          </div>
        </div>
      ) : (
        /* Completed/Interactive Collapsible Header */
        <div
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="flex items-center gap-1.5 cursor-pointer text-black hover:text-black text-xs font-semibold py-1.5 transition-colors duration-200 select-none"
        >
          <span>Show thought process</span>
          <ChevronDown
            size={13}
            className={`text-black transition-transform duration-300 ease-in-out shrink-0 ${
              showContent ? "rotate-180" : "rotate-0"
            }`}
          />
        </div>
      )}

      {/* ── Content Area with CSS Grid Expand/Collapse Animation ── */}
      <div
        className={`grid ${
          showContent
            ? "grid-rows-[1fr] opacity-100 pointer-events-auto mt-2"
            : "grid-rows-[0fr] opacity-0 pointer-events-none mt-0"
        }`}
        style={{
          transitionProperty: "grid-template-rows, opacity, margin-top",
          transitionDuration: "300ms",
          transitionTimingFunction: "ease-in-out",
        }}
      >
        <div className="overflow-hidden space-y-3 pb-1">
          {/* Bullet Checklist Point */}
          <div className="flex items-center gap-2 pt-0.5">
            {isGenerating ? (
              <div className="w-2.5 h-2.5 rounded-full bg-[#402970] shrink-0 mx-1 animate-pulse" />
            ) : (
              <div className="w-4 h-4 rounded-full bg-[#402970] flex items-center justify-center shrink-0">
                <Check size={10} className="text-white stroke-[3.5]" />
              </div>
