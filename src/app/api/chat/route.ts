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
        await saveCheckoutState(sessionId, {
          phase: orderFlowStep.phase,
          cartItems: orderFlowStep.cartItems || [],
          product: orderFlowStep.product,
          confirmedQty: orderFlowStep.confirmedQuantity,
          confirmedAddress: orderFlowStep.confirmedAddress,
          savedAddress: orderFlowStep.savedAddress,
          geocodedLocation: orderFlowStep.geocodedLocation,
          paymentMethod: orderFlowStep.paymentMethod,
          deliveryDate: orderFlowStep.deliveryDate,
          personalMessage: orderFlowStep.personalMessage,
          deliveryFeeLKR: orderFlowStep.deliveryCheckResult?.flatRateLKR ?? orderFlowStep.deliveryFeeLKR,
        });

        // Synchronize user cart in DB
        const currentUserId = userId || "guest";
        try {
          const userRecord = await prisma.user.findUnique({ where: { id: currentUserId } });
          let cartObj: Record<string, any[]> = {};
          if (userRecord?.cart) {
            const parsed = typeof userRecord.cart === "string" ? JSON.parse(userRecord.cart) : userRecord.cart;
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              cartObj = parsed as Record<string, any[]>;
            }
          }
          cartObj[sessionId] = orderFlowStep.cartItems || [];
          await (prisma.user as any).update({
            where: { id: currentUserId },
            data: { cart: cartObj },
          });
        } catch (err) {
          console.warn("Failed to sync cart during rollback:", err);
        }
      } else {
        // No prior checkout or it was finished -> clear checkout state
        await clearCheckoutState(sessionId);
      }
    } else {
      // Normal flow: save user message to DB
      await prisma.chatMessage.create({
        data: {
          sessionId: session.id,
          role: "user",
          content: message,
          products: fetchedSelectedProducts.length > 0 ? (fetchedSelectedProducts as any) : undefined,
        },
      });
    }

    // 4. Fetch chat history for context
    const chatHistory = await prisma.chatMessage.findMany({
      where: { sessionId: session.id },
      orderBy: { createdAt: "asc" },
    });

    const historySnippet = chatHistory
      .slice(0, -1) // exclude current user message
      .slice(-6)
      .map((m) => `${m.role.toUpperCase()}: ${m.content.substring(0, 150)}`)
      .join("\n");

    // 5. Setup Gemini AI
    const apiKey = config.gemini.apiKey;
    let ai: GoogleGenAI | null = null;
    if (apiKey) {
      ai = new GoogleGenAI({ apiKey });
    }

    const hasSelectedProducts = !!(
      selectedProductIds &&
      Array.isArray(selectedProductIds) &&
      selectedProductIds.length > 0
    );

    // 6. Intent classification (unchanged — handles search terms)
    let intent: Intent = ruleBasedIntent(message);
    let isRelated = true;
    let llmSearchTerms: SearchTermConfig[] = [];
    let historyTarget: string | null = null;
    let historyTimeline: string | null = null;
    let isAgeRestricted = false;

    if (hasSelectedProducts) {
      intent = "product";
      isRelated = true;
    } else if (ai) {
      try {
        // Run local Category Matcher (RACR) to get matching store categories
        const matchedCats = findRelevantCategories(message, 3);
        const matchedCategoriesText = matchedCats.length > 0
          ? matchedCats.map(c => `- ${c.slug} (Path: ${c.path})`).join("\n")
          : "None found";

        const classifierPrompt = `You are a query classifier and search term extractor for Kapruka (Sri Lankan e-commerce assistant).
Analyze the user query in the context of the recent conversation history, and perform these tasks:

1. Determine if the query is RELATED or UNRELATED to the business of Kapruka.
   - RELATED: Product search, cake/gift shopping, order tracking, delivery rates/checks, cross-border import cost calculator, local home services (electrical, plumbing, AC repair, cleaning, etc.), or e-commerce platform support/Q&A. Also count follow-up requests for details/authors/specifications of previously discussed products in the conversation as RELATED.
   - UNRELATED: Software coding/programming help, copywriting, content/essay writing, translation, general homework/math solver, or generic chat/questions having nothing to do with e-commerce, local services, or the current conversation's context.
   Set "isRelated" to true if it is related, or false if it is unrelated.

2. Classify the user message into exactly ONE intent:
   - "product": Searching for specific products (e.g. "iphone 15", "red roses", "black forest cake") where we should perform a direct text search against product names.
   - "category_browse": A broad or generic shopping query (e.g. "diwali gifts", "wedding gifts", "anniversary ideas", "show me cakes", "i want to buy flowers") where it's better to show a whole category page of curated items rather than doing a text search for specific keywords.
   - "delivery": Checking delivery availability to a city, delivery rates, tracking an existing order.
   - "service": User needs a home service (repair, cleaning, pest control, plumber, electrician, AC repair, carpentry).
   - "qa": General platform questions (returns, policies, general account help) or general knowledge/informational queries that require web search grounding. Note: Do NOT classify any checkout responses, payment method selections for an active order, or checkout confirmations (e.g. cash on delivery) as "qa".
   - "order_history": The user wants to check their order history (e.g., "what did I buy last week?", "what are the products that I ordered previously?").

3. Extract focused product search terms and price filters ("searchTerms") as a JSON array of objects matching this schema:
   {
     "term": string (MAX 2 words — the core product noun only. Strip colors/descriptors like "gold", "silver", "black", occasion/verbs/filler words like "wedding", "cheap", "buy", "for me". CRITICAL: Translate generic shopping nouns to local Sri Lankan database listing nouns, especially: "phone case" or "phone cover" -> "backcover". CRITICAL APPLE RULE: If the user asks for an Apple product like "iphone", extract it as "apple iphone"),
     "minPrice": number | null (minimum price limit specified by user, e.g. "above 5000" -> 5000, "between 2000 and 5000" -> 2000. Set to null if there is no minimum price limit),
     "maxPrice": number | null (maximum price limit specified by user, e.g. "under 3000" -> 3000, "between 2000 and 5000" -> 5000. Set to null if there is no maximum price limit)
   }

   CRITICAL RULES:
   - Do NOT include any currency symbols or conversions in minPrice/maxPrice — just extract the raw numbers as numbers.
   - Extract ONE object per distinct product the user wants (max 3 objects total).
   - If not a product/service intent, set "searchTerms" to [].

4. Extract order history context if intent is "order_history", matching this schema:
   {
     "historyTarget": string | null (e.g., "cake", "flowers" - the product they want to see from their history),
     "historyTimeline": string | null (an ISO 8601 date string representing the start of the timeframe requested. e.g., "last week" = 7 days ago. Today's date is ${new Date().toISOString()}. Set to null if NO timeline is provided)
   }

5. Determine if the query is for an age-restricted product (e.g., alcohol, tobacco, adult items, cigars).
   - Set "isAgeRestricted" to true if the user is asking for or searching for 21+ products. Otherwise, false.

[Candidate Store Categories matching query]
${matchedCategoriesText}

[Instructions for translation and noun preparation]
Use the candidate categories above to understand the listing taxonomy and prepare/translate the search query keyword ("term") to match the category's typical product noun (e.g., translate "phone cases" to "backcover" or "cover" or "casing" if the matched category is mobile_phone_accessories, and "cake" or "bento cake" to "cake" or "ribbon cake").

Respond ONLY with JSON matching this structure:
{"intent": "product"|"category_browse"|"delivery"|"service"|"qa"|"order_history", "isRelated": boolean, "searchTerms": [{"term": string, "minPrice": number|null, "maxPrice": number|null}], "historyTarget": "...", "historyTimeline": "...", "isAgeRestricted": boolean, "reason": "brief explanation"}

[Recent Conversation History]
${historySnippet || "No previous history."}

User query to classify: "${message}"`;

        const result = await ai.models.generateContent({
          model: config.gemini.fastModel,
          contents: classifierPrompt,
          config: { responseMimeType: "application/json" },
        });

        let responseText = result.text || "{}";
        if (responseText.includes("```")) {
          responseText = responseText.replace(/```json/i, "").replace(/```/g, "");
        }
        responseText = responseText.trim();
        const startIdx = responseText.indexOf("{");
        const endIdx = responseText.lastIndexOf("}");
        if (startIdx !== -1 && endIdx !== -1 && endIdx >= startIdx) {
          responseText = responseText.substring(startIdx, endIdx + 1);
        }

        const parsed = JSON.parse(responseText);
        if (parsed?.intent && ["product", "category_browse", "delivery", "service", "qa", "order_history"].includes(parsed.intent)) {
          intent = parsed.intent as Intent;
        }
        if (typeof parsed?.isRelated === "boolean") {
          isRelated = parsed.isRelated;
        }
        if (typeof parsed?.isAgeRestricted === "boolean") {
          isAgeRestricted = parsed.isAgeRestricted;
        }
        if (typeof parsed?.historyTarget === "string") {
          historyTarget = parsed.historyTarget;
        }
        if (typeof parsed?.historyTimeline === "string") {
          historyTimeline = parsed.historyTimeline;
        }
        if (parsed?.searchTerms && Array.isArray(parsed.searchTerms)) {
          llmSearchTerms = (parsed.searchTerms as unknown[])
            .map((item): SearchTermConfig | null => {
              if (typeof item === "string" && item.trim().length > 0) {
                return { term: item.trim().toLowerCase(), minPrice: null, maxPrice: null };
              }
              if (item && typeof item === "object") {
                const obj = item as any;
                if (typeof obj.term === "string" && obj.term.trim().length > 0) {
                  return {
                    term: obj.term.trim().toLowerCase(),
                    minPrice: typeof obj.minPrice === "number" ? obj.minPrice : null,
