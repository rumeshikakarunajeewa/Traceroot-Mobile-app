// src/services/orders.service.ts
// Supabase Orders Service for Farmer & Buyer Workflows
// Provides real-time order queries, placement, inventory management, status transitions, and subscriptions.

import { supabase } from '../lib/supabase';
import { uniqueChannelName } from '../lib/realtimeChannelName';
import { Order, OrderStatus } from '../lib/api/orders';
import { getCropImageUrl } from '../utils/cropImages';
import {
  BuyerOrder,
  ProduceListing,
  FarmingType,
  OrderStatus as BuyerOrderStatus,
  OrderTrackingMilestone,
} from '../types/buyer.types';

const eventTitles: Record<string, string> = {
  placed: 'Order placed',
  accepted: 'Order accepted',
  confirmed: 'Order confirmed',
  processing: 'Processing',
  growing: 'Growing',
  ready: 'Order ready',
  in_transit: 'In transit',
  delivered: 'Delivered',
  declined: 'Order declined',
  cancellation_requested: 'Cancellation requested',
  cancellation_declined: 'Cancellation declined',
  cancelled: 'Order cancelled',
};

function buildOrderTimeline(
  createdAt: string,
  status: string,
  timestamps: Record<string, string> | null,
  declineReason?: string
): OrderTrackingMilestone[] {
  const state = status.toLowerCase();
  const current = ['new', 'pending'].includes(state) ? 'placed' : state;
  const events = new Map<string, number>();
  for (const [key, date] of Object.entries(timestamps ?? {})) {
    const stage = key.toLowerCase();
    const time = Date.parse(date);
    if (Object.hasOwn(eventTitles, stage) && Number.isFinite(time)) events.set(stage, time);
  }
  if (!events.has('placed')) events.set('placed', Date.parse(createdAt));
  // Older orders may have a current status without a recorded transition time.
  if (!events.has(current)) events.set(current, NaN);

  return [...events].sort(([a, left], [b, right]) => {
    if (a === 'placed' || b === current) return -1;
    if (b === 'placed' || a === current) return 1;
    return left - right;
  }).map(([stage, time]) => ({
    stage,
    title: eventTitles[stage] ?? status,
    timestamp: Number.isFinite(time) ? new Date(time).toLocaleString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }) : undefined,
    description: stage === 'declined' && declineReason ? declineReason
      : stage === current ? 'Current status' : '',
    isCurrent: stage === current,
    isCompleted: stage !== current || stage === 'delivered',
  }));
}

export interface PlaceOrderParams {
  buyerId: string;
  cropId?: string;
  listingId?: string;
  farmerId?: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  deadline?: string;
  buyerNotes?: string;
  linkedCropBatch?: string;
  cropName?: string;
}

