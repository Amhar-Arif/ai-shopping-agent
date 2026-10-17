import { KAPRUKA_CITIES_SET } from "@/constants/cities";
import { findRelevantCategories } from "@/lib/categories";
import { config } from "@/lib/config";
import { prisma } from "@/lib/db";
import { withLogging } from "@/lib/logger";
import {
  extractCityFromMessage,
  extractDate,
  extractOrderId,
  Intent,
  ruleBasedIntent,
} from "@/lib/nlp";
import { placeOrderInternally } from "@/lib/orderService";
import {
  parseRequirements,
  pillar1_createOrderLink,
  pillar1_getProductDetails,
  pillar1_searchProducts,
  pillar2_checkDelivery,
  pillar2_findCity,
  pillar2_trackOrder,
  pillar3_searchSMEProducts,
  pillar5_detectServiceCategory,
  pillar5_searchServiceProviders,
  type KaprukaProduct,
} from "@/lib/tools";
import { GoogleGenAI } from "@google/genai";
import { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

// ── New Agentic Architecture ──────────────────────────────────────────────
import { cartModifierAgent, type CartModification } from "@/lib/agents/cartModifierAgent";
import { categoryBrowseAgent } from "@/lib/agents/categoryBrowseAgent";
import { orderAgent } from "@/lib/agents/orderAgent";
import { routerAgent, type RouterDecision } from "@/lib/agents/routerAgent";
import { BUDDY_PROMPTS, BUDDY_SELECTED_PRODUCT_PROMPT, BUDDY_OFFTOPIC_REFUSAL } from "@/lib/prompts/personality";
import {
  clearCheckoutState,
  getCheckoutState,
  saveCheckoutState,
  type CheckoutState,
} from "@/lib/checkoutContext";
import { getCachedCategories, scrapeMultipleCategoryUrls } from "@/lib/tools";

// Normalize address data from DB to SavedAddress schema
const mapToSavedAddress = (addr: any) => {
  if (!addr) return undefined;
  return {
    name: addr.recipientName || addr.name || addr.label || "Customer",
    phone: addr.phone || "",
    address: addr.addressLine || addr.address || "",
    city: addr.city || ""
  };
};

interface SearchTermConfig {
  term: string;
  minPrice: number | null;
  maxPrice: number | null;
}

// ── No hardcoded registry anymore — loaded dynamically per-user ───────────

// ── System Prompts — imported from centralized Best Buddy personality module ─
const SYSTEM_PROMPTS: Record<Intent, string> = BUDDY_PROMPTS;
const SELECTED_PRODUCT_QA_PROMPT = BUDDY_SELECTED_PRODUCT_PROMPT;

// ── Main Chat POST Handler ─────────────────────────────────────────────────
export const POST = withLogging(async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  try {
    const body = await req.json().catch(() => ({}));
    const { sessionId, message, userId, country, currency, selectedProductIds, editMessageId } = body;

    if (!sessionId || !message) {
      return new Response(JSON.stringify({ error: "Missing sessionId or message" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // 1. Ensure chat session exists
    let session = await prisma.chatSession.findUnique({ where: { id: sessionId } });

    // Strict Ownership Check
    if (session && session.userId && session.userId !== userId) {
      return new Response(JSON.stringify({ error: "Forbidden: You do not have permission to send messages to this shared chat." }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (!session) {
      // Ensure user exists (create a dummy guest user if needed)
      if (userId && userId !== "guest") {
        await prisma.user.upsert({
          where: { id: userId },
          update: {},
          create: {
            id: userId,
            email: `guest-${userId}@guest.local`,
            name: "Guest User",
          },
        });
      }

      session = await prisma.chatSession.create({
        data: {
          id: sessionId,
          title: message.substring(0, 60) || "New Chat",
          status: "active",
          userId: userId && userId !== "guest" ? userId : null,
        },
      });
    }

    // 2. Fetch selected product details (if any)
    let fetchedSelectedProducts: KaprukaProduct[] = [];
    if (selectedProductIds && Array.isArray(selectedProductIds) && selectedProductIds.length > 0) {
      const detailsList = await Promise.all(
        selectedProductIds.map((id) =>
          pillar1_getProductDetails(id).catch((err) => {
            console.error(`Failed to fetch product details for ${id}:`, err);
            return null;
          })
        )
      );
      fetchedSelectedProducts = detailsList.filter((p): p is KaprukaProduct => p !== null);
    }

    // 3. Save or edit user message
    if (editMessageId) {
      const targetMessage = await prisma.chatMessage.findUnique({
        where: { id: editMessageId },
      });
      if (!targetMessage) {
        return new Response(JSON.stringify({ error: "Message to edit not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      // Update target user message content
      await prisma.chatMessage.update({
        where: { id: editMessageId },
        data: {
          content: message,
          products: fetchedSelectedProducts.length > 0 ? (fetchedSelectedProducts as any) : Prisma.DbNull,
          thoughtProcess: Prisma.DbNull,
        },
      });

      // Delete subsequent messages
      await prisma.chatMessage.deleteMany({
        where: {
          sessionId,
          createdAt: { gt: targetMessage.createdAt },
        },
      });

      // Rollback CheckoutSession and user cart to the last remaining assistant message's state
      const lastAssistantMsg = await prisma.chatMessage.findFirst({
        where: {
          sessionId,
          role: "assistant",
          createdAt: { lt: targetMessage.createdAt },
        },
        orderBy: { createdAt: "desc" },
      });

      let orderFlowStep: any = null;
      if (lastAssistantMsg?.thoughtProcess) {
        try {
          const parsed = typeof lastAssistantMsg.thoughtProcess === "string"
            ? JSON.parse(lastAssistantMsg.thoughtProcess)
            : lastAssistantMsg.thoughtProcess;
          orderFlowStep = (parsed as any)?.orderFlowStep;
        } catch (e) {
          console.error("Error parsing thoughtProcess for rollback:", e);
        }
      }

      if (orderFlowStep && orderFlowStep.phase !== "confirmed" && orderFlowStep.phase !== "cancelled") {
        // Restore CheckoutSession
