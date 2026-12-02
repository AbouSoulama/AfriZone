import { supabase } from '../lib/supabase';
import {
  parseSelectedOptions,
  variantGroups,
  type SelectedOptions,
} from '../lib/catalog-config';
import { isServiceCountry, serviceUnavailableMessage } from '../lib/geo-country';
import {
  clearCart,
  estimateItemShipping,
  fetchCartSummary,
  type CartItemRow,
} from './cart';
export type PaymentMethod =
  | 'mobile_money'
  | 'orange_money'
  | 'wave'
  | 'moov_money'
  | 'mtn_money'
  | 'orange_bf'
  | 'moov_bf'
  | 'telecel_bf'
  | 'orange_ml'
  | 'malitel_ml'
  | 'orange_sn'
  | 'orange_gn'
  | 'mtn_gn'
  | 'card_ecobank'
  | 'card';
export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refunded';

export interface CheckoutInput {
  shippingAddress: string;
  shippingCity: string;
  shippingPhone: string;
  /** Code pays livraison SN | BF | ML */
  shippingCountry?: string;
  /** GPS point de livraison client (optionnel mais recommandé) */
  shippingLat?: number | null;
  shippingLng?: number | null;
  notes?: string;
  paymentMethod: PaymentMethod;
  /** Numéro Mobile Money utilisé pour le paiement */
  paymentPhone: string;
  /** Référence transaction retournée par la couche paiement */
  paymentTransactionId?: string;
  /** false = commande créée en attente du webhook CinetPay */
  markPaid?: boolean;
}

export interface OrderItemView {
  id: string;
  productId: string;
  quantity: number;
  price: number;
  total: number;
  productName?: string;
  productImage?: string | null;
  productSlug?: string | null;
  /** Taille / couleur / pointure choisies par le client. */
  selectedOptions: SelectedOptions;
}

export interface OrderView {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  subtotal: number;
  shippingCost: number;
  total: number;
  paymentMethod: string | null;
  paymentStatus: string;
  shippingAddress: string;
  shippingCity: string;
  shippingCountry: string | null;
  shippingPhone: string;
  trackingNumber: string | null;
  notes: string | null;
  createdAt: string;
  vendorId: string | null;
  vendorName?: string | null;
  items: OrderItemView[];
}

function generateClientOrderNumber(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `AZ-${y}${m}${day}-${rand}`;
}

function groupByVendor(items: CartItemRow[]): Map<string, CartItemRow[]> {
  const map = new Map<string, CartItemRow[]>();
  for (const item of items) {
    const key = item.product.vendor?.id;
    if (!key) throw new Error(`Produit « ${item.product.name} » sans vendeur.`);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(item);
  }
  return map;
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  mobile_money: 'Mobile Money',
  orange_money: 'Orange Money',
  wave: 'Wave',
  moov_money: 'Moov Money',
  mtn_money: 'MTN Money',
  orange_bf: 'Orange Money Burkina',
  moov_bf: 'Moov Money Burkina',
  telecel_bf: 'Telecel Money Burkina',
  orange_ml: 'Orange Money Mali',
  malitel_ml: 'Malitel Money',
  orange_sn: 'Orange Money Sénégal',
  orange_gn: 'Orange Money Guinée',
  mtn_gn: 'MTN Mobile Money Guinée',
  card_ecobank: 'Carte Visa / Mastercard (Ecobank)',
  card: 'Carte Visa / Mastercard (Ecobank)',
};

