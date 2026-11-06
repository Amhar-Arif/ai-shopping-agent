"use client";

import { useSourcing } from "@/context/SourcingContext";
import type { InlineProduct } from "@/types/sourcing";
import { cleanProductTitle } from "@/lib/product";
import { ArrowRight, Paperclip, Square, X, Search, Plus, Send } from "lucide-react";
import React, { useRef, useState, useEffect } from "react";

interface ChatInputAreaProps {
  inputText: string;
  setInputText: (text: string) => void;
  onSubmit: (overrideText?: string) => void;
  isGenerating: boolean;
  onStopGeneration?: () => void;
  selectedProducts: InlineProduct[];
  onToggleSelectProduct: (product: InlineProduct) => void;
  chatHistory?: { role: "user" | "assistant"; content: string }[];
  isCheckoutActive?: boolean;
  hasActiveCheckout?: boolean;
}

export default function ChatInputArea({
  inputText,
  setInputText,
  onSubmit,
  isGenerating,
  onStopGeneration,
  selectedProducts,
  onToggleSelectProduct,
  chatHistory = [],
  isCheckoutActive = false,
  hasActiveCheckout = false,
}: ChatInputAreaProps) {
  const [isFocused, setIsFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { handleAddToCart, handleBuyProduct, handleOrderCart, isSharedReadOnly, setSelectedProducts, cartItems } = useSourcing();

  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);

  const autocompleteCache = useRef<Record<string, string[]>>({});
  const hasFetchedForCurrentInput = useRef(false);
  const fetchedSuggestionsForInput = useRef<string[]>([]);

  useEffect(() => {
    const tx = textareaRef.current;
    if (tx) {
      tx.style.height = "auto";
      tx.style.height = `${tx.scrollHeight}px`;
    }
  }, [inputText]);

  useEffect(() => {
    const hasUserHistory = chatHistory.some((h) => h.role === "user");
    const words = inputText.trim().split(/\s+/).filter(Boolean);

    if (!inputText || words.length < 4 || words.length > 7 || isGenerating || hasUserHistory) {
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

    hasFetchedForCurrentInput.current = true;

    const controller = new AbortController();
    const fetchSuggestions = async () => {
      try {
        const res = await fetch("/api/chat/autocomplete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            inputText,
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

    return () => {
      controller.abort();
    };
  }, [inputText, chatHistory, isGenerating]);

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
        setInputText(suggestions[selectedIndex]);
        setShowDropdown(false);
        setSelectedIndex(-1);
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
      onSubmit();
    }
  };



  const handleCompareClick = () => {
    if (selectedProducts.length === 0) return;
    
    onSubmit(inputText.trim() ? inputText : "Compare these products");
  };

  return (
    <div className="absolute bottom-0 left-0 right-0 px-4 pb-4 select-none z-20">
      <div className="max-w-3xl mx-auto w-full relative group">
        {/* Autocomplete Dropdown floating below the input card */}
        {showDropdown && suggestions.length > 0 && (
          <div 
            className="absolute top-full left-0 right-0 mt-3 bg-white/95 backdrop-blur-md rounded-xl border border-slate-100 shadow-[0_12px_30px_rgba(0,0,0,0.06),0_8px_30px_rgba(0,0,0,0.04)] overflow-hidden flex flex-col p-1.5 z-30 animate-fadeInScale"
          >
            {suggestions.map((suggestion, index) => {
              const queryTrim = inputText.trim();
              const queryLower = queryTrim.toLowerCase();
              const suggLower = suggestion.toLowerCase();
              const hasPrefix = suggLower.startsWith(queryLower);
              const prefix = hasPrefix ? suggestion.substring(0, queryTrim.length) : "";
              const suffix = hasPrefix ? suggestion.substring(queryTrim.length) : suggestion;

              return (
                <button
                  key={index}
                  onMouseDown={(e) => e.preventDefault()} // Prevents textarea blur
                  onClick={() => {
                    setInputText(suggestion);
                    setShowDropdown(false);
                    setSelectedIndex(-1);
                  }}
                  onMouseEnter={() => setSelectedIndex(index)}
