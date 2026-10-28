/**
 * Order Agent
 *
 * Called when the Router Agent decides "checkout_continue".
 * Uses a single LLM reasoning call to understand the user's message in
 * the context of the current checkout phase, extract structured data,
 * and determine the next phase transition.
 *
 * Phase flow:
 *   qty_ask → delivery_ask → [new_address_form?] → delivery_date_ask → payment_ask → confirmed
 *
 * Replaces ~400 lines of hard-coded if-else phase handlers in the old route.ts.
 */

import { GoogleGenAI } from "@google/genai";
import type { CheckoutState } from "@/lib/checkoutContext";
import type { CartItem } from "@/types/sourcing";

export interface OrderAgentOutput {
  /** The phase to move to after this turn. */
  nextPhase:
    | "qty_ask"
    | "delivery_ask"
    | "new_address_form"
    | "delivery_date_ask"
    | "payment_ask"
    | "confirmed"
    | "stay";

  /** If true, repeat the current phase question (user was unclear). */
  stay: boolean;

  /** Structured data extracted from the user's message. */
  extractedData: {
    /** Confirmed quantity (from qty_ask when single product). */
    quantity?: number;
    /** Updated cart items (from qty_ask when modifying quantities). */
    updatedCartItems?: CartItem[];
    /** True if user chose to use their saved address (delivery_ask). */
    usesSavedAddress?: boolean;
    /** ID of the specific saved address chosen (from "Use address: <id>" message). */
    selectedAddressId?: string;
    /** Payment method chosen (payment_ask). */
    paymentMethod?: "cod" | "card";
    /** Delivery date in YYYY-MM-DD format (from delivery_date_ask). */
    deliveryDate?: string;
    /** Optional personal/gift message (from delivery_date_ask). */
    personalMessage?: string;
  };

  /** The response text to stream to the user (1–2 warm sentences). */
  responseText: string;

  /** True if geocoding is needed before the next phase (address_ask → map_open). */
  requiresGeocode: boolean;

  /** True if an order should be placed (payment_ask → confirmed). */
  requiresOrderPlace: boolean;

  /** True if kapruka_check_delivery must be called before advancing to payment_ask. */
  requiresDeliveryCheck: boolean;
}

function cartToStr(cartItems: CartItem[]): string {
  if (!cartItems || cartItems.length === 0) return "(empty)";
  return cartItems
    .map((i) => `  • ${i.quantity}x "${i.name}" — Rs. ${i.price.toLocaleString()}`)
    .join("\n");
}

export async function orderAgent(
  message: string,
  checkoutState: CheckoutState,
  ai: GoogleGenAI,
  reasoningModel: string
): Promise<OrderAgentOutput> {
  const { phase, cartItems, product, confirmedQty, confirmedAddress, savedAddress, paymentMethod, deliveryDate, personalMessage } = checkoutState;

  if (message.trim().toLowerCase() === "continue checkout") {
    return {
      nextPhase: "stay",
      stay: true,
      extractedData: {},
      responseText: getPhaseRepeatText(phase, savedAddress, cartItems),
      requiresGeocode: false,
      requiresOrderPlace: false,
      requiresDeliveryCheck: false,
    };
  }

  const firstName = savedAddress?.name?.split(" ")[0] ?? "";
  const isCartFlow = cartItems && cartItems.length > 0;

  const prompt = `You are Kapruka's Order Processing Agent. You must be strictly transactional and functional. NO personality, NO conversational filler.

═══ CURRENT CHECKOUT STATE ═══
Phase: "${phase}"
${isCartFlow
    ? `Cart:\n${cartToStr(cartItems)}`
    : `Single Product: "${product?.name ?? "Unknown"}" — Rs. ${product?.price?.toLocaleString() ?? "N/A"}`}
Confirmed Qty: ${confirmedQty ?? "not yet set"}
Saved Address: ${savedAddress ? `${savedAddress.address}, ${savedAddress.city} (Name: ${savedAddress.name}, Phone: ${savedAddress.phone})` : "none"}
Confirmed Address: ${confirmedAddress ? `${confirmedAddress.address}, ${confirmedAddress.city}` : "not yet set"}
Delivery Date: ${deliveryDate ?? "not yet set"}