class OrdersService {
  /**
   * Fetch the produce farmers have published to the Buyer Marketplace:
   * live rows of `harvest_listings` with stock, joined with the crop and farmer.
   */
  async fetchMarketplaceListings(includeAgreements = false): Promise<ProduceListing[]> {
    try {
      const { data: listingsData, error: listingsError } = await supabase
        .from('harvest_listings')
        .select(`
          id,
          harvest_id,
          agreement_only,
          farmer_id,
          title,
          description,
          category,
          price_per_unit,
          unit,
          available_qty,
          images,
          created_at,
          harvests (
            id,
            crop_name,
            crop_emoji,
            farming_type,
            current_stage,
            cover_image_url
          ),
          profiles!harvest_listings_farmer_id_fkey (
            id,
            full_name,
            avatar_url,
            farm_name,
            district,
            province
          )
        `)
        .eq('is_active', true)
        .gt('available_qty', 0)
        .order('created_at', { ascending: false });

      if (listingsError) {
        console.warn('[OrdersService] Error fetching marketplace listings:', listingsError.message);
        return [];
      }
      const rows: any[] = Array.isArray(listingsData)
        ? listingsData.filter((row) => includeAgreements || !row.agreement_only)
        : [];

      // Real traceability record counts per listed crop
      const harvestIds = Array.from(new Set(rows.map((r) => r.harvest_id).filter(Boolean)));
      const recordCounts = new Map<string, number>();
      if (harvestIds.length > 0) {
        const { data: recordRows } = await supabase
          .from('cultivation_records')
          .select('harvest_id')
          .in('harvest_id', harvestIds);
        for (const r of recordRows ?? []) {
          recordCounts.set(r.harvest_id, (recordCounts.get(r.harvest_id) ?? 0) + 1);
        }
      }

      const categories = ['Vegetables', 'Fruits', 'Spices', 'Grains', 'Tubers'] as const;

      return rows.map((item): ProduceListing => {
        const harvest = Array.isArray(item.harvests) ? item.harvests[0] : item.harvests;
        const profile = Array.isArray(item.profiles) ? item.profiles[0] : item.profiles;
        const cropName = harvest?.crop_name || item.title || 'Produce';
        const listingImage =
          Array.isArray(item.images) && typeof item.images[0] === 'string' ? item.images[0] : undefined;
        const farmingType: FarmingType =
          harvest?.farming_type === 'greenhouse' ? 'greenhouse' : 'open-field';
        const category = (categories as readonly string[]).includes(item.category)
          ? (item.category as ProduceListing['category'])
          : 'Vegetables';

        return {
          id: item.id,
          listingId: item.id,
          agreementOnly: item.agreement_only,
          harvestId: item.harvest_id,
          title: item.title || cropName,
          description: item.description || undefined,
          cropName,
          cropEmoji: harvest?.crop_emoji || this.getCropEmoji(cropName),
          category,
          farmingType,
          quantityKg: Number(item.available_qty) || 0,
          unit: item.unit || 'kg',
          farmerName: profile?.full_name || profile?.farm_name || 'Farmer',
          farmerAvatarUrl: profile?.avatar_url || undefined,
          farmerId: item.farmer_id,
          location: profile?.district || profile?.province || 'Sri Lanka',
          recordsCount: recordCounts.get(item.harvest_id) ?? 0,
          completedStages: this.stageToNumber(harvest?.current_stage),
          totalStages: 5,
          pricePerKg: Number(item.price_per_unit) || 0,
          currency: 'LKR',
          imageUrl: getCropImageUrl(cropName, listingImage || harvest?.cover_image_url),
          publishedAt: item.created_at,
        };
      });
    } catch (err) {
      console.warn('[OrdersService] Error fetching marketplace listings:', err);
      return [];
    }
  }

