"use client";

import React, { useEffect, useRef, useState } from "react";
import { Clock, Check, ThumbsUp, ThumbsDown, Flag, X, Box, ExternalLink, LayoutGrid, List, ChevronDown, Copy, Pencil } from "lucide-react";
import type { Message, InlineProduct } from "@/types/sourcing";
import { cleanProductTitle } from "@/lib/product";

import DeliveryCard from "./cards/DeliveryCard";
import TrackingCard from "./cards/TrackingCard";

import ServiceListingCard from "./cards/ServiceListingCard";
import CheckoutCard from "./cards/CheckoutCard";
import OrderFlowCard from "./cards/OrderFlowCard";
import OrderStepBubble from "./cards/OrderStepBubble";
import ProductGrid from "./ProductGrid";
import ThinkingPanel from "./ThinkingPanel";

interface ProductSectionProps {
  title: string;
  products: InlineProduct[];
  msg: Message;
  selectedProductIds: string[];
  onToggleSelectProduct?: (product: InlineProduct) => void;
  onBuyProduct?: (product: InlineProduct) => void;
  renderClosableToolCard: (
    msgId: string,
    title: string,
    icon: React.ReactNode,
    content: React.ReactNode,
    isClosable?: boolean,
    headerActions?: React.ReactNode,
    badge?: React.ReactNode
  ) => React.ReactNode;
}

