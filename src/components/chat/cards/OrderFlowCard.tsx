"use client";

import { useSourcing } from "@/context/SourcingContext";
import type { CheckoutLink, InlineProduct } from "@/types/sourcing";
import { cleanProductTitle } from "@/lib/product";
import { KAPRUKA_CITIES, KAPRUKA_CITIES_SET } from "@/constants/cities";
import {
  AlertCircle,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Edit2,
  ExternalLink,
  Home,
  Loader2,
  MapPin,
  Minus,
  Navigation,
  Package,
  Phone,
  Plus,
  ShoppingBag,
  Truck,
  User,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface OrderFlowCardProps {
  product: InlineProduct;
  stockStatus?: "in_stock" | "out_of_stock" | "limited";
  stockQty?: number;
}

type Step =
  | "stock_check"
  | "delivery_confirm"
  | "address_form"
  | "payment_select"
  | "order_summary"
  | "completed";

type PaymentMethod = "cod" | "card";

export default function OrderFlowCard({ product, stockStatus = "in_stock", stockQty }: OrderFlowCardProps) {
  const { activeUserId, activeHistoryId, setMessages, userAddresses } = useSourcing();

  const defaultAddr = userAddresses.find(a => a.isDefault) || userAddresses[0];
  const savedDefaults = defaultAddr ? {
    name: defaultAddr.recipientName || "",
    phone: defaultAddr.phone || "",
    address: defaultAddr.formattedAddress || defaultAddr.addressLine || "",
    city: defaultAddr.city || "",
  } : { name: "", phone: "", address: "", city: "" };

  const hasSavedAddress = !!(savedDefaults.address && savedDefaults.city);

  // ── State ──────────────────────────────────────────────────────
  // Start at delivery_confirm (or address_form) — stock was already verified by the AI agent.
  // Only show stock_check step if item is out of stock.
  const getInitialStep = (): Step => {
    if (stockStatus === "out_of_stock") return "stock_check";
    return hasSavedAddress ? "delivery_confirm" : "address_form";
  };

  const [step, setStep] = useState<Step>(getInitialStep);
  const [quantity, setQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);

  // Address form state
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkoutLink, setCheckoutLink] = useState<CheckoutLink | null>(null);

  // Google Maps
  const [useGoogleMaps, setUseGoogleMaps] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const markerInstanceRef = useRef<any>(null);

  // City autocomplete
  const [citySuggestions, setCitySuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const suggestionsRef = useRef<HTMLDivElement>(null);

  const isOutOfStock = stockStatus === "out_of_stock";

  // ── Google Maps init ──────────────────────────────────────────
  const initGoogleMap = async () => {
    if (typeof window === "undefined" || !(window as any).google || !mapRef.current) return;
    const google = (window as any).google;
    const defaultLatLng = { lat: 6.9271, lng: 79.8612 };

    try {
      let MapClass: any;
      let GeocoderClass: any;
      let MarkerClass: any;
      let isAdvancedMarker = false;

      if (google.maps.importLibrary) {
        const [mapsLib, geocodingLib, markerLib] = await Promise.all([
          google.maps.importLibrary("maps"),
          google.maps.importLibrary("geocoding"),
          google.maps.importLibrary("marker"),
        ]);
        MapClass = mapsLib.Map;
        GeocoderClass = geocodingLib.Geocoder;
        if (markerLib.AdvancedMarkerElement) {
          MarkerClass = markerLib.AdvancedMarkerElement;
          isAdvancedMarker = true;
        } else {
          MarkerClass = markerLib.Marker || google.maps.Marker;
        }
      } else {
        MapClass = google.maps.Map;
        GeocoderClass = google.maps.Geocoder;
        MarkerClass = google.maps.Marker;
        if (google.maps.marker && (google.maps.marker as any).AdvancedMarkerElement) {
          MarkerClass = (google.maps.marker as any).AdvancedMarkerElement;
          isAdvancedMarker = true;
        }
      }

      // mapId is required for AdvancedMarkerElement, harmless for legacy Map
      const map = new MapClass(mapRef.current, {
        center: defaultLatLng,
        zoom: 14,
        mapId: "kapruka_delivery_map",
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
      });
      mapInstanceRef.current = map;

      let marker: any;
      if (isAdvancedMarker) {
        const markerEl = document.createElement("div");
        markerEl.style.cssText = "width:24px;height:24px;background:#402970;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,0.3);cursor:grab";
        marker = new MarkerClass({
          position: defaultLatLng,
          map,
          content: markerEl,
          gmpDraggable: true,
        });
      } else {
        marker = new MarkerClass({
          position: defaultLatLng,
          map: map,
          draggable: true,
          icon: {
            url: "https://maps.google.com/mapfiles/ms/icons/purple-dot.png",
          }
        });
      }
      markerInstanceRef.current = marker;

      const geocoder = new GeocoderClass();

      const updateLocation = (latLng: any) => {
        if (!latLng || typeof window === "undefined" || !(window as any).google) return;
        const google = (window as any).google;
        const latLngObj = (latLng instanceof google.maps.LatLng)
          ? latLng
          : new google.maps.LatLng(
              typeof latLng.lat === "function" ? latLng.lat() : latLng.lat,
              typeof latLng.lng === "function" ? latLng.lng() : latLng.lng
            );

        if (markerInstanceRef.current) {
          if (isAdvancedMarker) {
            markerInstanceRef.current.position = latLngObj;
          } else {
            markerInstanceRef.current.setPosition(latLngObj);
          }
        }
        geocoder.geocode({ location: latLngObj }, (results: any, status: any) => {
          if (status === "OK" && results[0]) {
            setAddress(results[0].formatted_address);
            const comps = results[0].address_components;
            for (const c of comps) {
              if (c.types.includes("locality") || c.types.includes("sublocality_level_1") || c.types.includes("administrative_area_level_3")) {
                setCity(c.long_name);
                return;
              }
            }
            setCity("Colombo");
          }
        });
      };

      map.addListener("click", (e: any) => updateLocation(e.latLng));
      if (isAdvancedMarker) {
        marker.addListener("gmp-dragend", () => updateLocation(marker.position));
        marker.addListener("dragend", (e: any) => updateLocation(e.latLng || marker.position));
      } else {
        marker.addListener("dragend", (e: any) => updateLocation(e.latLng));
      }
    } catch (error) {
      console.error("Error loading Google Maps libraries:", error);
    }
  };

  useEffect(() => {
    if (step !== "address_form") return;
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey) return;

    // If Maps is already loaded, init immediately
    if ((window as any).google?.maps) {
      setUseGoogleMaps(true);
      setTimeout(initGoogleMap, 50);
      return;
    }

    const scriptId = "google-maps-script";
    let script = document.getElementById(scriptId) as HTMLScriptElement;
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      // Include 'places' and 'marker' libraries; loading=async avoids the duplicate-load warning
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places,marker&loading=async`;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    // Avoid attaching duplicate listeners if script already loaded
    if ((script as any)._mapsLoaded) {
      setUseGoogleMaps(true);
      setTimeout(initGoogleMap, 50);
      return;
    }

    const handleLoad = () => {
      (script as any)._mapsLoaded = true;
      setUseGoogleMaps(true);
      setTimeout(initGoogleMap, 50);
    };
    script.addEventListener("load", handleLoad);
    return () => script.removeEventListener("load", handleLoad);
  }, [step]);

  // City autocomplete outside click handler
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (suggestionsRef.current && !suggestionsRef.current.contains(e.target as Node)) setShowSuggestions(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleCityInput = (val: string) => {
    setCity(val);
    if (val.trim().length >= 1) {
      const searchVal = val.toLowerCase();
      const filtered = KAPRUKA_CITIES.filter((c) =>
        c.toLowerCase().includes(searchVal)
      )
      .slice(0, 10)
      .map((name) => ({ name }));
      setCitySuggestions(filtered);
      setShowSuggestions(true);
    } else {
      setCitySuggestions([]);
      setShowSuggestions(false);
    }
  };

  // ── Handlers ──────────────────────────────────────────────────
  const handleUseSavedAddress = () => {
    setName(savedDefaults.name);
    setPhone(savedDefaults.phone);
    setAddress(savedDefaults.address);
    setCity(savedDefaults.city);
    setStep("payment_select");
  };

  const handleUseNewAddress = () => {
    setName("");
    setPhone("");
    setAddress("");
    setCity("");
    setStep("address_form");
  };

  const handleAddressFormNext = () => {
    if (!name.trim() || !phone.trim() || !address.trim() || !city.trim()) {
      alert("Please fill in all delivery details before continuing.");
      return;
    }
    if (!KAPRUKA_CITIES_SET.has(city)) {
      alert("Please select a valid city from the suggestions dropdown.");
      return;
    }
    setStep("payment_select");
  };

  const handlePaymentSelect = (method: PaymentMethod) => {
    setPaymentMethod(method);
    setStep("order_summary");
  };

  const handleConfirmOrder = async () => {
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          quantity,
          recipient: { name, phone, address, city },
          sessionId: activeHistoryId,
          userId: activeUserId,
          productTitle: cleanProductTitle(product.name || product.title),
          priceLKR: product.price,
          imageUrl: product.imageUrl || product.image,
          paymentMethod,
        }),
      });

      if (!res.ok) throw new Error("Order request failed");
      const data = await res.json();

      if (data.success && data.checkoutLink) {
        const link: CheckoutLink = data.checkoutLink;
        setCheckoutLink(link);

        // Inject the checkout link into the chat timeline
        const confirmMsg = {
          id: `checkout-link-${Date.now()}`,
          sender: "ai" as const,
          text: `Your order has been confirmed! 🎉 ${paymentMethod === "cod" ? "You have selected Cash on Delivery. Please have LKR ${(product.price || 0) * quantity} ready at the time of delivery." : "Your secure payment link is ready. Click below to complete your payment."}`,
          timestamp: new Date(),
          checkoutLinks: [link] as CheckoutLink[],
        };
        setMessages((prev) => [...prev, confirmMsg]);
        if (paymentMethod === "card") window.open(link.checkoutUrl, "_blank");
