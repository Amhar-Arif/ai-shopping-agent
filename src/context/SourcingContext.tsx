"use client";

import React, { createContext, useContext, useState, useRef, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import Cookies from "js-cookie";
import { useAuth } from "./AuthContext";
import type { InlineProduct, Message, HistoryItem, DeliveryResult, TrackingResult, ServiceListing, CheckoutLink, OrderFlowStepData, CartItem, ProductGroup, UserAddress } from "@/types/sourcing";


interface SourcingContextType {
  isSidebarCollapsed: boolean;
  setIsSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  isMobileSidebarOpen: boolean;
  setIsMobileSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isChatting: boolean;
  setIsChatting: React.Dispatch<React.SetStateAction<boolean>>;
  activeHistoryId: string | undefined;
  setActiveHistoryId: React.Dispatch<React.SetStateAction<string | undefined>>;
  activeQueryText: string;
  setActiveQueryText: React.Dispatch<React.SetStateAction<string>>;
  isGenerating: boolean;
  setIsGenerating: React.Dispatch<React.SetStateAction<boolean>>;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  history: HistoryItem[];
  setHistory: React.Dispatch<React.SetStateAction<HistoryItem[]>>;
  activeUserId: string;
  isSharedReadOnly: boolean;
  fetchHistory: () => Promise<void>;
  fetchSessionAndHydrate: (id: string) => Promise<void>;
  handleDeleteHistory: (id: string) => Promise<void>;
  handleResetLocal: () => void;
  handleReset: () => void;
  handleSelectHistory: (id: string) => void;
  handleStopGeneration: () => void;
  handleSendMessage: (text: string, editMessageId?: string) => Promise<void>;
  handleBuyProduct: (product: InlineProduct) => void;
  handleOrderCart: (products: InlineProduct[]) => void;
  handleSuggestionClick: (suggestion?: string) => void;
  handleDirectSend: (text: string) => void;
  country: string;
  setCountry: (country: string) => void;
  currency: string;
  setCurrency: (currency: string) => void;
  selectedProducts: InlineProduct[];
  setSelectedProducts: React.Dispatch<React.SetStateAction<InlineProduct[]>>;
  cartItems: CartItem[];
  setCartItems: React.Dispatch<React.SetStateAction<CartItem[]>>;
  isViewingCart: boolean;
  setIsViewingCart: React.Dispatch<React.SetStateAction<boolean>>;
  handleUpdateCart: (newCart: CartItem[]) => Promise<void>;
  handleAddToCart: (products: InlineProduct[]) => Promise<void>;
  /** Transient toast shown after a silent Add-to-Cart action. Null when no toast is active. */
  cartToast: string | null;
  clearCartToast: () => void;
  /** Saved delivery addresses for the logged-in user */
  userAddresses: UserAddress[];
  setUserAddresses: React.Dispatch<React.SetStateAction<UserAddress[]>>;
  isAgeVerificationRequired: boolean;
  setIsAgeVerificationRequired: React.Dispatch<React.SetStateAction<boolean>>;
}

const SourcingContext = createContext<SourcingContextType | undefined>(undefined);

export function SourcingProvider({ children }: { children: React.ReactNode }) {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isChatting, setIsChatting] = useState(false);
  const [activeSessionOwnerId, setActiveSessionOwnerId] = useState<string | null>(null);
  const [activeHistoryId, setActiveHistoryId] = useState<string | undefined>(undefined);
  const [activeQueryText, setActiveQueryText] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  
  const { user, openAuthModal, isSyncing } = useAuth();
  const [guestId, setGuestId] = useState<string>("");

  useEffect(() => {
    if (!user) {
      let id = localStorage.getItem("kapruka_guest_uuid");
      if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem("kapruka_guest_uuid", id);
      }
      setGuestId(id);
    }
  }, [user]);

  const activeUserId = user?.id || guestId || "guest-pending";
  const isSharedReadOnly = activeSessionOwnerId !== null && activeSessionOwnerId !== activeUserId && activeUserId !== "guest-pending";

  const [country, setCountryState] = useState(() =>
    (typeof window !== "undefined" && Cookies.get("kapruka_country")) || "LK"
  );
  const [currency, setCurrencyState] = useState(() =>
    (typeof window !== "undefined" && Cookies.get("kapruka_currency")) || "LKR"
  );
  const setCountry = useCallback((c: string) => {
    setCountryState(c);
    if (typeof window !== "undefined") Cookies.set("kapruka_country", c, { expires: 365 });
  }, []);
  const setCurrency = useCallback((c: string) => {
    setCurrencyState(c);
    if (typeof window !== "undefined") Cookies.set("kapruka_currency", c, { expires: 365 });
  }, []);
  const [selectedProducts, setSelectedProducts] = useState<InlineProduct[]>([]);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [isViewingCart, setIsViewingCart] = useState<boolean>(false);
  const [cartToast, setCartToast] = useState<string | null>(null);
  const cartToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [userAddresses, setUserAddresses] = useState<UserAddress[]>([]);
  const [isAgeVerificationRequired, setIsAgeVerificationRequired] = useState<boolean>(false);

  const showCartToast = useCallback((msg: string) => {
    setCartToast(msg);
    if (cartToastTimerRef.current) clearTimeout(cartToastTimerRef.current);
    cartToastTimerRef.current = setTimeout(() => setCartToast(null), 3000);
  }, []);

  const clearCartToast = useCallback(() => {
    setCartToast(null);
    if (cartToastTimerRef.current) clearTimeout(cartToastTimerRef.current);
  }, []);

  // Load user's saved addresses when they log in
  useEffect(() => {
    if (!user?.id) {
      setUserAddresses([]);
      return;
    }
    fetch(`/api/user/profile?userId=${user.id}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data?.addresses && Array.isArray(data.addresses)) {
          setUserAddresses(data.addresses as UserAddress[]);
        }
      })
      .catch(err => console.warn("Failed to load user addresses:", err));
  }, [user?.id]);

  // Currency and country are now persisted to cookies via the wrapped setters above.
  useEffect(() => {
    if (typeof window !== "undefined") {
      const persistedCountry = Cookies.get("kapruka_country");
      const persistedCurrency = Cookies.get("kapruka_currency");

      if (!persistedCountry && !persistedCurrency) {
        const detectLocation = async () => {
          let countryCode: string | null = null;

          try {
            const res = await fetch("https://ipapi.co/json/");
            if (res.ok) {
              const data = await res.json();
              if (data.country_code) {
                countryCode = data.country_code.toUpperCase();
              }
            }
          } catch (err) {
            console.warn("Location detection failed.", err);
          }

          // Set location and currency based on detected country code
          if (countryCode) {
            setCountry(countryCode);
            if (countryCode === "LK") {
              setCurrency("LKR");
            } else {
              setCurrency("USD");
            }
          } else {
            // Default baseline if failed
            setCountry("LK");
            setCurrency("LKR");
          }
        };
        detectLocation();
      }
    }
  }, [setCountry, setCurrency]);

  // Hydrate user cart when user switches or session changes
  useEffect(() => {
    if (isSyncing) return;
    const loadCart = async () => {
      if (!activeUserId) return;
      // If there is no active session yet, the cart starts empty for this new chat.
      if (!activeHistoryId) {
        setCartItems([]);
        return;
      }
      try {
        const res = await fetch(`/api/session?cartOnly=true&userId=${activeUserId}&sessionId=${activeHistoryId}&_t=${Date.now()}`);
        if (res.ok) {
          const data = await res.json();
          setCartItems(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error("Failed to load user session cart:", err);
      }
    };
    loadCart();
  }, [activeUserId, activeHistoryId, isSyncing]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const router = useRouter();

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch(`/api/session?userId=${activeUserId}&_t=${Date.now()}`);
      if (res.ok) {
        const data = await res.json();
        const items = data.map((session: { id: string; title: string; createdAt: string }) => ({
          id: session.id,
          query: session.title,
          date: new Date(session.createdAt).toLocaleDateString([], { month: "short", day: "2-digit", year: "numeric" }),
          queryType: "product",
          messages: []
        }));
        setHistory(items);
      }
    } catch (err) {
      console.error("Failed to load history sessions:", err);
    }
  }, [activeUserId]);

  const fetchSessionAndHydrate = useCallback(async (id: string) => {
    try {
      setMessages([]);
      setIsChatting(true);

      // Find if we already loaded it in memory history list
      const cachedItem = history.find((h) => h.id === id && h.messages.length > 0);
      if (cachedItem) {
        setMessages(cachedItem.messages);
        setActiveQueryText(cachedItem.query);
        setActiveSessionOwnerId(null);
        window.history.replaceState(null, "", `/c/${id}`);
        return;
      }

      const res = await fetch(`/api/session?id=${id}&userId=${activeUserId}&_t=${Date.now()}`);
      if (res.ok) {
        const sessionData = await res.json();
        
        // Cart is loaded globally, skipping session-isolated load
        // Mapped messages parsing continues below

        const mappedMessages: Message[] = sessionData.messages.map((m: { id: string; role: string; content: string; createdAt: string; products?: unknown; thoughtProcess?: unknown }) => {
          let inlineProducts: InlineProduct[] = [];
          let productGroups: ProductGroup[] = [];
          if (m.products) {
            try {
              const parsedProducts = typeof m.products === "string" ? JSON.parse(m.products) : m.products;
              if (Array.isArray(parsedProducts)) {
                if (parsedProducts.length > 0 && typeof parsedProducts[0] === "object" && parsedProducts[0] !== null && "title" in parsedProducts[0] && "products" in parsedProducts[0]) {
                  productGroups = parsedProducts as ProductGroup[];
                  inlineProducts = productGroups.flatMap(g => g.products);
                } else {
                  inlineProducts = parsedProducts as InlineProduct[];
                }
              }
            } catch (e) {
              console.error("Error parsing product data:", e);
            }
          }
          let thinkingSteps: { step: string; status: "running" | "completed"; content: string; durationMs?: number }[] = [];
          let followUpSamples: string[] = [];
          let groundingSources: Array<{ title: string; uri: string }> = [];
          let checkoutFormProduct: InlineProduct | undefined = undefined;
          let checkoutLinks: CheckoutLink[] | undefined = undefined;
          let orderFlowProduct: InlineProduct | undefined = undefined;
          let orderFlowStockStatus: "in_stock" | "out_of_stock" | "limited" | undefined = undefined;
          let orderFlowStockQty: number | undefined = undefined;
          let orderFlowStep: OrderFlowStepData | undefined = undefined;
          let isComparison = false;
          if (m.thoughtProcess) {
            try {
