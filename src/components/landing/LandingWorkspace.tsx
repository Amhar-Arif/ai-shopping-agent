"use client";

import { useSourcing } from "@/context/SourcingContext";
import { useAuth } from "@/context/AuthContext";
import { Menu, Paperclip, Search, Send, ShoppingCart, User, Sparkles, SquarePen, Compass, CreditCard, Package, RefreshCw } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";

interface LandingWorkspaceProps {
  onSend: (text: string) => void;
  onSuggestionClick: (suggestion: string) => void;
}


export default function LandingWorkspace({ onSend, onSuggestionClick }: LandingWorkspaceProps) {
  const { setIsMobileSidebarOpen, setIsViewingCart, handleReset } = useSourcing();
  const { user, openAuthModal } = useAuth();
  const [inputText, setInputText] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);
  const [isMobileDevice, setIsMobileDevice] = useState(false);

  const autocompleteCache = useRef<Record<string, string[]>>({});
  const hasFetchedForCurrentInput = useRef(false);
  const fetchedSuggestionsForInput = useRef<string[]>([]);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobileDevice(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);


  const avatarUrl = user?.user_metadata?.avatar_url as string | undefined;
  const initials = user
    ? (user.user_metadata?.full_name || user.email || "U").substring(0, 2).toUpperCase()
    : null;

  // Auto-resize textarea
  useEffect(() => {
    const tx = textareaRef.current;
    if (tx) {
      tx.style.height = "auto";
      tx.style.height = `${tx.scrollHeight}px`;
    }
  }, [inputText]);

  // Handle mouse wheel horizontal scroll on product carousel
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const handleWheelScroll = (e: WheelEvent) => {
      if (e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };

    el.addEventListener("wheel", handleWheelScroll, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleWheelScroll);
    };
  }, []);

  // Autocomplete fetch logic with debouncing
  useEffect(() => {
    if (isMobileDevice) {
      setSuggestions([]);
      setShowDropdown(false);
      return;
    }

    const words = inputText.trim().split(/\s+/).filter(Boolean);

    if (!inputText || words.length < 4 || words.length > 7) {
      setSuggestions([]);
      setShowDropdown(false);
      setSelectedIndex(-1);
      hasFetchedForCurrentInput.current = false;
      fetchedSuggestionsForInput.current = [];
      return;
    }

    if (hasFetchedForCurrentInput.current) {
      if (fetchedSuggestionsForInput.current.length > 0) {
        setSuggestions(fetchedSuggestionsForInput.current);
        setShowDropdown(true);
      }
      return;
    }

    // Debounce autocompletion request by 250ms
    const timer = setTimeout(() => {
      hasFetchedForCurrentInput.current = true;
      const controller = new AbortController();

      const fetchSuggestions = async () => {
        try {
          const res = await fetch("/api/chat/autocomplete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              inputText,
              chatHistory: [],
            }),
            signal: controller.signal,
          });
          if (res.ok) {
            const data = await res.json();
            const suggestionsList = data.suggestions || [];
            fetchedSuggestionsForInput.current = suggestionsList;

            if (suggestionsList.length > 0) {
              setSuggestions(suggestionsList);
              setShowDropdown(true);
            } else {
              setSuggestions([]);
              setShowDropdown(false);
            }
          }
        } catch (err: any) {
          if (err.name !== "AbortError") {
            console.error("Autocomplete fetch error:", err);
          }
        }
      };

      fetchSuggestions();
    }, 250);

    return () => {
      clearTimeout(timer);
    };
  }, [inputText]);

  const handleSubmit = () => {
    if (inputText.trim()) {
      onSend(inputText);
      setInputText("");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showDropdown && suggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % suggestions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === "Enter" && selectedIndex >= 0 && selectedIndex < suggestions.length) {
        e.preventDefault();
        const selectedText = suggestions[selectedIndex];
        setInputText(selectedText);
        setShowDropdown(false);
        setSelectedIndex(-1);
        onSend(selectedText);
        setInputText("");
        return;
      }
      if (e.key === "Escape" || e.key === "Tab") {
        setShowDropdown(false);
        setSelectedIndex(-1);
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="flex-1 w-full flex flex-col overflow-hidden h-full relative bg-[#fbfbfe]">
      {/* Background World Map Watermark */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none z-0"
        style={{
          backgroundImage: "url('/world.svg')",
          filter: "invert(18%) sepia(26%) saturate(3025%) hue-rotate(241deg) brightness(97%) contrast(92%)",
          opacity: 0.1
        }}
      />
      {/* Ambient background glow blobs */}
      <div className="absolute top-1/4 left-1/4 w-[350px] h-[350px] rounded-full bg-[#402970]/5 blur-[120px] pointer-events-none z-0" />
      <div className="absolute bottom-1/3 right-1/4 w-[300px] h-[300px] rounded-full bg-indigo-500/5 blur-[120px] pointer-events-none z-0" />

      {/* Desktop Floating Logo (Top-Left) */}
      <div className="hidden md:flex absolute top-6 left-6 items-center z-20">
        <div className="border border-slate-200/80 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-xl overflow-hidden flex items-center justify-center transition-all duration-300 hover:shadow-[0_6px_20px_rgba(0,0,0,0.06)] hover:-translate-y-0.5 select-none bg-white">
          <img
