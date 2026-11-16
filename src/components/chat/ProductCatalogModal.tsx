"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  X,
  LayoutGrid,
  List,
  ShoppingCart,
  Check,
  ChevronLeft,
  ChevronRight,
  Search,
  Tag,
} from "lucide-react";
import type { InlineProduct } from "@/types/sourcing";
import { cleanProductTitle } from "@/lib/product";

// ── Types ─────────────────────────────────────────────────────────────────────

interface ProductCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: InlineProduct[];
  searchQuery?: string;
  onBuyProduct?: (product: InlineProduct) => void;
  onToggleSelectProduct?: (product: InlineProduct) => void;
  selectedProductIds?: string[];
}

const ITEMS_PER_PAGE = 12;

function formatCurrency(price: number, currencyCode?: string): string {
  const code = currencyCode?.toUpperCase() || "LKR";
  if (code === "USD") {
    return `$${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (code === "EUR") {
    return `€${price.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (code === "GBP") {
    return `£${price.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (code === "AUD") {
    return `A$${price.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (code === "CAD") {
    return `C$${price.toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `Rs. ${price.toLocaleString("en-LK")}`;
}

// ── Modal Product Card — Grid Mode ────────────────────────────────────────────

function ModalGridCard({
  product,
  isSelected,
  onToggle,
  onBuy,
}: {
  product: InlineProduct;
  isSelected: boolean;
  onToggle: () => void;
  onBuy: () => void;
}) {
  const displayName = cleanProductTitle(product.name || product.title);
  const displayPrice = product.price
    ? formatCurrency(product.price, product.currency)
    : product.priceDisplay || "N/A";
  const hasDiscount =
    product.originalPrice != null &&
    product.price != null &&
    product.originalPrice > product.price;
  const originalPriceDisplay = hasDiscount
    ? formatCurrency(product.originalPrice!, product.currency)
    : null;
  const outOfStock = product.inStock === false;

  return (
    <div
      className="group bg-white rounded-2xl overflow-hidden border transition-all duration-200 hover:shadow-xl flex flex-col cursor-pointer border-slate-100 hover:border-[#402970]/20 hover:shadow-[#402970]/5"
    >
      {/* Image */}
      <div className="relative aspect-square bg-gradient-to-br from-slate-50 to-slate-100 overflow-hidden">
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={displayName}
            className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ${
              outOfStock ? "opacity-40 grayscale" : ""
            }`}
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = "none";
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-5xl">
            {product.image || "🛍️"}
          </div>
        )}

        {/* SME badge */}
        {product.isSME && (
          <div className="absolute top-2.5 left-2.5 flex items-center gap-0.5 px-2 py-1 bg-emerald-500 text-white text-[9px] font-bold rounded-full shadow-md">
            🇱🇰 Local
          </div>
        )}

        {/* Discount badge */}
        {hasDiscount && !product.isSME && (
          <div className="absolute top-2.5 left-2.5 px-2 py-1 bg-[#402970] text-white text-[9px] font-bold rounded-full shadow-md">
            SALE
          </div>
        )}

        {/* Out of stock */}
        {outOfStock && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
            <span className="text-[10px] font-bold text-white bg-black/60 px-3 py-1.5 rounded-full">
              Out of Stock
            </span>
          </div>
        )}

        {/* Select overlay */}
        <div
          className={`absolute inset-0 flex items-end justify-center pb-3 transition-opacity duration-200 ${
            isSelected
              ? "opacity-100 bg-[#402970]/12"
              : "opacity-0 group-hover:opacity-100 bg-[#402970]/5"
          }`}
        >
          <button
            onClick={onToggle}
            className={`px-4 py-2 rounded-full text-[11px] font-bold shadow-lg cursor-pointer transition-all flex items-center gap-1.5 ${
              isSelected
                ? "bg-[#402970] text-white"
                : "bg-white text-slate-800 hover:bg-slate-50 border border-slate-200"
            }`}
          >
            <Check size={11} className="stroke-[3.5]" />
            {isSelected ? "Selected" : "Select"}
          </button>
        </div>
      </div>

      {/* Card body */}
      <div className="p-3 flex flex-col flex-1">
        <h5 className="text-[11px] font-bold text-slate-800 leading-snug line-clamp-2 mb-2.5 flex-1">
          {displayName}
        </h5>

        <div className="space-y-2">
          {/* Price */}
          <div className="flex items-baseline gap-1.5">
            <span className="text-sm font-extrabold text-[#402970]">{displayPrice}</span>
            {originalPriceDisplay && (
              <span className="text-[10px] text-slate-400 line-through">
                {originalPriceDisplay}
              </span>
            )}
          </div>

          {/* Stock + buy */}
          <div className="flex items-center justify-between">
            <span
              className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                !outOfStock
                  ? "bg-emerald-50 text-emerald-600 border border-emerald-100"
                  : "bg-red-50 text-red-500 border border-red-100"
              }`}
            >
              {!outOfStock ? "In Stock" : "Out of Stock"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Modal Product Row — List Mode ─────────────────────────────────────────────

function ModalListRow({
  product,
  isSelected,
  onToggle,
  onBuy,
}: {
  product: InlineProduct;
  isSelected: boolean;
  onToggle: () => void;
  onBuy: () => void;
}) {
  const displayName = cleanProductTitle(product.name || product.title);
  const displayPrice = product.price
    ? formatCurrency(product.price, product.currency)
    : product.priceDisplay || "N/A";
  const hasDiscount =
    product.originalPrice != null &&
    product.price != null &&
    product.originalPrice > product.price;
  const originalPriceDisplay = hasDiscount
    ? formatCurrency(product.originalPrice!, product.currency)
    : null;
  const outOfStock = product.inStock === false;

  return (
    <div
      className="group flex gap-4 bg-white rounded-2xl border p-3.5 hover:shadow-lg transition-all duration-200 border-slate-100 hover:border-[#402970]/15"
    >
      {/* Thumbnail */}
      <div className="relative w-24 h-24 shrink-0 rounded-xl overflow-hidden bg-gradient-to-br from-slate-50 to-slate-100">
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={displayName}
            className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 ${
              outOfStock ? "opacity-50 grayscale" : ""
            }`}
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = "none";
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-3xl">
            {product.image || "🛍️"}
          </div>
        )}
        {product.isSME && (
          <div className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 bg-emerald-500 text-white text-[8px] font-bold rounded-sm">
            🇱🇰
          </div>
        )}
        {outOfStock && (
          <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
            <span className="text-[8px] font-bold text-white text-center px-1 leading-tight">
              Out of<br />Stock
            </span>
