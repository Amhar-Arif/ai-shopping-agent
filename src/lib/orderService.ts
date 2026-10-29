import { prisma } from "@/lib/db";
import { pillar1_createOrderLink } from "@/lib/tools";
import { KAPRUKA_CITIES_SET } from "@/constants/cities";

export interface OrderRequestParams {
  productId?: string;
  quantity?: number;
  items?: Array<{
    productId: string;
    productName?: string;
    quantity: number;
    priceLKR?: number;
    imageUrl?: string;
  }>;
  recipient: {
    name: string;
    phone: string;
    address: string;
    city: string;
  };
  sessionId: string;
  userId?: string;
  productTitle?: string;
  priceLKR?: number;
  imageUrl?: string;
  paymentMethod?: "cod" | "card";
  deliveryDate?: string;
  personalMessage?: string;
  deliveryFeeLKR?: number;
  checkoutUrl?: string;
  orderId?: string;
}

export async function placeOrderInternally(params: OrderRequestParams) {
  const {
    productId,
    quantity,
    items,
    recipient,
    sessionId,
    userId,
    productTitle,
    priceLKR,
    imageUrl,
    paymentMethod,
    deliveryDate,
    personalMessage,
    deliveryFeeLKR,
  } = params;

  if (!recipient || !sessionId || (!items && (!productId || !quantity))) {
    throw new Error("Missing required fields: items/productId, quantity, recipient, sessionId");
  }

  const { name, phone, address, city } = recipient;
  if (!name || !phone || !address || !city) {
    throw new Error("Recipient details must include name, phone, address, and city");
  }

  if (!KAPRUKA_CITIES_SET.has(city)) {
    throw new Error(`Invalid delivery city: ${city}. Must be a valid Kapruka city.`);
  }

  // Call MCP tool to create order link (or use pre-generated)
  let orderResult: any;
  if (params.checkoutUrl && params.orderId) {
    orderResult = {
      checkoutUrl: params.checkoutUrl,
      orderId: params.orderId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    };
  } else {
    orderResult = await pillar1_createOrderLink(
      items && items.length > 0
        ? items.map((i: any) => ({ productId: i.productId, quantity: i.quantity }))
        : productId!,
      items && items.length > 0 ? recipient : quantity!,
      items && items.length > 0 ? undefined : recipient,
      deliveryDate || undefined,
      personalMessage || undefined
    );

    if (!orderResult) {
      throw new Error("Failed to create order link via Kapruka MCP");
    }
  }

  // Prepare checkout link structure
  const checkoutLink = {
    productId: items && items.length > 0 ? items[0].productId : productId,
    productTitle: items && items.length > 0 
      ? (items.length === 1 ? items[0].productName : `${items.length} items`)
      : (productTitle || "Kapruka Product"),
    priceLKR: (orderResult.totalLKR || (items && items.length > 0
      ? items.reduce((sum: number, i: any) => sum + ((i.priceLKR || 0) * i.quantity), 0)
      : (priceLKR || 0) * (quantity || 1))) + (deliveryFeeLKR || 0),
    checkoutUrl: orderResult.checkoutUrl,
    expiresAt: orderResult.expiresAt,
