import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db";

import { withLogging } from "@/lib/logger";

export const POST = withLogging(async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { session } } = await supabase.auth.getSession();

    if (!session || !session.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { user } = session;
    const body = await req.json().catch(() => ({}));
    const guestId = body.guestId;

    // 1. Upsert User in Prisma to ensure they exist in our DB
    const dbUser = await prisma.user.upsert({
      where: { id: user.id },
      update: {
        email: user.email!,
        name: user.user_metadata.full_name || user.email!.split("@")[0],
      },
      create: {
        id: user.id,
        email: user.email!,
        name: user.user_metadata.full_name || user.email!.split("@")[0],
      },
    });

    // 2. If a guestId was provided, migrate their data
    if (guestId && typeof guestId === "string" && guestId !== user.id) {
      // Fetch guest data to merge cart and addresses
      const guestUser = await prisma.user.findUnique({
        where: { id: guestId },
        select: { cart: true, addresses: true }
      });

      if (guestUser) {
        let guestCartObj: Record<string, any[]> = {};
        try {
          guestCartObj = typeof guestUser.cart === "string" ? JSON.parse(guestUser.cart as string) : (guestUser.cart as Record<string, any[]>);
          if (Array.isArray(guestCartObj)) guestCartObj = {};
          if (!guestCartObj) guestCartObj = {};
        } catch {
          guestCartObj = {};
        }

        let guestAddressesArr: any[] = [];
        try {
          guestAddressesArr = typeof guestUser.addresses === "string" ? JSON.parse(guestUser.addresses as string) : (guestUser.addresses as any[]);
          if (!Array.isArray(guestAddressesArr)) guestAddressesArr = [];
        } catch {
          guestAddressesArr = [];
        }

        let authCartObj: Record<string, any[]> = {};
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const dbUserCart = (dbUser as any).cart;
          authCartObj = typeof dbUserCart === "string" ? JSON.parse(dbUserCart as string) : (dbUserCart as Record<string, any[]>);
          if (Array.isArray(authCartObj)) authCartObj = {};
          if (!authCartObj) authCartObj = {};
        } catch {
          authCartObj = {};
        }

