"use client";

import type { OrderFlowStepData } from "@/types/sourcing";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Gift,
  Loader2,
  MapPin,
  Minus,
  Navigation,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Truck,
  User,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState, useCallback } from "react";
import { useSourcing } from "@/context/SourcingContext";
import { cleanProductTitle } from "@/lib/product";
import { KAPRUKA_CITIES, KAPRUKA_CITIES_SET } from "@/constants/cities";
import DeliveryDateBubble from "./DeliveryDateBubble";
import { GoogleMap, LoadScript, Marker } from "@react-google-maps/api";

interface OrderStepBubbleProps {
  step: OrderFlowStepData;
  onAction: (userMessage: string) => void;
  isActive?: boolean;
}

// ── Quantity Ask Variant ───────────────────────────────────────────────────
function QtyAskBubble({ step, onAction, isActive = true }: OrderStepBubbleProps) {
  const { handleUpdateCart } = useSourcing();
  const [qty, setQty] = useState(1);
  const submittedRef = useRef(false);
  const [submitted, setSubmitted] = useState(false);
  const maxQty = step.stockQty;
  const hasError = !!step.errorMessage;

  const handleConfirm = () => {
    if (submittedRef.current || !isActive) return;
    submittedRef.current = true;
    setSubmitted(true);
    if (isCart) {
      onAction("Confirm quantities");
    } else {
      onAction(`I'd like to order ${qty} unit${qty > 1 ? "s" : ""}`);
    }
  };

  const isCart = step.cartItems && step.cartItems.length > 0;

  const handleQtyChange = (itemId: string, currentQty: number, delta: number) => {
    if (!isActive) return;
    const updated = (step.cartItems || []).map((item) => {
      const matchId = item.id || item.name;
      if (matchId === itemId) {
        const nextQty = currentQty + delta;
        const maxLimit = item.stockQty !== undefined ? item.stockQty : Infinity;
        return { ...item, quantity: Math.max(1, Math.min(maxLimit, nextQty)) };
      }
      return item;
    });
    handleUpdateCart(updated);
  };

  const handleRemove = (itemId: string) => {
    if (!isActive) return;
    const updated = (step.cartItems || []).filter((item) => (item.id || item.name) !== itemId);
    handleUpdateCart(updated);
  };

  if (isCart) {
    const totalItems = step.cartItems!.reduce((sum, item) => sum + item.quantity, 0);
    const totalPrice = step.cartItems!.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    return (
      <div className="w-full bg-white border border-slate-100 rounded-[20px] shadow-xs p-5 sm:p-6 animate-fadeInScale select-none mt-4">
        {/* Header */}
        <div className="flex items-center gap-2 pb-4 border-b border-slate-100/60 mb-5">
          <span className="p-2 bg-[#402970]/10 text-[#402970] rounded-xl shrink-0">
            <Package size={16} />
          </span>
          <h4 className="text-sm font-bold text-slate-800">Confirm Quantities</h4>
        </div>

        {/* Cart items list */}
        <div className="space-y-3.5 mb-5 pr-1">
          {step.cartItems!.map((item, idx) => (
            <div
              key={item.id || item.name || idx}
              className="flex items-center justify-between gap-4 p-3 border border-slate-100 rounded-xl bg-slate-50/50 hover:bg-slate-50/80 transition-colors animate-fadeIn"
            >
              <div className="flex items-center gap-3 min-w-0">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                    <Package size={20} className="text-slate-400" />
                  </div>
                )}
                <div className="min-w-0">
                  <h5 className="text-xs font-bold text-slate-800 truncate max-w-[180px] sm:max-w-[280px]">
                    {cleanProductTitle(item.name)}
                  </h5>
                  <p className="text-sm font-extrabold text-[#402970] mt-1">
                    Rs. {item.price.toLocaleString()} each
                  </p>
                </div>
              </div>

              {/* Controls */}
              <div className="flex items-center gap-4 shrink-0">
                {isActive ? (
                  <div className="flex items-center gap-1.5 border border-slate-200 bg-white rounded-lg p-0.5 shadow-xs">
                    <button
                      onClick={() => handleQtyChange(item.id || item.name, item.quantity, -1)}
                      disabled={item.quantity <= 1 || submitted}
                      className="p-1 hover:bg-slate-50 rounded text-slate-500 disabled:opacity-30 cursor-pointer"
                    >
                      <Minus size={10} />
                    </button>
                    <span className="text-xs font-extrabold text-slate-800 w-5 text-center">{item.quantity}</span>
                    <button
                      onClick={() => handleQtyChange(item.id || item.name, item.quantity, 1)}
                      disabled={submitted || (item.stockQty !== undefined && item.quantity >= item.stockQty)}
                      className="p-1 hover:bg-slate-50 rounded text-slate-500 disabled:opacity-30 cursor-pointer"
                    >
                      <Plus size={10} />
                    </button>
                  </div>
                ) : (
                  <span className="text-xs font-extrabold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                    Qty: {item.quantity}
                  </span>
                )}

                {isActive && (
                  <button
                    onClick={() => handleRemove(item.id || item.name)}
                    disabled={submitted}
                    className="p-1 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded transition-colors cursor-pointer border-none bg-transparent"
                    title="Remove item"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Grand Subtotal */}
        <div className="flex items-center justify-between border-t border-slate-100 pt-4 mb-5">
          <span className="text-xs font-bold text-slate-600">Total subtotal ({totalItems} items)</span>
          <span className="text-base font-black text-[#402970]">
            Rs. {totalPrice.toLocaleString()}
          </span>
        </div>

        {/* Action Button */}
        {submitted || !isActive ? (
          <div className="w-full py-3 bg-[#402970]/10 text-[#402970] border border-[#402970]/15 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs select-none">
            <CheckCircle size={13} className="text-[#402970]" /> {submitted ? "Confirming quantities..." : "Quantities Confirmed"}
          </div>
        ) : (
          <button
            onClick={handleConfirm}
            disabled={step.cartItems!.length === 0}
            className="w-full py-3 bg-[#402970] hover:bg-[#301e54] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98] transition-all duration-150 cursor-pointer outline-none"
          >
            Confirm Quantities <ChevronRight size={13} />
          </button>
        )}
      </div>
    );
  }

  const unitPrice = step.product?.price || 0;
  const totalPrice = unitPrice * qty;

  return (
    <div className="w-full bg-white border border-slate-100 rounded-[20px] shadow-xs p-5 sm:p-6 animate-fadeInScale select-none mt-4">
      {/* Header */}
      <div className="flex items-center gap-2 pb-4 border-b border-slate-100/60 mb-5">
        <span className="p-2 bg-[#402970]/10 text-[#402970] rounded-xl shrink-0">
          <Package size={16} />
        </span>
        <h4 className="text-sm font-bold text-slate-800">Confirm Quantity</h4>
      </div>

      {/* Product Summary Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-slate-50/60 border border-slate-100/80 rounded-2xl mb-5">
        <div className="flex items-center gap-3 min-w-0">
          {step.product?.imageUrl ? (
            <img
              src={step.product.imageUrl}
              alt={step.product.name || ""}
              className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
            />
          ) : (
            <div className="w-14 h-14 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
              <Package size={22} className="text-slate-400" />
            </div>
          )}
          <div className="min-w-0">
            <h5 className="text-xs font-bold text-slate-800 truncate max-w-[180px] sm:max-w-[280px]">
              {cleanProductTitle(step.product?.name || step.product?.title)}
            </h5>
            {unitPrice > 0 && (
              <p className="text-sm font-extrabold text-[#402970] mt-1">
                Rs. {unitPrice.toLocaleString()} / unit
              </p>
            )}
          </div>
        </div>

        {/* Stock Badge */}
        <div
          className={`self-start sm:self-center flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-bold border ${
            hasError
              ? "bg-amber-50 border-amber-100 text-amber-600"
              : "bg-emerald-50 border-emerald-100 text-emerald-600"
          }`}
        >
          {hasError ? <AlertCircle size={12} className="shrink-0" /> : <CheckCircle size={12} className="shrink-0" />}
          {hasError 
            ? `Only ${maxQty} left` 
            : maxQty !== undefined 
              ? `In Stock (Up to ${maxQty} units)` 
              : "In Stock"}
        </div>
      </div>

      {/* Selector and Subtotal Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 mb-5">
        {/* Quantity buttons */}
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-slate-600">Quantity</span>
          <div className="flex items-center gap-2 border border-slate-200 bg-slate-50/50 rounded-xl p-1 shrink-0">
            <button
              onClick={() => setQty(Math.max(1, qty - 1))}
              disabled={qty <= 1 || submitted || !isActive}
              className="p-2 hover:bg-white rounded-lg text-slate-500 disabled:opacity-30 transition-all cursor-pointer hover:shadow-xs active:scale-95"
            >
              <Minus size={12} />
            </button>
            <span className="text-xs font-extrabold text-slate-800 w-8 text-center">{qty}</span>
            <button
              onClick={() => setQty(Math.min(maxQty ?? Infinity, qty + 1))}
              disabled={(maxQty !== undefined && qty >= maxQty) || submitted || !isActive}
              className="p-2 hover:bg-white rounded-lg text-slate-500 disabled:opacity-30 transition-all cursor-pointer hover:shadow-xs active:scale-95"
            >
              <Plus size={12} />
            </button>
          </div>
        </div>

        {/* Total Cost */}
        {unitPrice > 0 && (
          <div className="text-right flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0.5 border-t sm:border-0 border-slate-100 pt-3 sm:pt-0">
            <span className="text-xs font-bold text-slate-600">Subtotal (LKR)</span>
            <span className="text-base font-black text-[#402970]">
              Rs. {totalPrice.toLocaleString()}
            </span>
          </div>
        )}
      </div>

      {/* Action CTA */}
      {submitted || !isActive ? (
        <div className="w-full py-3 bg-[#402970]/10 text-[#402970] border border-[#402970]/15 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs select-none">
          <CheckCircle size={13} className="text-[#402970]" /> {submitted ? "Confirming quantity..." : "Quantity Confirmed"}
        </div>
      ) : (
        <button
          onClick={handleConfirm}
          className="w-full py-3 bg-[#402970] hover:bg-[#301e54] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98] transition-all duration-150 cursor-pointer"
        >
          Confirm {qty} Unit{qty > 1 ? "s" : ""} <ChevronRight size={13} />
        </button>
      )}
    </div>
  );
}

// ── Delivery Ask Variant ───────────────────────────────────────────────────
function DeliveryAskBubble({ step, onAction, isActive = true }: OrderStepBubbleProps) {
  const submittedRef = useRef(false);
  const [submitted, setSubmitted] = useState(false);
  const addrs = step.savedAddresses || [];
  const hasAddrs = addrs.length > 0;

  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(() => {
    if (!isActive && step.confirmedAddress) {
      const match = addrs.find(a => 
        (a.addressLine || (a as any).address) === step.confirmedAddress?.address && 
        a.city === step.confirmedAddress?.city
      );
      if (match) return match.id;
      return "new";
    }
    return null;
  });

  const handleSaved = (id: string) => {
    if (submittedRef.current || !isActive) return;
    submittedRef.current = true;
    setSelectedAddressId(id);
    setSubmitted(true);
    
    const addr = addrs.find(a => a.id === id);
    const label = addr?.label || (addr as any)?.type || addr?.recipientName || (addr as any)?.name || "Saved";
    onAction(`${label} address selected`);
  };

  const handleNew = () => {
    if (submittedRef.current || !isActive) return;
    submittedRef.current = true;
    setSelectedAddressId('new');
    setSubmitted(true);
    onAction("I want to use a new delivery address");
  };

  return (
    <div className="w-full bg-white border border-slate-100 rounded-[20px] shadow-xs p-3 sm:p-4 animate-fadeInScale select-none mt-4">
      {/* Header */}
      <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100/60 mb-3">
        <span className="p-1.5 bg-[#402970]/10 text-[#402970] rounded-xl shrink-0">
          <MapPin size={16} />
        </span>
        <h4 className="text-sm font-bold text-slate-800">Delivery Details</h4>
      </div>

      {/* Address Details Container */}
      <div className="mb-3 flex flex-col gap-2">
        {hasAddrs ? (
          addrs.map((addr) => {
            const isSelected = selectedAddressId === addr.id;