export async function placeOrders(
  userId: string,
  input: CheckoutInput
): Promise<string[]> {
  if (!input.shippingAddress.trim() || !input.shippingCity.trim() || !input.shippingPhone.trim()) {
    throw new Error('Adresse, ville et téléphone sont obligatoires.');
  }
  const isCard =
    input.paymentMethod === 'card_ecobank' || input.paymentMethod === 'card';
  if (!isCard && !input.paymentPhone.trim()) {
    throw new Error('Indiquez le numéro Mobile Money pour payer.');
  }
  if (!isServiceCountry(input.shippingCountry)) {
    throw new Error(serviceUnavailableMessage(input.shippingCountry));
  }

  const cart = await fetchCartSummary(userId);
  if (!cart.items.length) throw new Error('Votre panier est vide.');

  // Le stock est global par produit : on additionne toutes les lignes (tailles / couleurs) du même produit
  const quantityByProduct = new Map<string, number>();
  for (const item of cart.items) {
    quantityByProduct.set(
      item.productId,
      (quantityByProduct.get(item.productId) ?? 0) + item.quantity
    );
  }

  for (const item of cart.items) {
    if (!item.product.isActive) {
      throw new Error(`Le produit « ${item.product.name} » n'est plus disponible.`);
    }
    if ((quantityByProduct.get(item.productId) ?? 0) > item.product.stock) {
      throw new Error(`Stock insuffisant pour « ${item.product.name} ».`);
    }

    // Taille / couleur / pointure obligatoires quand le vendeur en propose
    const missing = variantGroups(item.product.category, item.product.attributes).filter(
      (g) => g.values.length > 1 && !item.selectedOptions[g.label]
    );
    if (missing.length > 0) {
      throw new Error(
        `Choisissez ${missing.map((g) => g.label.toLowerCase()).join(', ')} pour « ${item.product.name} » (retirez-le du panier puis rajoutez-le depuis sa fiche).`
      );
    }
  }

  const groups = groupByVendor(cart.items);
  const createdOrderIds: string[] = [];
  const paid = input.markPaid !== false;
  const methodLabel = PAYMENT_METHOD_LABELS[input.paymentMethod] || 'Mobile Money';
  const phonePart = isCard
    ? 'carte'
    : input.paymentPhone.trim() || '—';
  const paymentNote = `${paid ? 'Payé' : 'Paiement en cours'} via ${methodLabel} (${phonePart})${
    input.paymentTransactionId ? ` · réf. ${input.paymentTransactionId}` : ''
  }`;
  const notesParts = [input.notes?.trim(), paymentNote].filter(Boolean);

  // Remise Club : 1 crédit max par checkout
  let clubDiscountLeft = 0;
  const { data: previewDisc } = await supabase.rpc('preview_club_shipping_discount', {
    p_user_id: userId,
  });
  if (Number(previewDisc) > 0) {
    const { data: consumed } = await supabase.rpc('consume_club_shipping_credit', {
      p_user_id: userId,
    });
    clubDiscountLeft = Math.max(0, Number(consumed ?? 0));
  }

  // Commissions vendeur (Business = 7 %)
  const vendorIds = [...groups.keys()];
  const { data: vendorRows } = await supabase
    .from('vendors')
    .select('id, subscription_commission_pct')
    .in('id', vendorIds);
  const commissionByVendor = new Map<string, number>();
  for (const v of vendorRows || []) {
    const pct =
      v.subscription_commission_pct != null
        ? Number(v.subscription_commission_pct)
        : 0.1;
    commissionByVendor.set(v.id as string, Number.isFinite(pct) ? pct : 0.1);
  }

  for (const [vendorId, items] of groups) {
    const subtotal = items.reduce((s, i) => s + i.product.price * i.quantity, 0);
    let shippingCost = Math.max(...items.map((i) => estimateItemShipping(i.product)));
    if (clubDiscountLeft > 0 && shippingCost > 0) {
      const cut = Math.min(clubDiscountLeft, shippingCost);
      shippingCost -= cut;
      clubDiscountLeft -= cut;
    }
    const total = subtotal + shippingCost;
    const orderNumber = generateClientOrderNumber();
    const rate = commissionByVendor.get(vendorId) ?? 0.1;

    const { data: order, error } = await supabase
      .from('orders')
      .insert({
        order_number: orderNumber,
        user_id: userId,
        vendor_id: vendorId,
        status: paid ? 'confirmed' : 'pending',
        subtotal,
        shipping_cost: shippingCost,
        total,
        payment_method: input.paymentMethod,
        payment_status: paid ? 'paid' : 'pending',
        shipping_address: input.shippingAddress.trim(),
        shipping_city: input.shippingCity.trim(),
        shipping_country: (input.shippingCountry || '').trim().toUpperCase() || null,
        shipping_phone: input.shippingPhone.trim(),
        shipping_lat:
          input.shippingLat != null && Number.isFinite(input.shippingLat)
            ? input.shippingLat
            : null,
        shipping_lng:
          input.shippingLng != null && Number.isFinite(input.shippingLng)
            ? input.shippingLng
            : null,
        notes: notesParts.join(' — ') || null,
      })
      .select('id')
      .single();

    if (error) throw new Error(error.message);

    const orderItems = items.map((i) => {
      const lineTotal = i.product.price * i.quantity;
      const platformFee = Math.round(lineTotal * rate);
      return {
        order_id: order.id,
        product_id: i.productId,
        quantity: i.quantity,
        price: i.product.price,
        total: lineTotal,
        platform_fee: platformFee,
        vendor_net: lineTotal - platformFee,
        selected_options: i.selectedOptions,
      };
    });

    const { error: itemsError } = await supabase.from('order_items').insert(orderItems);
    if (itemsError) throw new Error(itemsError.message);

    createdOrderIds.push(order.id);
  }

  await clearCart(userId);
  return createdOrderIds;
}

