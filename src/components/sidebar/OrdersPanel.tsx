"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  X,
  Package,
  RefreshCw,
  MapPin,
  CalendarDays,
  Truck,
  Gift,
  ChevronDown,
  ChevronUp,
  Loader2,
  AlertCircle,
  Clock,
  CheckCircle,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import type { TrackingResult } from "@/types/sourcing";

// ── Types ────────────────────────────────────────────────────────────────────

interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  priceLKR: number;
  imageUrl?: string | null;
}

interface OrderData {
  id: string;
  userId: string;
  status: string;
  totalLKR: number;
  kaprukaRef: string | null;
  deliveryDate: string | null;
  personalMessage: string | null;
  createdAt: string;
  items: OrderItem[];
}

interface OrdersPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

// ── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const cfg: Record<string, { label: string; icon: React.ReactNode; className: string }> = {
    pending: { 
      label: "Pending", 
      icon: <Clock size={11} className="shrink-0" />, 
      className: "bg-amber-50 text-amber-700 border-amber-200/60" 
    },
    processing: { 
      label: "Processing", 
      icon: <Loader2 size={11} className="animate-spin shrink-0" />, 
      className: "bg-blue-50 text-blue-700 border-blue-200/60" 
    },
    completed: { 
      label: "Delivered", 
      icon: <CheckCircle size={11} className="shrink-0" />, 
      className: "bg-emerald-50 text-emerald-700 border-emerald-200/60" 
    },
    cancelled: { 
      label: "Cancelled", 
      icon: <XCircle size={11} className="shrink-0" />, 
      className: "bg-rose-50 text-rose-700 border-rose-200/60" 
    },
  };
  const { label, icon, className } = cfg[status] ?? { 
    label: status, 
    icon: <AlertCircle size={11} className="shrink-0" />, 
    className: "bg-slate-50 text-slate-600 border-slate-200/60" 
  };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-extrabold border ${className}`}>
      {icon}
      {label}
    </span>
  );
}

// ── Skeleton Card ────────────────────────────────────────────────────────────

function SkeletonCard() {
  return (
    <div className="bg-white border border-slate-100 rounded-2xl p-5 animate-pulse space-y-4 shadow-xs">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="h-3 bg-slate-100 rounded w-1/3" />
        <div className="h-4 bg-slate-100 rounded w-16" />
      </div>
      <div className="flex items-center justify-between gap-4 p-2 bg-slate-50/50 rounded-xl border border-slate-100/40">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-slate-100" />
          <div className="space-y-1.5">
            <div className="h-3 bg-slate-100 rounded w-40" />
            <div className="h-2 bg-slate-100 rounded w-20" />
          </div>
        </div>
        <div className="h-3 bg-slate-100 rounded w-16" />
      </div>
      <div className="flex items-center justify-between pt-3 border-t border-slate-100">
        <div className="h-3 bg-slate-100 rounded w-1/4" />
        <div className="h-4 bg-slate-100 rounded w-20" />
      </div>
    </div>
  );
}

// ── Tracking Timeline ────────────────────────────────────────────────────────

function TrackingTimeline({ tracking }: { tracking: TrackingResult }) {
  const steps = tracking.steps || [];

  return (
    <div className="mt-4 p-4.5 bg-slate-50 rounded-2xl border border-slate-100/80 animate-fadeIn">
      <div className="flex items-center gap-3 mb-4.5 pb-3 border-b border-slate-200/50">
        <div className="w-8 h-8 rounded-lg bg-[#402970]/10 flex items-center justify-center text-[#402970] shrink-0">
          <Truck size={14} />
        </div>
        <div>
          <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <span>Status:</span>
            <span className="font-black text-[#402970] uppercase tracking-wider text-[10px] bg-[#402970]/5 px-2 py-0.5 rounded-md">
              {tracking.currentStatus.replace(/_/g, " ")}
            </span>
          </div>
          {tracking.estimatedDelivery && (
            <div className="text-[10px] text-slate-400 font-semibold mt-0.5">Est. Delivery: {tracking.estimatedDelivery}</div>
          )}
        </div>
      </div>

      {steps.length > 0 ? (
        <div className="relative pl-6 border-l-2 border-slate-200/85 space-y-5 ml-2.5">
          {steps.map((step, i) => {
            const isLatest = i === 0;
            return (
              <div key={i} className="relative">
                {/* Stepper Dot Indicator */}
                <span className={`absolute -left-[31px] top-1 w-3.5 h-3.5 rounded-full border-2 bg-white flex items-center justify-center transition-colors ${
                  isLatest ? "border-[#402970] ring-4 ring-[#402970]/10" : "border-slate-300"
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${isLatest ? "bg-[#402970]" : "bg-slate-300"}`} />
                </span>

                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-bold text-slate-400">{step.timestamp}</span>
                  <h6 className={`text-xs font-bold leading-normal ${isLatest ? "text-slate-850 font-extrabold" : "text-slate-600"}`}>
                    {step.description}
                  </h6>
                  {step.location && (
                    <div className="text-[10px] text-slate-400 font-semibold flex items-center gap-1 mt-0.5">
                      <MapPin size={9} className="text-[#402970]" />
                      <span>{step.location}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="text-[11px] text-slate-500 text-center py-2 font-medium">
          No detailed tracking steps available yet.
        </div>
      )}
    </div>
  );
}

// ── Order Card ───────────────────────────────────────────────────────────────

function OrderCard({
  order,
  onTrack,
  trackingState,
}: {
  order: OrderData;
  onTrack: (kaprukaRef: string, orderId: string) => void;
  trackingState?: TrackingResult | "loading" | "error";
}) {
  const [expanded, setExpanded] = useState(false);
  const isDelivered = order.status === "completed";

  const formattedDate = order.deliveryDate
    ? new Date(order.deliveryDate + "T00:00:00").toLocaleDateString("en-GB", {
        weekday: "short", day: "numeric", month: "short",
      })
    : null;

  const formattedCreated = new Date(order.createdAt).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric",
  });

  const handleTrackClick = () => {
    if (order.kaprukaRef) {
      onTrack(order.kaprukaRef, order.id);
      setExpanded(true);
    }
  };

  return (
    <div className="bg-white border border-slate-100/80 rounded-2xl p-5 shadow-xs transition-all duration-200 hover:shadow-md hover:border-[#402970]/30 flex flex-col gap-4">
      {/* Top Header Row */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="text-[10px] sm:text-xs font-mono font-bold text-slate-500 bg-slate-50 border border-slate-200/80 px-2 py-0.5 rounded-md">
            {order.kaprukaRef ? `#${order.kaprukaRef}` : `#${order.id.slice(0, 8).toUpperCase()}`}
          </span>
          <span className="text-[10px] text-slate-300 font-bold">•</span>
          <span className="text-[10px] sm:text-[11px] font-bold text-slate-400">Ordered {formattedCreated}</span>
        </div>
        <StatusBadge status={order.status} />
      </div>

      {/* Products list (one below another) */}
      <div className="flex flex-col gap-2.5">
        {order.items.map((item, index) => (
          <div key={item.id || index} className="flex items-center justify-between gap-4 p-2.5 bg-slate-50/60 rounded-xl border border-slate-100/80 hover:bg-slate-50 transition-colors">
            <div className="flex items-center gap-3 min-w-0">
              {item.imageUrl ? (
                <img
