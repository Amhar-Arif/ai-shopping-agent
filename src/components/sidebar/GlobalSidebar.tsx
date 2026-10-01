"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  X,
  SquarePen,
  History,
  Globe,
  Package,
} from "lucide-react";
import SidebarHistoryList from "./SidebarHistoryList";
import LanguagePopover from "../header/LanguagePopover";
import { useSourcing } from "@/context/SourcingContext";
import { useAuth } from "@/context/AuthContext";
import { HistoryItem } from "@/types/sourcing";
import SettingsModal from "../profile/SettingsModal";
import OrdersPanel from "./OrdersPanel";

interface GlobalSidebarProps {
  isCollapsed: boolean;
  setIsCollapsed: (v: boolean) => void;
  isMobileOpen: boolean;
  setIsMobileOpen: (v: boolean) => void;
  onReset: () => void;
  history: HistoryItem[];
  onSelectHistory: (id: string) => void;
  activeHistoryId?: string;
}

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    <path fill="none" d="M1 1h22v22H1z" />
  </svg>
);

const CaretLineLeft = ({ className, size = 20 }: { className?: string; size?: number }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <line x1="6" y1="4" x2="6" y2="20" />
    <polyline points="18 5 11 12 18 19" />
  </svg>
);

const CaretLineRight = ({ className, size = 20 }: { className?: string; size?: number }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <polyline points="6 5 13 12 6 19" />
    <line x1="18" y1="4" x2="18" y2="20" />
  </svg>
);

export default function GlobalSidebar({
  isCollapsed,
  setIsCollapsed,
  isMobileOpen,
  setIsMobileOpen,
  onReset,
  history,
  onSelectHistory,
  activeHistoryId,
}: GlobalSidebarProps) {
  const [showLanguagePopover, setShowLanguagePopover] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isOrdersOpen, setIsOrdersOpen] = useState(false);

  const languageContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (languageContainerRef.current && !languageContainerRef.current.contains(event.target as Node)) {
        setShowLanguagePopover(false);
      }
    }
    if (showLanguagePopover) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showLanguagePopover]);

  const { currency, handleDeleteHistory } = useSourcing();
  const { user, openAuthModal } = useAuth();

  const isEffectiveCollapsed = isCollapsed && !isMobileOpen;

  const avatarUrl = user?.user_metadata?.avatar_url as string | undefined;
  const initials = user
    ? (user.user_metadata?.full_name || user.email || "U").substring(0, 2).toUpperCase()
    : null;

  const handleUserAreaClick = () => {
    if (!user) {
      openAuthModal("login");
    } else {
      if (isCollapsed) setIsCollapsed(false);
      setIsSettingsOpen(true);
    }
  };

  return (
    <>
      <aside
        className={`shrink-0 flex flex-col transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] bg-[#faf9f6] md:bg-slate-50/50
          fixed md:static inset-y-0 left-0 h-full z-40 md:z-20 md:border-r border-slate-100
          ${isMobileOpen ? "translate-x-0 w-64 shadow-2xl" : "-translate-x-full md:translate-x-0"}
          ${isCollapsed ? "md:w-16" : "md:w-64"}
        `}
      >
        {/* Top Section - Brand/Logo & Collapse Toggle */}
        <div className="h-14 flex items-center justify-between px-3.5 relative overflow-hidden shrink-0 group/header">
          {/* Mobile close button */}
          {isMobileOpen && (
            <button
              onClick={() => setIsMobileOpen?.(false)}
              className="md:hidden p-2 hover:bg-slate-100 rounded-lg text-[#402970] hover:text-[#402970] transition-colors cursor-pointer outline-none focus:outline-none"
              title="Close sidebar"
            >
              <X size={20} />
            </button>
          )}

          {/* Logo transition wrapper */}
          <div className={`transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] overflow-hidden shrink-0 select-none flex items-center ${
            isEffectiveCollapsed
              ? "w-9 justify-center opacity-100 group-hover/header:w-0 group-hover/header:opacity-0 group-hover/header:pointer-events-none"
              : "w-32 justify-start pl-1 opacity-100"
          }`}>
            <img
              src="/image.png"
              alt="Kapruka Logo"
              className="h-8 w-auto object-contain rounded-md"
            />
          </div>

          {/* Desktop collapse button */}
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className={`hidden md:flex h-9 hover:bg-slate-100 rounded-lg text-[#402970] hover:text-[#402970] transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] cursor-pointer outline-none items-center justify-center shrink-0 relative ${
              isEffectiveCollapsed
                ? "w-0 opacity-0 pointer-events-none group-hover/header:w-9 group-hover/header:opacity-100 group-hover/header:pointer-events-auto"
                : "w-9 ml-auto"
            }`}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <CaretLineRight className={`absolute transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${