function SortDropdown({
  value,
  onChange,
}: {
  value: "default" | "lowToHigh" | "highToLow";
  onChange: (val: "default" | "lowToHigh" | "highToLow") => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const options = [
    { value: "default", label: "Relevance" },
    { value: "lowToHigh", label: "Price: Low to High" },
    { value: "highToLow", label: "Price: High to Low" },
  ] as const;

  const activeLabel = options.find((opt) => opt.value === value)?.label || "Relevance";

  return (
    <div className="relative inline-block text-left" ref={containerRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 text-slate-700 hover:text-slate-900 font-bold text-[11px] outline-none cursor-pointer py-1 transition-colors select-none"
      >
        <span>{activeLabel}</span>
        <ChevronDown
          size={11}
          className={`text-slate-500 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-1.5 w-40 bg-white border border-slate-100 rounded-xl shadow-xl py-1 z-50 animate-fadeIn min-w-[150px]">
          {options.map((opt) => (
            <button
              key={opt.value}
              onClick={() => {
                onChange(opt.value);
                setIsOpen(false);
              }}
              className={`w-full text-left px-3 py-2 text-[11px] font-semibold transition-colors duration-150 cursor-pointer ${
                value === opt.value
                  ? "bg-[#402970]/5 text-[#402970]"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-800"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProductSection({
  title,
  products,
  msg,
  selectedProductIds,
  onToggleSelectProduct,
  onBuyProduct,
  renderClosableToolCard,
}: ProductSectionProps) {
  const [sortOrder, setSortOrder] = useState<"default" | "lowToHigh" | "highToLow">("default");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  const uniqueProducts = React.useMemo(() => {
    if (!products) return [];
    const seen = new Set<string>();
    return products.filter((p) => {
      if (!p.id) return true;
      if (seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
  }, [products]);

  if (uniqueProducts.length === 0) return null;

  const badge = (
    <span className="px-2 py-0.5 bg-[#402970]/8 text-[#402970] text-[10px] font-bold rounded-full border border-[#402970]/15 select-none ml-1">
      {uniqueProducts.length} results
    </span>
  );

  const headerActions = (
    <div className="flex items-center gap-3 select-none">
      {/* Transparent sort select */}
      <SortDropdown value={sortOrder} onChange={setSortOrder} />

      {/* Vertical divider */}
      <div className="h-3 w-[1px] bg-slate-200"></div>

      {/* Grid / List view toggle */}
      <div className="flex items-center gap-0.5 bg-slate-100 rounded-lg p-0.5">
        <button
          onClick={() => setViewMode("grid")}
          title="Grid view"
          className={`p-1.5 rounded-md transition-all cursor-pointer ${
            viewMode === "grid"
              ? "bg-white text-[#402970] shadow-sm"
              : "text-slate-400 hover:text-slate-600"
          }`}
        >
          <LayoutGrid size={14} />
        </button>
        <button
          onClick={() => setViewMode("list")}
          title="List view"
          className={`p-1.5 rounded-md transition-all cursor-pointer ${
            viewMode === "list"
              ? "bg-white text-[#402970] shadow-sm"
              : "text-slate-400 hover:text-slate-600"
          }`}
        >
          <List size={14} />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {renderClosableToolCard(
        msg.id,
        title,
        <Box size={16} className="text-[#402970] shrink-0" />,
        <ProductGrid
          products={uniqueProducts}
          selectedIds={selectedProductIds}
          onToggle={onToggleSelectProduct}
          onBuy={onBuyProduct}
          sortOrder={sortOrder}
          viewMode={viewMode}
        />,
        false, // isClosable = false
        headerActions,
        badge
      )}
    </>
  );
}

interface ChatTimelineProps {
  activeHistoryId?: string;
  messages: Message[];
  isGenerating: boolean;
  activeQueryText?: string;
  onSampleClick?: (sampleText: string) => void;
  onDirectSend?: (text: string) => void;
  onViewMoreProducts?: (products: InlineProduct[], queryHint?: string) => void;
  selectedProductIds?: string[];
  onToggleSelectProduct?: (product: InlineProduct) => void;
  onBuyProduct?: (product: InlineProduct) => void;
  onEditMessage?: (messageId: string, text: string) => void;
}

function formatTime(date: Date) {
  // Ensure we handle date parsing if it's serialized as string
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function renderFormattedText(text: string) {
  if (!text) return null;
  const parts = text.split(/(\*\*.*?\*\*|\*.*?\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**"))
      return <strong key={idx} className="font-extrabold text-slate-800">{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*"))
      return <strong key={idx} className="font-bold text-slate-800">{part.slice(1, -1)}</strong>;
    if (part.startsWith("`") && part.endsWith("`"))
      return (
        <code
          key={idx}
          className="bg-slate-100 text-[#402970] font-mono text-[12px] px-1.5 py-0.5 rounded border border-slate-200/60 font-semibold"
        >
          {part.slice(1, -1)}
        </code>
      );
    if (part.startsWith("[") && part.includes("](")) {
      const match = part.match(/\[([^\]]+)\]\(([^)]+)\)/);
      if (match) {
        return (
          <a
            key={idx}
            href={match[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-600 hover:text-sky-800 underline font-bold transition-colors"
          >
            {match[1]}
          </a>
        );
      }
    }
    return part;
  });
}

interface ParsedSection {
  type: "intro" | "details" | "general";
  groupTitle?: string;
  text: string;
  key: string;
}

function parseMessageText(text: string): ParsedSection[] {
  if (!text) return [];

  const sections: ParsedSection[] = [];
  const tagRegex = /\[(INTRO|DETAILS):\s*([^\]]+)\]/gi;
  
  let lastIndex = 0;
  let currentType: "intro" | "details" | "general" = "general";
  let currentGroupTitle: string | undefined = undefined;
  let generalCount = 0;
  
  let match;
  while ((match = tagRegex.exec(text)) !== null) {
    const matchIndex = match.index;
    const contentText = text.substring(lastIndex, matchIndex);
    
    if (contentText.trim() || currentType !== "general") {
      const key = currentType === "general"
        ? `general_${generalCount++}`
        : `${currentType}_${currentGroupTitle}`;
      sections.push({
        type: currentType,
        groupTitle: currentGroupTitle,
        text: contentText,
        key
      });
    }
    
    currentType = match[1].toLowerCase() as "intro" | "details";
    currentGroupTitle = match[2].trim();
    lastIndex = tagRegex.lastIndex;
  }
  
  const remainingText = text.substring(lastIndex);
  if (remainingText.trim() || currentType !== "general") {
    const key = currentType === "general"
      ? `general_${generalCount++}`
      : `${currentType}_${currentGroupTitle}`;
    sections.push({
      type: currentType,
      groupTitle: currentGroupTitle,
      text: remainingText,
      key
    });
  }
  
  return sections;
}

