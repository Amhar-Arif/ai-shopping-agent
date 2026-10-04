/**
 * mcpClient.ts
 * ---------------------------------------------------------------------------
 * MCP (Model Context Protocol) client for the Kapruka public MCP server.
 *
 * Uses the official @modelcontextprotocol/sdk which handles the mandatory
 * initialize → initialized handshake automatically before any tool call.
 *
 * Transport: StreamableHTTPClientTransport (stateless per-request sessions).
 *
 * Security notes:
 *   - MCP URL is read exclusively from env vars — never hard-coded.
 *   - No authentication headers are embedded in source code.
 *   - Errors are sanitised before logging (no raw response bodies in prod).
 * ---------------------------------------------------------------------------
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

// ── Types ──────────────────────────────────────────────────────────────────

export interface MCPToolResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

/** Kapruka product as returned by kapruka_search_products / kapruka_get_product */
export interface KaprukaProduct {
  id: string;
  name: string;
  price: number;           // LKR
  originalPrice?: number;  // LKR (before discount)
  currency: string;        // "LKR"
  imageUrl?: string;
  category?: string;
  inStock: boolean;
  stockCount?: number;
  description?: string;
  deliveryInfo?: string;
  url?: string;
  isSME?: boolean;         // Injected by Pillar 3 logic
  variants?: any[];
  attributes?: Record<string, any>;
  shipping?: Record<string, any>;
}

/** Kapruka order / checkout result from kapruka_create_order */
export interface KaprukaOrderResult {
  checkoutUrl: string;
  orderId?: string;
  expiresAt: string;       // ISO datetime — 60 min from creation
  totalLKR?: number;
}

/** Delivery check result from kapruka_check_delivery */
export interface KaprukaDeliveryResult {
  city: string;
  canDeliver: boolean;
  deliveryDate?: string;
  flatRateLKR?: number;
  perishableAllowed?: boolean;
  warning?: string;
}

/** Order tracking step */
export interface KaprukaTrackingStep {
  timestamp: string;
  status: string;
  location?: string;
  description: string;
}

/** Full tracking result from kapruka_track_order */
export interface KaprukaTrackingResult {
  orderId: string;
  currentStatus: string;
  estimatedDelivery?: string;
  steps: KaprukaTrackingStep[];
}

/** Delivery city from kapruka_list_delivery_cities */
export interface KaprukaCity {
  name: string;
  alias?: string;
  province?: string;
}

/** Category from kapruka_list_categories */
export interface KaprukaCategory {
  name: string;
  url?: string;
}

/** Deep category with subcategories from kapruka_list_categories (depth: 2) */
export interface KaprukaCategoryDeep {
  name: string;
  url?: string;
  subcategories?: Array<{
    name: string;
    url?: string;
  }>;
}

// ── Core MCP Client (using official SDK) ──────────────────────────────────

/**
 * Creates a fresh MCP client, connects with the initialize handshake,
 * calls the requested tool, and returns the text result.
 *
 * A new client+transport is created per call to keep the Next.js API route
 * stateless — this matches how Streamable HTTP transport works (each
 * initialize creates a new session-id via the Mcp-Session-Id header).
 */
async function callMCPTool(
  toolName: string,
  args: Record<string, unknown>
): Promise<string> {
  const mcpUrl = process.env.KAPRUKA_MCP_URL;
  if (!mcpUrl) {
    throw new Error("KAPRUKA_MCP_URL is not set in environment variables");
  }

  const client = new Client(
    { name: "kapruka-agent", version: "1.0.0" },
    { capabilities: {} }
  );

  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl));

  // connect() performs initialize → initialized handshake automatically
  await client.connect(transport);

  try {
    const result = await client.callTool({ name: toolName, arguments: args });

    // Extract text content from the tool result
    const content = result.content;
    if (!Array.isArray(content) || content.length === 0) {
      throw new Error(`MCP tool "${toolName}" returned empty content`);
    }

    const textItem = content.find((c: { type: string }) => c.type === "text") as
      | { type: "text"; text: string }
      | undefined;

    if (!textItem) {
      throw new Error(`MCP tool "${toolName}" returned no text content`);
    }

    return textItem.text;
  } finally {
    // Always close the transport to release the session
    await client.close();
  }
}

function isRateLimit(err: unknown, text?: string): boolean {