export async function fetchMyOrders(userId: string): Promise<OrderView[]> {
  const { data, error } = await supabase
    .from('orders')
    .select(
      `
      *,
      vendors ( shop_name ),
      order_items (
        id, product_id, quantity, price, total, selected_options,
        products ( name, main_image, images, slug )
      )
    `
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => mapOrder(row as Record<string, unknown>));
}

export async function fetchOrderById(
  userId: string,
  orderId: string
): Promise<OrderView | null> {
  const { data, error } = await supabase
    .from('orders')
    .select(
      `
      *,
      vendors ( shop_name ),
      order_items (
        id, product_id, quantity, price, total, selected_options,
        products ( name, main_image, images, slug )
      )
    `
    )
    .eq('id', orderId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;
  return mapOrder(data as Record<string, unknown>);
}

export async function cancelOrder(userId: string, orderId: string): Promise<void> {
  const { data: order, error } = await supabase
    .from('orders')
    .select('id, status')
    .eq('id', orderId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!order) throw new Error('Commande introuvable.');
  if (order.status !== 'pending') {
    throw new Error('Seules les commandes en attente (non payées) peuvent être annulées.');
  }

  const { error: updateError } = await supabase
    .from('orders')
    .update({ status: 'cancelled' })
    .eq('id', orderId)
    .eq('user_id', userId);

  if (updateError) throw new Error(updateError.message);
}

function mapOrder(row: Record<string, unknown>): OrderView {
  const vendor = Array.isArray(row.vendors) ? row.vendors[0] : row.vendors;
  const itemsRaw = (row.order_items as Record<string, unknown>[]) ?? [];

  return {
    id: row.id as string,
    orderNumber: row.order_number as string,
    status: row.status as OrderStatus,
    subtotal: Number(row.subtotal),
    shippingCost: Number(row.shipping_cost ?? 0),
    total: Number(row.total),
    paymentMethod: (row.payment_method as string) ?? null,
    paymentStatus: (row.payment_status as string) || 'pending',
    shippingAddress: row.shipping_address as string,
    shippingCity: row.shipping_city as string,
    shippingCountry: (row.shipping_country as string) ?? null,
    shippingPhone: row.shipping_phone as string,
    trackingNumber: (row.tracking_number as string) ?? null,
    notes: (row.notes as string) ?? null,
    createdAt: row.created_at as string,
    vendorId: (row.vendor_id as string) ?? null,
    vendorName: vendor ? ((vendor as Record<string, unknown>).shop_name as string) : null,
    items: itemsRaw.map((item) => {
      const product = Array.isArray(item.products) ? item.products[0] : item.products;
      const p = product as Record<string, unknown> | null;
      const images = (p?.images as string[]) ?? [];
      return {
        id: item.id as string,
        productId: item.product_id as string,
        quantity: Number(item.quantity),
        price: Number(item.price),
        total: Number(item.total),
        productName: (p?.name as string) || 'Produit',
        productImage: (p?.main_image as string) || images[0] || null,
        productSlug: (p?.slug as string) || null,
        selectedOptions: parseSelectedOptions(item.selected_options),
      };
    }),
  };
}

export { mapOrder };

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'En attente',
  confirmed: 'Confirmée',
  processing: 'Préparation',
  shipped: 'En livraison',
  delivered: 'Livrée',
  cancelled: 'Annulée',
  refunded: 'Remboursée',
};

export const ORDER_TIMELINE: OrderStatus[] = [
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
];
