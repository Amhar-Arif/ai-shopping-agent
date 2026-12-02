"use client";

import React, { useState, useRef, useCallback, useEffect } from "react";
import { GoogleMap, LoadScript, Marker } from "@react-google-maps/api";
import { Home, Briefcase, Tag, MapPin, Star, Pencil, Trash2, CheckCircle2, ChevronRight, Loader2, Plus, X } from "lucide-react";
import type { UserAddress } from "@/types/sourcing";
import { KAPRUKA_CITIES, KAPRUKA_CITIES_SET } from "@/constants/cities";

const MAPS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";
const SRI_LANKA_CENTER = { lat: 7.8731, lng: 80.7718 };

const ADDRESS_TYPES = [
  { value: "home" as const, label: "Home", icon: Home },
  { value: "work" as const, label: "Work", icon: Briefcase },
  { value: "custom" as const, label: "Custom", icon: Tag },
];

function typeIcon(type: UserAddress["type"]) {
  if (type === "home") return <Home size={14} />;
  if (type === "work") return <Briefcase size={14} />;
  return <Tag size={14} />;
}


// ─────────────────────────────────────────────────────────────────
interface AddressFormProps {
  initial?: Partial<UserAddress>;
  onSave: (addr: UserAddress) => void;
  onCancel: () => void;
  isSaving: boolean;
}

