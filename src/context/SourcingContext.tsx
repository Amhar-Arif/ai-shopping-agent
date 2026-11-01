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
              const parsedProcess = typeof m.thoughtProcess === "string" ? JSON.parse(m.thoughtProcess) : m.thoughtProcess;
              if (parsedProcess && (parsedProcess as Record<string, unknown>).steps) {
                thinkingSteps = (parsedProcess as { steps: typeof thinkingSteps }).steps;
                followUpSamples = (parsedProcess as { followUpQuestions?: string[] }).followUpQuestions || [];
                groundingSources = (parsedProcess as { groundingSources?: typeof groundingSources }).groundingSources || [];
                checkoutFormProduct = (parsedProcess as { checkoutFormProduct?: InlineProduct }).checkoutFormProduct;
                checkoutLinks = (parsedProcess as { checkoutLinks?: CheckoutLink[] }).checkoutLinks;
                orderFlowProduct = (parsedProcess as { orderFlowProduct?: InlineProduct }).orderFlowProduct;
                orderFlowStockStatus = (parsedProcess as { orderFlowStockStatus?: "in_stock" | "out_of_stock" | "limited" }).orderFlowStockStatus;
                orderFlowStockQty = (parsedProcess as { orderFlowStockQty?: number }).orderFlowStockQty;
                orderFlowStep = (parsedProcess as { orderFlowStep?: OrderFlowStepData }).orderFlowStep;
                isComparison = !!parsedProcess.isComparison;
              } else if (Array.isArray(parsedProcess)) {
                thinkingSteps = parsedProcess;
              }
            } catch (e) {
              console.error("Error parsing thought process data:", e);
            }
          }
          return {
            id: m.id,
            sender: m.role === "user" ? "user" : "ai",
            text: m.content,
            timestamp: new Date(m.createdAt),
            thinkingSteps: thinkingSteps.length > 0 ? thinkingSteps : undefined,
            inlineProductsHeader: inlineProducts.length > 0 
              ? (isComparison ? "Compared Products" : "Matched Sourcing Products") 
              : undefined,
            inlineProducts: inlineProducts.length > 0 ? inlineProducts : undefined,
            productGroups: productGroups.length > 0 ? productGroups : undefined,
            showViewProductsButton: inlineProducts.length > 0,
            groundingSources: groundingSources.length > 0 ? groundingSources : undefined,
            checkoutFormProduct,
            checkoutLinks,
            orderFlowProduct,
            orderFlowStockStatus,
            orderFlowStockQty,
            orderFlowStep,
            followUpText: followUpSamples.length > 0 
              ? "Based on this session, you can continue with:" 
              : inlineProducts.length > 0 
                ? "Based on these options, you can continue with:" 
                : undefined,
            followUpSamples: followUpSamples.length > 0 
              ? followUpSamples 
              : inlineProducts.length > 0 
                ? [
                    "Filter by lower MOQ (e.g., < 10 pieces)",
                    "Find specific styles like moon chairs or heavy-duty options",
                    "Request customized logo printing for these models"
                  ] 
                : undefined
          };
        });

        setMessages(mappedMessages);
        setActiveQueryText(sessionData.title);
        setIsChatting(true);
        
        setActiveSessionOwnerId(sessionData.userId);
        window.history.replaceState(null, "", `/c/${id}`);

        setHistory(prev => {
          const exists = prev.some((h) => h.id === id);
          if (exists) {
            return prev.map((h) => (h.id === id ? { ...h, messages: mappedMessages } : h));
          } else {
            return [
              {
                id: sessionData.id,
                query: sessionData.title,
                date: new Date(sessionData.createdAt).toLocaleDateString([], { month: "short", day: "2-digit", year: "numeric" }),
                queryType: "product",
                messages: mappedMessages
              },
              ...prev
            ];
          }
        });
      } else {
        console.warn(`Session ${id} not found on server, redirecting to root.`);
        router.push("/");
      }
    } catch (err) {
      console.error("Failed to load session details:", err);
    }
  }, [history, router, activeUserId]);

  const handleResetLocal = useCallback(() => {
    setIsChatting(false);
    setMessages([]);
    setActiveHistoryId(undefined);
    setActiveQueryText("");
    setIsGenerating(false);
    setSelectedProducts([]);
    setCartItems([]);
    setIsViewingCart(false);
    setActiveSessionOwnerId(null);
  }, []);

  // Synchronize state when browser Back/Forward navigation occurs
  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      if (path.startsWith("/c/")) {
        const id = path.split("/c/")[1];
        if (id) {
          setActiveHistoryId(id);
          setIsChatting(true);
          fetchSessionAndHydrate(id);
        }
      } else {
        handleResetLocal();
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [fetchSessionAndHydrate, handleResetLocal]);

  const handleReset = () => {
    setIsMobileSidebarOpen(false);
    setSelectedProducts([]);
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    // Update path without unmounting the dashboard component tree
    window.history.pushState(null, "", "/");
    handleResetLocal();
  };

  const handleSelectHistory = (id: string) => {
    setIsMobileSidebarOpen(false);
    setSelectedProducts([]);
    // Update path without unmounting the dashboard component tree
    window.history.pushState(null, "", `/`);
    setActiveHistoryId(id);
    fetchSessionAndHydrate(id);
  };

  const handleDeleteHistory = async (id: string) => {
    try {
      const res = await fetch(`/api/session?id=${id}&userId=${activeUserId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setHistory((prev) => prev.filter((item) => item.id !== id));
        if (id === activeHistoryId) {
          handleReset();
        }
      } else {
        console.error("Failed to delete chat session:", await res.text());
      }
    } catch (err) {
      console.error("Error deleting chat session:", err);
    }
  };

  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);
  };

  const handleSendMessage = async (text: string, editMessageId?: string) => {
    if (!user) {
      const userMessageCount = messages.filter(m => m.sender === "user").length;
      if (userMessageCount >= 9) {
        openAuthModal("message_limit");
        return;
      }
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    let aiMessageId = "";

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    const userMessageId = `msg-${Date.now()}`;
    const timestamp = new Date();

    let userMessageIdToUpdate = userMessageId;
    const isEdit = !!editMessageId;
    let historyMessages: Message[] = [];

    if (isEdit) {
      const targetIndex = messages.findIndex(m => m.id === editMessageId);
      if (targetIndex !== -1) {
        const targetUserMsg = messages[targetIndex];
        const updatedUserMsg: Message = {
          ...targetUserMsg,
          text: text,
          status: "sending" as const,
        };
        userMessageIdToUpdate = editMessageId;
        const truncated = messages.slice(0, targetIndex);
        historyMessages = [...truncated, updatedUserMsg];
        setMessages(historyMessages);
      }
    } else {
      const newUserMessage: Message = {
        id: userMessageId,
        sender: "user",
        text: text,
        timestamp,
        status: "sending",
        inlineProducts: selectedProducts.length > 0 ? [...selectedProducts] : undefined
      };
      historyMessages = [...messages, newUserMessage];
      setMessages(historyMessages);
    }

    const selectedProductIds = selectedProducts.map(p => p.id);
    const isComparisonQuery = selectedProductIds.length > 0;
    setSelectedProducts([]);
    setIsChatting(true);
    setIsGenerating(true);
    setActiveQueryText(text);

    try {
      let currentSessionId: string = activeHistoryId || "";
      if (!currentSessionId) {
        const sessionRes = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: text || "New Sourcing Task", userId: activeUserId })
        });
        if (sessionRes.ok) {
          const newSession = await sessionRes.json();
          currentSessionId = newSession.id;
          setActiveHistoryId(currentSessionId);
          window.history.pushState(null, "", `/c/${currentSessionId}`);
          
          const newHistoryItem: HistoryItem = {
            id: currentSessionId,
            query: text || "New Sourcing Task",
            date: new Date().toLocaleDateString([], { month: "short", day: "2-digit", year: "numeric" }),
            queryType: "product",
            messages: []
          };
          setHistory(prev => [newHistoryItem, ...prev]);
        } else {
          currentSessionId = `session-${Date.now()}`;
          setActiveHistoryId(currentSessionId);
        }
      }

      aiMessageId = `ai-msg-${Date.now()}`;
      const newAiMessage: Message = {
        id: aiMessageId,
        sender: "ai",
        text: "",
        timestamp: new Date(),
        thinkingSteps: [],
        activeToolCall: null,
        activeToolCalls: [],
      };

      setMessages(prev => {
        const updated = prev.map(m => m.id === userMessageIdToUpdate ? { ...m, status: "sent" as const } : m);
        return [...updated, newAiMessage];
      });

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: currentSessionId,
          message: text,
          userId: activeUserId,
          country,
          currency,
          selectedProductIds,
          editMessageId: isEdit ? editMessageId : undefined
        }),
        signal: abortController.signal
      });

      if (!res.ok) {
        throw new Error("Failed to post message to chat api");
      }

      const reader = res.body?.getReader();