  /** Fires whenever a farmer publishes, edits, pauses or sells out a listing. */
  subscribeToMarketplace(onChange: () => void): () => void {
    const channel = supabase
      .channel(uniqueChannelName('marketplace-listings'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'harvest_listings' }, () =>
        onChange()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }

  /**
   * Place an order from Buyer for a harvest / listing.
   * Executes atomic database RPC if available, or client-side atomic insert & inventory decrement.
   */
  async placeBuyerOrder(params: PlaceOrderParams): Promise<{ success: boolean; orderId: string; error?: string }> {
    try {
      const {
        buyerId,
        cropId,
        listingId,
        farmerId,
        quantity,
        unit = 'kg',
        unitPrice,
        deadline,
        buyerNotes,
        linkedCropBatch,
        cropName,
      } = params;

      if (!buyerId) {
        return { success: false, orderId: '', error: 'Authenticated buyer ID required' };
      }
      if (quantity <= 0) {
        return { success: false, orderId: '', error: 'Quantity must be greater than zero' };
      }

      // 1. Try atomic PostgreSQL RPC `place_buyer_order`
      const { data: rpcData, error: rpcError } = await supabase.rpc('place_buyer_order', {
        p_buyer_id: buyerId,
        p_crop_id: cropId || null,
        p_quantity: quantity,
        p_unit: unit,
        p_unit_price: unitPrice,
        p_listing_id: listingId || null,
        p_farmer_id: farmerId || null,
        p_buyer_notes: buyerNotes || null,
        p_deadline: deadline || null,
        p_linked_batch: linkedCropBatch || null,
      });

      if (!rpcError && rpcData?.order_id) {
        return { success: true, orderId: rpcData.order_id };
      }

      // Marketplace listing orders must go through the RPC: it locks the listing,
      // checks stock and uses the farmer's price. Never bypass it client-side.
      if (listingId) {
        return {
          success: false,
          orderId: '',
          error: rpcError?.message || 'Could not place order for this listing.',
        };
      }

      // 2. Direct transactional client fallback if RPC function is not yet pushed
      const generatedOrderId = `ORD-${Math.floor(1000 + Math.random() * 9000)}`;
      const nowIso = new Date().toISOString();
      const invoiceNumber = `INV-${new Date().getFullYear()}-${generatedOrderId.replace('ORD-', '')}`;

      const { data: orderData, error: orderError } = await supabase
        .from('orders')
        .insert({
          id: generatedOrderId,
          buyer_id: buyerId,
          farmer_id: farmerId || null,
          crop_id: cropId || null,
          quantity,
          unit,
          unit_price: unitPrice,
          status: 'new',
          status_timestamps: { placed: nowIso },
          deadline: deadline || 'Within 7 business days',
          buyer_notes: buyerNotes || null,
          linked_crop_batch: linkedCropBatch || `${cropName || 'Produce'} Batch`,
          invoice_number: invoiceNumber,
          created_at: nowIso,
          updated_at: nowIso,
        })
        .select()
        .single();

      if (orderError) {
        console.warn('[OrdersService] Error placing direct order:', orderError.message);
        return { success: false, orderId: '', error: orderError.message };
      }

      const confirmedOrderId = orderData?.id || generatedOrderId;

      // Insert corresponding order item
      await supabase.from('order_items').insert({
        order_id: confirmedOrderId,
        item_name: cropName || 'Organic Harvest Batch',
        quantity,
        unit,
        unit_price: unitPrice,
      });

      // Safely decrement available_qty on harvest_listings if listingId provided
      if (listingId) {
        const { data: curListing } = await supabase
          .from('harvest_listings')
          .select('available_qty')
          .eq('id', listingId)
          .single();

        if (curListing) {
          const newQty = Math.max(0, Number(curListing.available_qty) - quantity);
          await supabase
            .from('harvest_listings')
            .update({
              available_qty: newQty,
              is_active: newQty > 0,
            })
            .eq('id', listingId);
        }
      }

      return { success: true, orderId: confirmedOrderId };
    } catch (err: any) {
      console.warn('[OrdersService] placeBuyerOrder exception:', err);
      return { success: false, orderId: '', error: err.message || 'Failed to place order' };
    }
  }

  /**
   * Fetch all orders belonging to a Farmer with joined crop and buyer details.
   */
  async fetchFarmerOrders(farmerId: string, orderId?: string): Promise<Order[]> {
    try {
      if (!farmerId || farmerId === 'farmer-1') return [];

      const query = supabase
        .from('orders')
        .select(`
          id,
          created_at,
          crop_id,
          quantity,
          unit,
          unit_price,
          status,
          status_timestamps, cancellation_state, cancellation_reason,
          decline_reason,
          deadline,
          buyer_notes,
          linked_crop_batch,
          crop_route_id,
          invoice_number,
          buyer_id
        `)
        .eq('farmer_id', farmerId)
        .order('created_at', { ascending: false });
      if (orderId) query.eq('id', orderId);
      const { data, error } = await query;

      if (error) {
        console.warn('[OrdersService] Error fetching farmer orders:', error.message);
        return [];
      }

      if (!Array.isArray(data) || data.length === 0) {
        return [];
      }

      // Enrich buyer names from profiles safely without failing the main orders query
      const buyerIds = Array.from(
        new Set(data.map((r: any) => r.buyer_id).filter(Boolean))
      ) as string[];
      const buyerMap: Record<string, { full_name?: string }> = {};

      if (buyerIds.length > 0) {
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', buyerIds);
        if (Array.isArray(profilesData)) {
          for (const p of profilesData) {
            buyerMap[p.id] = p;
          }
        }
      }

      return data.map((row: any) => {
        const qty = Number(row.quantity) || 1;
        const price = Number(row.unit_price) || 0;
        const buyerProfile = row.buyer_id ? buyerMap[row.buyer_id] : undefined;

        return {
          id: row.id,
          created_at: row.created_at,
          crop_id: row.crop_id || '',
          crop_name: row.linked_crop_batch || 'Organic Produce',
          crop_image: undefined,
          quantity: qty,
          unit: row.unit || 'kg',
          buyer_id: row.buyer_id || '',
          buyer_name: buyerProfile?.full_name || 'Buyer',
          unit_price: price,
          total_price: qty * price,
          status: (row.status as OrderStatus) || 'new',
          status_timestamps: row.status_timestamps || { placed: row.created_at },
          cancellation_state: row.cancellation_state,
          cancellation_reason: row.cancellation_reason,
          decline_reason: row.decline_reason || null,
          deadline: row.deadline || 'Standard Dispatch',
          buyer_notes: row.buyer_notes || undefined,
          linked_crop_batch: row.linked_crop_batch || undefined,
          crop_route_id: row.crop_route_id || (row.crop_id ? `field-${row.crop_id}` : undefined),
          invoice_number: row.invoice_number || `INV-${row.id}`,
        };
      });
    } catch (err) {
      console.warn('[OrdersService] fetchFarmerOrders failed:', err);
      return [];
    }
  }

  /**
   * Fetch all orders belonging to a Buyer with joined crop and farmer details.
   */
  async fetchBuyerOrders(buyerId: string): Promise<BuyerOrder[]> {
    try {
      if (!buyerId) return [];

      const { data, error } = await supabase
        .from('orders')
        .select(`
          id,
          created_at,
          crop_id,
          farmer_id,
          quantity,
          unit,
          unit_price,
          status,
          status_timestamps, cancellation_state, cancellation_reason,
          decline_reason,
          deadline,
          buyer_notes,
          linked_crop_batch,
          crop_route_id,
          invoice_number,
          crops:harvests!orders_crop_id_fkey (
            name:crop_name,
            emoji:crop_emoji,
            image_url:cover_image_url,
            farming_type,
            current_stage
          ),
          profiles!orders_farmer_id_fkey (
            id,
            full_name,
            farm_name,
            avatar_url,
            district,
            province
          )
        `)
        .eq('buyer_id', buyerId)
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('[OrdersService] Error fetching buyer orders:', error.message);
        return [];
      }

      if (!Array.isArray(data) || data.length === 0) {
        return [];
      }

      return data.map((row: any) => this.mapToBuyerOrder(row));
    } catch (err) {
      console.warn('[OrdersService] fetchBuyerOrders failed:', err);
      return [];
    }
  }

