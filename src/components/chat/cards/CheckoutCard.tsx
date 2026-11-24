"use client";

import React, { useState, useEffect, useRef } from "react";
import { MapPin, User, Phone, ShoppingBag, Plus, Minus, Loader2, CheckCircle, ExternalLink } from "lucide-react";
import { useSourcing } from "@/context/SourcingContext";
import type { InlineProduct, CheckoutLink } from "@/types/sourcing";
import { cleanProductTitle } from "@/lib/product";
import { KAPRUKA_CITIES, KAPRUKA_CITIES_SET } from "@/constants/cities";

interface CheckoutCardProps {
  product: InlineProduct;
}



export default function CheckoutCard({ product }: CheckoutCardProps) {
  const { activeUserId, activeHistoryId, setMessages, userAddresses } = useSourcing();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);

  // Dynamic Google Maps Integration states
  const [useGoogleMaps, setUseGoogleMaps] = useState(false);

  // Autocomplete state
  const [citySuggestions, setCitySuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const suggestionsRef = useRef<HTMLDivElement>(null);

  // Google Maps Instance References
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const markerInstanceRef = useRef<any>(null);
  const geocoderInstanceRef = useRef<any>(null);
  const isAdvancedMarkerRef = useRef<boolean>(false);

  // Load Google Maps script or check local environment key
  useEffect(() => {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      console.error("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is missing in env variables.");
      return;
    }

    if (typeof window !== "undefined" && (window as any).google && (window as any).google.maps) {
      setUseGoogleMaps(true);
      setTimeout(() => initGoogleMap(), 50);
      return;
    }

    const scriptId = "google-maps-script";
    let script = document.getElementById(scriptId) as HTMLScriptElement;
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places,marker&loading=async`;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    if ((script as any)._mapsLoaded) {
      setUseGoogleMaps(true);
      setTimeout(() => initGoogleMap(), 50);
      return;
    }

    const handleLoad = () => {
      (script as any)._mapsLoaded = true;
      setUseGoogleMaps(true);
      setTimeout(() => initGoogleMap(), 50);
    };

    script.addEventListener("load", handleLoad);

    return () => {
      script.removeEventListener("load", handleLoad);
    };
  }, []);

  const initGoogleMap = async () => {
    if (typeof window === "undefined" || !(window as any).google || !mapRef.current) return;
    const google = (window as any).google;

    let defaultLatLng = { lat: 6.9271, lng: 79.8612 };
    if (activeUserId === "e17d0577-c93d-4c3e-9080-60b6bbfdf071") {
      defaultLatLng = { lat: 6.9157, lng: 79.8510 };
    } else if (activeUserId === "b91d2a14-e58f-4ad1-97b0-cce218fd7d32") {
      defaultLatLng = { lat: 6.9064, lng: 79.8698 };
    }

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

      isAdvancedMarkerRef.current = isAdvancedMarker;

      const map = new MapClass(mapRef.current, {
        center: defaultLatLng,
        zoom: 14,
        mapId: "kapruka_delivery_map",
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        styles: [
          {
            featureType: "poi",
            elementType: "labels",
            stylers: [{ visibility: "off" }]
          }
        ]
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
      geocoderInstanceRef.current = geocoder;

      map.addListener("click", (e: any) => {
        updateGoogleLocation(e.latLng);
      });

      if (isAdvancedMarker) {
        marker.addListener("gmp-dragend", () => {
          updateGoogleLocation(marker.position);
        });
        marker.addListener("dragend", (e: any) => {
          updateGoogleLocation(e.latLng || marker.position);
        });
      } else {
        marker.addListener("dragend", (e: any) => {
          updateGoogleLocation(e.latLng);
        });
      }
    } catch (error) {
      console.error("Error loading Google Maps libraries:", error);
    }
  };

  const updateGoogleLocation = (latLng: any) => {
    if (!latLng || typeof window === "undefined" || !(window as any).google) return;
    const google = (window as any).google;
    const latLngObj = (latLng instanceof google.maps.LatLng)
      ? latLng
      : new google.maps.LatLng(
          typeof latLng.lat === "function" ? latLng.lat() : latLng.lat,
          typeof latLng.lng === "function" ? latLng.lng() : latLng.lng
        );

    if (markerInstanceRef.current) {
      if (isAdvancedMarkerRef.current) {
        markerInstanceRef.current.position = latLngObj;
      } else {
        markerInstanceRef.current.setPosition(latLngObj);
      }
    }

    const geocoder = geocoderInstanceRef.current || new google.maps.Geocoder();
    geocoder.geocode({ location: latLngObj }, (results: any, status: any) => {
      if (status === "OK" && results[0]) {
        const formattedAddress = results[0].formatted_address;
        setAddress(formattedAddress);
      }
    });
  };

  useEffect(() => {
    const defaultAddr = userAddresses.find(a => a.isDefault) || userAddresses[0];
    const d = defaultAddr ? {
      name: defaultAddr.recipientName || "",
      phone: defaultAddr.phone || "",
      address: defaultAddr.formattedAddress || defaultAddr.addressLine || "",
      city: defaultAddr.city || "",
    } : { name: "", phone: "", address: "", city: "" };

    setName(d.name);
    setPhone(d.phone);
    setAddress(d.address);
    setCity(d.city);

    if (useGoogleMaps && typeof window !== "undefined" && (window as any).google && mapInstanceRef.current && markerInstanceRef.current) {
      if (defaultAddr && defaultAddr.lat && defaultAddr.lng) {
        const newLatLng = { lat: defaultAddr.lat, lng: defaultAddr.lng };
        mapInstanceRef.current.panTo(newLatLng);
        if (isAdvancedMarkerRef.current) {
          markerInstanceRef.current.position = newLatLng;
        } else {
          markerInstanceRef.current.setPosition(newLatLng);
        }
      } else if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            const currentLatLng = { lat: position.coords.latitude, lng: position.coords.longitude };
            if (mapInstanceRef.current && markerInstanceRef.current) {
              mapInstanceRef.current.panTo(currentLatLng);
              if (isAdvancedMarkerRef.current) {
                markerInstanceRef.current.position = currentLatLng;
              } else {
                markerInstanceRef.current.setPosition(currentLatLng);
              }
            }
          },
          () => {} // Silently fail and keep default Colombo center
        );
      }
    }
  }, [activeUserId, useGoogleMaps, userAddresses]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (suggestionsRef.current && !suggestionsRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
