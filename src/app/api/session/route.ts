import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withLogging } from "@/lib/logger";


export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

export const GET = withLogging(async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get("sessionId") || searchParams.get("id");
    const userId = searchParams.get("userId");
    const cartOnly = searchParams.get("cartOnly") === "true";

    if (cartOnly && userId) {
      const globalCart = searchParams.get("global") === "true";
      let user = await (prisma.user as any).findUnique({
        where: { id: userId },
        select: { cart: true },
      });
      if (!user && userId === "guest") {
        user = await (prisma.user as any).create({
          data: { id: "guest", email: "guest@kapruka.com", name: "Guest User" },
          select: { cart: true },
        });
      }
      
      let cartObj: Record<string, any[]> = {};
      if (user?.cart) {
        try {
          cartObj = typeof user.cart === "string" ? JSON.parse(user.cart as string) : (user.cart as Record<string, any[]>);
          if (Array.isArray(cartObj)) {
            cartObj = {};
          }
        } catch (e) {
          console.error(e);
        }
      }

      let cartItems: any[] = [];
      if (globalCart) {
        const sessions = await prisma.chatSession.findMany({
          where: userId === "guest" ? { userId: null } : { userId: userId },
          select: { id: true, title: true },
        });

        const sessionMap = new Map(sessions.map(s => [s.id, s.title]));

        const groupedCart = Object.entries(cartObj).map(([sid, items]) => {
          return {
            sessionId: sid,
            sessionTitle: sessionMap.get(sid) || "Sourcing Query",
            items: items || [],
          };
        }).filter(group => group.items.length > 0);

        return NextResponse.json(groupedCart);
      } else {
        if (sessionId && cartObj && typeof cartObj === "object" && !Array.isArray(cartObj)) {
          cartItems = cartObj[sessionId] || [];
        } else if (!sessionId && Array.isArray(cartObj)) {
          // Migration fallback: return flat array only if no sessionId is specified
          cartItems = cartObj;
        }
      }
      return NextResponse.json(cartItems);
    }

    if (sessionId) {
      // Fetch a specific session with its messages
      const session = await prisma.chatSession.findUnique({
        where: { id: sessionId },
        include: {
          messages: {
            orderBy: { createdAt: "asc" },
          },
        },
      });

      if (!session) {
        return NextResponse.json({ error: "Session not found" }, { status: 404 });
      }

      return NextResponse.json(session);
    } else {
      // Fetch sessions filtered by userId if provided, sorted by creation time descending
      const limit = Number(searchParams.get("limit")) || 100;
      const offset = Number(searchParams.get("offset")) || 0;

      const sessions = await prisma.chatSession.findMany({
        where: userId ? { userId: userId === "guest" ? null : userId } : undefined,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
      });