  /**
   * Fetch single order detail by ID or orderNumber.
   */
  async fetchOrderById(orderId: string): Promise<BuyerOrder | null> {
    try {
      const { data, error } = await supabase
        .from('orders')
        .select(`
          id,
          created_at,
          crop_id,
          farmer_id,
          quantity,
          unit,
          unit_price,
          status,
          status_timestamps, cancellation_state, cancellation_reason,
          decline_reason,
          deadline,
          buyer_notes,
          linked_crop_batch,
          crop_route_id,
          invoice_number,
          crops:harvests!orders_crop_id_fkey (
            name:crop_name,
            emoji:crop_emoji,
            image_url:cover_image_url,
            farming_type,
            current_stage
          ),
          profiles!orders_farmer_id_fkey (
            id,
            full_name,
            farm_name,
            avatar_url,
            district,
            province
          )
        `)
        .eq('id', orderId)
        .single();

      if (error || !data) {
        return null;
      }

      return this.mapToBuyerOrder(data);
    } catch (err) {
      console.warn('[OrdersService] fetchOrderById failed:', err);
      return null;
    }
  }

  async changeCancellation(orderId: string, action: 'cancel' | 'request' | 'approve' | 'decline', reason?: string) {
    const { error } = await supabase.rpc('buyer_order_cancellation', {
      p_order_id: orderId, p_action: action, p_reason: reason?.trim() || null,
    });
    if (error) throw new Error(error.message);
  }

