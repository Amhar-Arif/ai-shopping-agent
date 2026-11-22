"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  X,
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  ArrowRight,
  Package,
  MessageSquare,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { useSourcing } from "@/context/SourcingContext";
import { cleanProductTitle } from "@/lib/product";
import type { CartItem, InlineProduct } from "@/types/sourcing";

interface GroupedCartItem {
  sessionId: string;
  sessionTitle: string;
  items: CartItem[];
}

interface CartModalProps {
  isOpen: boolean;
  onClose: () => void;
  isGlobal: boolean;
}

export default function CartModal({ isOpen, onClose, isGlobal }: CartModalProps) {
  const {
    cartItems,
    handleUpdateCart,
    handleDirectSend,
    activeUserId,
    activeHistoryId,
    handleSelectHistory,
    setCartItems,
    setSelectedProducts,
  } = useSourcing();

  const [globalGroups, setGlobalGroups] = useState<GroupedCartItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Fetch all sessions' carts when in Global mode
  const fetchGlobalCart = useCallback(async () => {
    if (!activeUserId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/session?cartOnly=true&global=true&userId=${activeUserId}&_t=${Date.now()}`
      );
      if (res.ok) {
        const data = await res.json();
        setGlobalGroups(data || []);
      }
    } catch (err) {
      console.error("Failed to fetch global cart:", err);
    } finally {
      setLoading(false);
    }
  }, [activeUserId]);

  useEffect(() => {
    if (isOpen && isGlobal) {
      fetchGlobalCart();
    }
  }, [isOpen, isGlobal, fetchGlobalCart]);

  // Lock body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  // Escape key to close
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    },
    [onClose]
  );

  useEffect(() => {
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, handleKeyDown]);

  // --- Active Session Cart Helpers ---
  const handleQtyChangeLocal = (itemId: string, currentQty: number, delta: number) => {
    const updated = cartItems.map((item) => {
      if (item.id === itemId) {
        const nextQty = currentQty + delta;
        const maxLimit = item.stockQty !== undefined ? item.stockQty : Infinity;
        return { ...item, quantity: Math.max(1, Math.min(maxLimit, nextQty)) };
      }
      return item;
    });
    handleUpdateCart(updated);
  };

  const handleRemoveLocal = (itemId: string) => {
    const updated = cartItems.filter((item) => item.id !== itemId);
    handleUpdateCart(updated);
  };

  const calculateSubtotalLocal = () => {
    return cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  };

  const handleCheckoutLocal = () => {
    onClose();
    const productsToCheckout: InlineProduct[] = cartItems.map(item => ({
      id: item.id,
      name: item.name,
      price: item.price,
      imageUrl: item.imageUrl,
      inStock: item.inStock
    }));
    setSelectedProducts(productsToCheckout);
    setTimeout(() => {
      handleDirectSend("checkout cart");
    }, 50);
  };

  // --- Global Cart Helpers ---
  const handleQtyChangeGlobal = async (
    sid: string,
    itemId: string,
    currentQty: number,
    delta: number
  ) => {
    let targetGroupItems: CartItem[] = [];

    const updatedGroups = globalGroups.map((group) => {
      if (group.sessionId === sid) {
        const newItems = group.items.map((item) => {
          if (item.id === itemId) {
            const nextQty = currentQty + delta;
            const maxLimit = item.stockQty !== undefined ? item.stockQty : Infinity;
            return { ...item, quantity: Math.max(1, Math.min(maxLimit, nextQty)) };
          }
          return item;
        });
        targetGroupItems = newItems;
        return { ...group, items: newItems };
      }
      return group;
    });

    setGlobalGroups(updatedGroups);

    // Persist to DB for that specific session
    try {
      await fetch("/api/session", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: activeUserId, sessionId: sid, cart: targetGroupItems }),
      });
      // Synchronize in-memory active cart if it matches the edited session
      if (sid === activeHistoryId) {
        setCartItems(targetGroupItems);
      }
    } catch (err) {
      console.error("Failed to update global cart qty in DB:", err);
    }
  };

  const handleRemoveGlobal = async (sid: string, itemId: string) => {
    let targetGroupItems: CartItem[] = [];

    const updatedGroups = globalGroups
      .map((group) => {
        if (group.sessionId === sid) {
          const newItems = group.items.filter((item) => item.id !== itemId);
          targetGroupItems = newItems;
          return { ...group, items: newItems };
        }
        return group;
      })
      .filter((group) => group.items.length > 0);

    setGlobalGroups(updatedGroups);

    // Persist to DB for that specific session
    try {
      await fetch("/api/session", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: activeUserId, sessionId: sid, cart: targetGroupItems }),
      });
      // Synchronize in-memory active cart if it matches the edited session
      if (sid === activeHistoryId) {
        setCartItems(targetGroupItems);
      }
    } catch (err) {
      console.error("Failed to delete global cart item in DB:", err);
    }
  };

  const calculateSubtotalGlobal = () => {
    return globalGroups.reduce((total, group) => {
      return total + group.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    }, 0);
  };

  const handleCheckoutGlobal = () => {
    onClose();
    const allItems = globalGroups.flatMap((group) => group.items);
    const productsToCheckout: InlineProduct[] = allItems.map(item => ({
      id: item.id,
      name: item.name,
      price: item.price,
      imageUrl: item.imageUrl,
      inStock: item.inStock
    }));
    setSelectedProducts(productsToCheckout);
    setTimeout(() => {
      handleDirectSend("checkout cart");
    }, 50);
  };

  const handleRedirectToSession = (sid: string) => {
    onClose();
    handleSelectHistory(sid);
  };

  if (!isOpen) return null;

