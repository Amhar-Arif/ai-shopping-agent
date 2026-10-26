/**
 * Router Agent
 *
 * The orchestrator of the entire chat system. Given the user's message and
 * the full current context (checkout state, conversation history, classified
 * intent), this agent decides WHAT TO DO — entirely via LLM reasoning,
 * with no regex.
 *
 * Replaces ALL of the following regex intercepts in the old route.ts:
 *   - isCancelQuery
 *   - isAddToCartQuery
 *   - isCheckoutQuery / isCheckoutCommand
 *   - isUserDeviating
 *   - activePhase checks
 */

import { GoogleGenAI } from "@google/genai";
import type { CheckoutState } from "@/lib/checkoutContext";

export type RouterAction =
  | "shop"                        // No active checkout — route to product/delivery/service/qa
  | "checkout_start"              // User initiated a new checkout ("order this", "checkout cart")
  | "checkout_start_with_address" // Fast-checkout: order + address label in same message
  | "checkout_continue"           // User is directly responding to the current checkout phase
  | "checkout_pause"              // User wants something else while checkout is active (search, Q&A, etc.)
  | "cart_modify"                 // User wants to change the cart (remove item, change qty)
  | "checkout_cancel";            // User explicitly wants to cancel and clear

export interface RouterDecision {
  action: RouterAction;
  reason: string;
}

function buildCheckoutStateBlock(checkoutState: CheckoutState | null): string {
  if (!checkoutState) {
    return "NO ACTIVE CHECKOUT — user has not started any checkout process.";
  }

  const cartStr = (checkoutState.cartItems ?? [])
    .map((i) => `  • ${i.quantity}x ${i.name} — Rs. ${i.price.toLocaleString()}`)
    .join("\n") || "  (empty)";

  const phaseDescriptions: Record<string, string> = {
    qty_ask: "Waiting for user to confirm quantities",
    delivery_ask: "Waiting for user to choose delivery address (from saved addresses or new)",
    new_address_form: "New address form is open — user is filling in name, phone, and location",
    address_ask: "LEGACY: Waiting for user to type a rough location or landmark",
    map_open: "LEGACY: Map is open — waiting for user to confirm pin location",
    payment_ask: "Waiting for user to choose payment method (COD or card)",
    confirmed: "Order was just placed",
    cancelled: "Checkout was cancelled",
  };

  return `ACTIVE CHECKOUT:
  Phase: "${checkoutState.phase}" — ${phaseDescriptions[checkoutState.phase] ?? "unknown"}
  Cart:
${cartStr}
  Confirmed Qty: ${checkoutState.confirmedQty ?? "not yet"}
  Saved Address: ${checkoutState.savedAddress ? `${checkoutState.savedAddress.address}, ${checkoutState.savedAddress.city}` : "none"}
  Confirmed Address: ${checkoutState.confirmedAddress ? `${checkoutState.confirmedAddress.address}, ${checkoutState.confirmedAddress.city}` : "not yet set"}
  Payment: ${checkoutState.paymentMethod ?? "not yet chosen"}`;
}

export async function routerAgent(
  message: string,
  historySnippet: string,
  checkoutState: CheckoutState | null,
  intent: string,
  ai: GoogleGenAI,
  fastModel: string,
  savedAddressLabels?: string[], // e.g. ["Home", "Work", "Parents Place"]
  availableProducts?: any[]
): Promise<RouterDecision> {
  // ── Hardcoded shortcuts (obvious cases, no LLM needed) ─────────────────────
  // These are unambiguous UI-generated messages — always correct.
  if (/^confirm location:/i.test(message.trim())) {
    return { action: "checkout_continue", reason: "UI-generated map pin confirmation" };
  }
  // "Use address: <id>" is sent when user clicks a saved address card in the delivery_ask bubble.
  if (/^use address:/i.test(message.trim())) {
    return { action: "checkout_continue", reason: "UI-generated saved address selection" };
  }
  // "New address confirmed: ..." is sent when user confirms the new address form.
  if (/^new address confirmed:/i.test(message.trim())) {
    return { action: "checkout_continue", reason: "UI-generated new address confirmation" };
  }
  // "checkout cart" is sent by handleBuyProduct and handleOrderCart (after silently adding to cart).
  if (/^checkout cart$/i.test(message.trim())) {
    return { action: "checkout_start", reason: "Explicit checkout trigger from Order button" };
  }
  // "continue checkout" is sent by the Resume Checkout UI button.
  if (/^continue checkout$/i.test(message.trim())) {
    return { action: "checkout_continue", reason: "UI-generated resume checkout confirmation" };
  }
  // "Confirm quantities" is sent by the cart checkout UI.
  if (/^confirm quantities$/i.test(message.trim())) {
    return { action: "checkout_continue", reason: "UI-generated cart quantity confirmation" };
  }
  // "I'd like to order X units" is sent by the single product checkout UI.
  if (/^I'd like to order \d+ unit/i.test(message.trim())) {
    return { action: "checkout_continue", reason: "UI-generated single item quantity confirmation" };
  }