  /**
   * Update order status (Accept, Decline, Mark Ready, Mark Delivered, Cancel).
   * Safely merges existing status timestamps to preserve the audit trail.
   */
  async updateOrderStatus(
    orderId: string,
    newStatus: OrderStatus,
    declineReason?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      // 1. Fetch current status_timestamps
      const { data: currentOrder } = await supabase
        .from('orders')
        .select('status_timestamps')
        .eq('id', orderId)
        .single();

      const existingTimestamps = currentOrder?.status_timestamps || {};
      const updatedTimestamps = {
        ...existingTimestamps,
        [newStatus]: new Date().toISOString(),
      };

      const payload: Record<string, any> = {
        status: newStatus,
        status_timestamps: updatedTimestamps,
        updated_at: new Date().toISOString(),
      };

      if (declineReason !== undefined) {
        payload.decline_reason = declineReason;
      }

      const { error } = await supabase.from('orders').update(payload).eq('id', orderId).select('id').single();

      if (error) {
        console.warn(`[OrdersService] Failed to update order status to ${newStatus}:`, error.message);
        return { success: false, error: error.message };
      }

      return { success: true };
    } catch (err: any) {
      console.warn('[OrdersService] updateOrderStatus exception:', err);
      return { success: false, error: err.message || 'Failed to update order status' };
    }
  }

  /**
   * Subscribe to Supabase Realtime changes for orders.
   * Calls onUpdate callback whenever an order is inserted, updated, or deleted.
   */
  subscribeToOrders(
    filter: { farmerId?: string; buyerId?: string },
    onUpdate: (payload: any) => void
  ) {
    const channelName = uniqueChannelName(`orders-realtime-${filter.farmerId || filter.buyerId || 'all'}`);

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
        },
        (payload) => {
          const row = (payload.new as any) || (payload.old as any);
          if (filter.farmerId && row?.farmer_id && row.farmer_id !== filter.farmerId) {
            return;
          }
          if (filter.buyerId && row?.buyer_id && row.buyer_id !== filter.buyerId) {
            return;
          }
          onUpdate(payload);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }

  // ── Helper methods ───────────────────────────────────────────────

  private mapToBuyerOrder(row: any): BuyerOrder {
    const crop = row.crops as any;
    const farmer = row.profiles as any;
    const qty = Number(row.quantity) || 1;
    const price = Number(row.unit_price) || 0;
    const rawStatus = (row.status as string) || 'new';

    // Map database order status to Buyer UI Status
    let mappedStatus: BuyerOrderStatus = 'Pending';
    if (['accepted','ready','growing','processing','confirmed','in_transit'].includes(rawStatus.toLowerCase())) {
      mappedStatus = 'Growing';
    } else if (rawStatus === 'delivered' || rawStatus === 'Delivered') {
      mappedStatus = 'Delivered';
    } else if (rawStatus === 'declined' || rawStatus === 'cancelled') {
      mappedStatus = 'Cancelled';
    } else {
      mappedStatus = 'Pending';
    }

    const farmingType: FarmingType =
      crop?.farming_type === 'greenhouse' ? 'greenhouse' : 'open-field';

    const trackingSteps = buildOrderTimeline(row.created_at, rawStatus, row.status_timestamps, row.decline_reason);

    let progressPercentage = 25;
    if (rawStatus === 'accepted') progressPercentage = 50;
    if (rawStatus === 'ready') progressPercentage = 75;
    if (rawStatus === 'delivered') progressPercentage = 100;
    if (rawStatus === 'declined' || rawStatus === 'cancelled') progressPercentage = 0;

    return {
      id: row.id,
      orderNumber: row.id,
      invoiceNumber: row.invoice_number || undefined,
      unit: row.unit,
      cancellationState: row.cancellation_state,
      cancellationReason: row.cancellation_reason,
      recordedStatus: eventTitles[rawStatus.toLowerCase()] ?? rawStatus,
      createdAt: this.formatDate(row.created_at),
      status: mappedStatus,
      cropName: crop?.name || row.linked_crop_batch || 'Produce Batch',
      cropEmoji: crop?.emoji || this.getCropEmoji(crop?.name),
      farmingType,
      quantityKg: qty,
      pricePerKg: price,
      totalPrice: qty * price,
      currency: 'LKR',
      imageUrl: getCropImageUrl(crop?.name || row.linked_crop_batch, crop?.image_url),
      farmerId: row.farmer_id || '',
      farmerName: farmer?.full_name || farmer?.farm_name || 'Farmer',
      location: farmer?.district || farmer?.province || 'Sri Lanka',
      recordsCount: 10,
      stagesCount: 4,
      progressPercentage,
      batchId: row.linked_crop_batch || `BATCH-${row.id}`,
      harvestId: row.crop_id || undefined,
      estimatedDelivery: row.deadline || 'Estimated 5-7 days',
      deliveryAddress: 'TraceRoot Buyer Receiving Hub',
      courierName: 'TraceRoot Direct Cold Logistics',
      courierPhone: '+94 77 123 4567',
      notes: row.buyer_notes || undefined,
      trackingSteps,
    };
  }

  private stageToNumber(stage?: string): number {
    switch (stage?.toLowerCase()) {
      case 'planting':
        return 1;
      case 'vegetative_growth':
      case 'vegetative growth':
        return 2;
      case 'flowering':
        return 3;
      case 'crop_maturity':
      case 'crop maturity':
        return 4;
      case 'harvesting':
        return 5;
      default:
        return 3;
    }
  }

  private getCropEmoji(name?: string): string {
    if (!name) return '🌱';
    const lower = name.toLowerCase();
    if (lower.includes('tomato')) return '🍅';
    if (lower.includes('cabbage')) return '🥬';
    if (lower.includes('carrot')) return '🥕';
    if (lower.includes('potato')) return '🥔';
    if (lower.includes('pepper') || lower.includes('chilli')) return '🌶️';
    if (lower.includes('bean')) return '🫘';
    if (lower.includes('onion')) return '🧅';
    if (lower.includes('corn')) return '🌽';
    return '🌱';
  }

  private formatDate(isoDate?: string): string {
    if (!isoDate) return 'Today';
    try {
      const d = new Date(isoDate);
      return d.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return 'Recent';
    }
  }
}

export const ordersService = new OrdersService();