function AddressForm({ initial, onSave, onCancel, isSaving }: AddressFormProps) {
  const [addressText, setAddressText] = useState(initial?.addressLine || "");
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [mapCenter, setMapCenter] = useState(
    initial?.lat ? { lat: initial.lat, lng: initial.lng! } : SRI_LANKA_CENTER
  );
  const [markerPos, setMarkerPos] = useState<{ lat: number; lng: number } | null>(
    initial?.lat ? { lat: initial.lat, lng: initial.lng! } : null
  );
  const [formattedAddress, setFormattedAddress] = useState(initial?.formattedAddress || "");
  const [city, setCity] = useState(initial?.city || "");
  const [addressType, setAddressType] = useState<"home" | "work" | "custom">(initial?.type || "home");
  const [customLabel, setCustomLabel] = useState(initial?.type === "custom" ? initial.label || "" : "");
  const [customLabelError, setCustomLabelError] = useState("");
  const [recipientName, setRecipientName] = useState(initial?.recipientName || "");
  const [recipientPhone, setRecipientPhone] = useState(initial?.phone || "");
  const [mapShown, setMapShown] = useState(!!initial?.lat);
  const mapRef = useRef<google.maps.Map | null>(null);

  const [citySuggestions, setCitySuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const suggestionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (suggestionsRef.current && !suggestionsRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleCityChange = (val: string) => {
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

  const handleSelectSuggestion = (cityName: string) => {
    setCity(cityName);
    setShowSuggestions(false);
  };

  const handleGeocode = async () => {
    if (!addressText.trim()) return;
    const google = (window as any).google;
    if (!google || !google.maps || !google.maps.Geocoder) {
      alert("Google Maps is still loading. Please try again in a moment.");
      return;
    }
    setIsGeocoding(true);
    try {
      const geocoder = new google.maps.Geocoder();
      const response = await geocoder.geocode({ address: addressText + ", Sri Lanka" });
      if (response.results?.[0]) {
        const result = response.results[0];
        const loc = result.geometry.location;
        const latLng = { lat: loc.lat(), lng: loc.lng() };
        setMarkerPos(latLng);
        setFormattedAddress(result.formatted_address);
        // Do not auto-set city to force explicit user selection
        // Reveal map, then pan imperatively
        setMapShown(true);
        if (mapRef.current) {
          mapRef.current.panTo(latLng);
          mapRef.current.setZoom(14);
        } else {
          // Map not yet mounted — fall back to updating center state
          setMapCenter(latLng);
        }
      }
    } catch (err) {
      console.error("Geocoding failed:", err);
    } finally {
      setIsGeocoding(false);
    }
  };

  const handleReverseGeocode = useCallback(async (lat: number, lng: number) => {
    const google = (window as any).google;
    if (!google || !google.maps || !google.maps.Geocoder) return;
    try {
      const geocoder = new google.maps.Geocoder();
      const response = await geocoder.geocode({ location: { lat, lng } });
      if (response.results?.[0]) {
        const result = response.results[0];
        setFormattedAddress(result.formatted_address);
        // Do not auto-set city to force explicit user selection
      }
    } catch (err) {
      console.error("Reverse geocoding failed:", err);
    }
  }, []);

  const handleMapClick = useCallback((e: google.maps.MapMouseEvent) => {
    if (!e.latLng) return;
    const lat = e.latLng.lat();
    const lng = e.latLng.lng();
    setMarkerPos({ lat, lng });
    handleReverseGeocode(lat, lng);
  }, [handleReverseGeocode]);

  const handleSubmit = () => {
    // Validate custom label
    if (addressType === "custom") {
      const trimmed = customLabel.trim().toLowerCase();
      if (!trimmed) {
        setCustomLabelError("Please enter a label for this address.");
        return;
      }
      if (trimmed === "home" || trimmed === "work") {
        setCustomLabelError(`"${customLabel.trim()}" is already a built-in type. Please use a unique name like 'Parents Place' or 'Office 2'.`);
        return;
      }
    }
    setCustomLabelError("");

    if (!city.trim() || !KAPRUKA_CITIES_SET.has(city)) {
      alert("Please select a valid Kapruka delivery city from the suggestions dropdown.");
      return;
    }
    const addr: UserAddress = {
      id: initial?.id || crypto.randomUUID(),
      type: addressType,
      label: addressType === "custom" ? (customLabel || "Custom") : (addressType === "home" ? "Home" : "Work"),
      recipientName,
      phone: recipientPhone,
      addressLine: addressText,
      city,
      lat: markerPos?.lat,
      lng: markerPos?.lng,
      formattedAddress: formattedAddress || addressText,
      isDefault: initial?.isDefault ?? false,
    };
    onSave(addr);
  };
  return (
    <div className="flex flex-col gap-4">
      {/* Address input + Find */}
      <div className="flex flex-col gap-1.5 text-left">
        <label className="text-[10px] font-bold text-slate-700">Search Delivery Location</label>
        <div className="flex gap-2">
          <input
            type="text"
            value={addressText}
            onChange={e => setAddressText(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleGeocode()}
            placeholder="e.g. Nugegoda, Colombo"
            className="flex-1 min-w-0 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:border-[#402970]/40 focus:ring-2 focus:ring-[#402970]/10 bg-white"
          />
          <button
            onClick={handleGeocode}
            disabled={isGeocoding || !addressText.trim()}
            className="flex items-center gap-1.5 bg-[#402970] hover:bg-[#33205a] disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-xs px-4 py-2.5 rounded-lg transition-all cursor-pointer shadow-sm shrink-0"
          >
            {isGeocoding ? <Loader2 size={14} className="animate-spin" /> : <MapPin size={14} />}
            {isGeocoding ? "…" : "Search"}
          </button>
        </div>
      </div>

      {/* Map */}
      <div className="relative w-full h-[350px] rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
        {!markerPos && (
          <div className="absolute inset-0 z-10 flex items-center justify-center text-slate-400 text-[11px] flex-col gap-1 pointer-events-none">
            <MapPin size={20} className="text-slate-300" />
            <span>Type a location and click Search</span>
          </div>
        )}
        <LoadScript googleMapsApiKey={MAPS_API_KEY}>
          <GoogleMap
            mapContainerStyle={{ width: "100%", height: "100%" }}
            center={mapCenter}
            zoom={mapShown ? 14 : 7}
            onClick={handleMapClick}
            onLoad={(map) => { mapRef.current = map; }}
            options={{ disableDefaultUI: true, zoomControl: true }}
          >
            {markerPos && (
              <Marker position={markerPos} draggable onDragEnd={e => {
                if (!e.latLng) return;
                const lat = e.latLng.lat(); const lng = e.latLng.lng();
                setMarkerPos({ lat, lng }); handleReverseGeocode(lat, lng);
              }} />
