"use client";

import { useState } from "react";
import { Globe, Menu, ShoppingCart, User, LogOut, Share2, Link as LinkIcon, CheckCircle2 } from "lucide-react";
import LocationPopover from "./LocationPopover";
import LanguagePopover from "./LanguagePopover";
import { useSourcing } from "@/context/SourcingContext";
import { useAuth } from "@/context/AuthContext";

interface GlobalHeaderProps {
  onNewSourcing: () => void;
  isCompact?: boolean;
  onMenuToggle?: () => void;
}

export default function GlobalHeader({ onNewSourcing, isCompact = false, onMenuToggle }: GlobalHeaderProps) {
  const [showLocationPopover, setShowLocationPopover] = useState(false);
  const [showLanguagePopover, setShowLanguagePopover] = useState(false);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [copied, setCopied] = useState(false);
  const { country, currency, isChatting, isSharedReadOnly } = useSourcing();
  const { user, signInWithGoogle, signOut } = useAuth();

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="sticky top-0 z-10">
      {isSharedReadOnly && (
        <div className="w-full bg-[#f8f9ff] border-b border-[#402970]/10 py-2 px-4 flex items-center justify-center gap-2 text-xs font-semibold text-[#402970]">
          <span className="w-2 h-2 rounded-full bg-[#402970] animate-pulse"></span>
          You are viewing a shared chat.
          <button onClick={onNewSourcing} className="underline decoration-[#402970]/30 hover:decoration-[#402970] underline-offset-2 ml-1 cursor-pointer">
            Start a new chat
          </button>
          to ask your own questions.
        </div>
      )}
      <header className="w-full bg-white/70 backdrop-blur-md border-b border-slate-100">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-4">

        {/* Left Section: Brand & AI Mode */}
        <div className="flex items-center gap-2 sm:gap-6">
          {onMenuToggle && (
            <button
              onClick={onMenuToggle}
              className="md:hidden p-2 -ml-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100/50 rounded-xl transition-all duration-200 cursor-pointer active:scale-95"
              aria-label="Toggle menu"
              title="Open menu"
            >
              <Menu size={20} />
            </button>
          )}

          <div
            onClick={onNewSourcing}
            className="flex items-center gap-1.5 sm:gap-2 cursor-pointer group"
          >
            {/* Styled Logo matching the style of Kapruka */}
            <div className="flex items-center">
              <img
                src="/kapruka-logo.jpg"
                alt="Kapruka.com Logo"
                className="h-8 sm:h-10 w-auto object-contain rounded-md"
              />
            </div>

            <div className="h-5 sm:h-6 w-[1px] bg-slate-200 mx-0.5 sm:mx-1"></div>
          </div>

          {!isCompact && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <a href="#" className="hover:text-[#402970] transition-colors">Products</a>
              <a href="#" className="hover:text-[#402970] transition-colors">Manufacturers</a>
              <a href="#" className="hover:text-[#402970] transition-colors">Worldwide</a>
            </nav>
          )}
        </div>

        {/* Right Section: Actions */}
        <div className="flex items-center gap-4 sm:gap-6 text-sm font-medium text-slate-600">

          {/* Deliver To with Popover */}
          <div
            className="relative hidden lg:block"
            onMouseEnter={() => setShowLocationPopover(true)}
            onMouseLeave={() => setShowLocationPopover(false)}
          >
            <div className="flex items-center gap-1.5 cursor-pointer hover:text-slate-900 transition-colors py-2">
              <span className="text-xs">Deliver to:</span>
              <div className="flex items-center gap-1">
                <span className="text-[11px] font-bold px-1 py-0.2 bg-slate-100 rounded text-slate-700 border border-slate-200 uppercase">
                  {country}
                </span>
              </div>
            </div>

            {/* Popover Card matching Screenshot 1 */}
            {showLocationPopover && (
              <LocationPopover onClose={() => setShowLocationPopover(false)} />
            )}
          </div>
