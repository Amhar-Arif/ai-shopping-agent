"use client";

import React, { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  isAuthModalOpen: boolean;
  authModalReason: "message_limit" | "checkout" | "login" | null;
  openAuthModal: (reason: "message_limit" | "checkout" | "login") => void;
  closeAuthModal: () => void;
  isSyncing: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalReason, setAuthModalReason] = useState<"message_limit" | "checkout" | "login" | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);


  const supabase = createClient();

  useEffect(() => {
    const fetchSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      setSession(session);
      setUser(session?.user ?? null);
      setIsLoading(false);
    };

    fetchSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      setIsLoading(false);

      if (session?.user && _event === 'SIGNED_IN') {
        const guestId = localStorage.getItem("kapruka_guest_uuid");
        setIsSyncing(true);
        fetch("/api/auth/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ guestId }),
        })
          .then(res => res.json())
          .then((data) => {
            console.log("Database user synced successfully.");
            localStorage.removeItem("kapruka_guest_uuid");
            // User profile sync complete
          })
          .catch((err) => console.error("Database user sync failed:", err))
          .finally(() => {
            setIsSyncing(false);
          });

        closeAuthModal();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase]);

  const signInWithGoogle = async () => {
