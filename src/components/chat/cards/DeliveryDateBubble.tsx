"use client";

import {
  CalendarDays,
  ChevronRight,
  Gift,
  AlertCircle,
  CheckCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { OrderFlowStepData } from "@/types/sourcing";

interface DeliveryDateBubbleProps {
  step: OrderFlowStepData;
  onAction: (userMessage: string) => void;
  isActive?: boolean;
}

/** Format a Date to "Tue 24 Jun" */
function formatPill(date: Date): string {
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

/** Format YYYY-MM-DD to "Tuesday, 24 June 2026" */
function formatFull(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** Convert a Date to YYYY-MM-DD */
function toYMD(date: Date): string {
  return date.toISOString().split("T")[0];
}

export default function DeliveryDateBubble({ step, onAction, isActive = true }: DeliveryDateBubbleProps) {
  const submittedRef = useRef(false);
  const [submitted, setSubmitted] = useState(false);
  const [confirmedDate, setConfirmedDate] = useState<string>("");
  const [confirmedMsg, setConfirmedMsg] = useState<string>("");

  // Selected pill index (0-3) or "custom"
  const [selectedPill, setSelectedPill] = useState<number | "custom" | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [customDate, setCustomDate] = useState<string>("");
  const [showCustomInput, setShowCustomInput] = useState(false);

  // Personal message
  const [personalMessage, setPersonalMessage] = useState("");
  const MAX_MSG = 140;

  // Generate next 4 upcoming calendar days
  const pillDates: Date[] = [];
  for (let i = 1; i <= 4; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    pillDates.push(d);
  }

  // Min date for custom input (tomorrow)
  const minDate = toYMD(pillDates[0]);

  const hasError = !!step.deliveryCheckResult && !step.deliveryCheckResult.canDeliver;
  const deliveryError = step.errorMessage;

  const handlePillClick = (idx: number) => {
    if (!isActive || submitted) return;
    setSelectedPill(idx);
    setSelectedDate(toYMD(pillDates[idx]));
    setShowCustomInput(false);
    setCustomDate("");
  };

  const handleCustomClick = () => {
    if (!isActive || submitted) return;
    setSelectedPill("custom");
    setShowCustomInput(true);
    setSelectedDate(customDate);
  };

  const handleCustomDateChange = (val: string) => {
    setCustomDate(val);
    setSelectedDate(val);
  };

  const handleConfirm = () => {
    if (!selectedDate || submittedRef.current || !isActive) return;
    submittedRef.current = true;
    setSubmitted(true);
    setConfirmedDate(selectedDate);
    setConfirmedMsg(personalMessage.trim());
    // Structured message parsed by the Order Agent
    onAction(`Delivery date confirmed: ${selectedDate}|Personal message: ${personalMessage.trim()}`);
  };

  // Inactive / submitted summary view
  if (submitted || !isActive) {
    const displayDate = (submitted ? confirmedDate : step.deliveryDate) || "";
    const displayMsg = (submitted ? confirmedMsg : step.personalMessage) || "";
    return (
      <div className="w-full bg-white border border-slate-100 rounded-[20px] shadow-xs p-5 mt-4 animate-fadeInScale select-none">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100/60 mb-3">
          <span className="p-2 bg-[#402970]/10 text-[#402970] rounded-xl shrink-0">
            <CalendarDays size={16} />
          </span>
          <h4 className="text-sm font-bold text-slate-800">Delivery Date Selected</h4>
          <CheckCircle size={14} className="text-green-500 ml-auto" />
        </div>
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-2 text-slate-700">
            <CalendarDays size={13} className="text-[#402970]" />
            <span className="font-semibold">{displayDate ? formatFull(displayDate) : "—"}</span>
          </div>
          {displayMsg && (
            <div className="mt-3 p-3 bg-rose-50/50 border border-rose-100 rounded-xl flex items-start gap-2.5 transition-all hover:bg-rose-50/80">
              <div className="p-1.5 bg-rose-100/50 text-rose-500 rounded-lg shrink-0">
                <Gift size={14} />
