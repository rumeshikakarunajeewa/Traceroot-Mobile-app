// src/services/supplierOrders.service.ts
// Supabase Service for Supplier Orders (Farmer -> Supplier Supply Purchases)

import { supabase } from '../lib/supabase';
import { uniqueChannelName } from '../lib/realtimeChannelName';
import {
  SupplierOrderRequest,
  SupplierOrderStatus,
  SupplierOrderItem,
} from '../types/supplier.types';

// Older orders stored the delivery method alone when the farmer left notes blank.
const deliveryMethods = ['Farm Delivery', 'Supplier Pickup', 'Standard Delivery'];

export function parseSupplierOrderNotes(raw?: string | null) {
  const value = (raw ?? '').split(/(?:^|\r?\n)Cancelled by admin: /, 1)[0].trim();
  const prefix = value.match(/^\[([^\]]+)\]/);
  const label = (prefix?.[1] ?? value).trim().toLowerCase();
  const method = deliveryMethods.find(option => option.toLowerCase() === label);
  const text = method ? value.slice(prefix?.[0].length ?? value.length).trim() : value;
  return { deliveryMethod: method ?? 'Farm Delivery', notes: text || undefined };
}

export interface PlaceSupplierOrderParams {
  farmerId: string;
  supplierId: string;
  items: {
    catalogueItemId?: string;
    title: string;
    quantity: number;
    unit?: string;
    price: number;
    imageUrl?: string;
  }[];
  totalAmount: number;
  deliveryMethod?: string;
  notes?: string;
}

class SupplierOrdersService {
  /**
   * Map UI status to DB status
   */
  toDbStatus(status: SupplierOrderStatus): 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled' {
    switch (status) {
      case 'New':
        return 'pending';
      case 'Packing':
        return 'confirmed';
      case 'Completed':
        return 'delivered';
      case 'Declined':
        return 'cancelled';
      default:
        return 'pending';
    }
  }

  /**
   * Map DB status to UI status & stepper stage
   */
  toUiStatus(dbStatus: string): { status: SupplierOrderStatus; stepperStage: 'Received' | 'Packing' | 'Delivered' } {
    switch (dbStatus?.toLowerCase()) {
      case 'confirmed':
      case 'shipped':
        return { status: 'Packing', stepperStage: 'Packing' };
      case 'delivered':
        return { status: 'Completed', stepperStage: 'Delivered' };
      case 'cancelled':
        return { status: 'Declined', stepperStage: 'Received' };
      case 'pending':
      default:
        return { status: 'New', stepperStage: 'Received' };
    }
  }

  /**
   * Fetch all orders received by a Supplier from Farmers.
   */
  async getSupplierOrders(supplierId?: string): Promise<SupplierOrderRequest[]> {
    try {
      let query = supabase
        .from('supplier_orders')
        .select(`
          id,
          farmer_id,
          supplier_id,
          items,
          total_amount,
          status,
          supplier_deleted_at,
          notes,
          created_at,
          profiles!supplier_orders_farmer_id_fkey (
            id,
            full_name,
            farm_name,
            district,
            province,
            avatar_url
          )
        `)
        .order('created_at', { ascending: false, nullsFirst: false })
        .order('id', { ascending: false });

      if (supplierId) {
        query = query.eq('supplier_id', supplierId);
      }
      query = query.is('supplier_deleted_at', null);

      const { data, error } = await query;

      if (error) {
        console.warn('[SupplierOrdersService] Error fetching orders:', error.message);
        return [];
      }

      if (!Array.isArray(data) || data.length === 0) {
        return [];
      }

      return data.map((row) => this.mapDbRowToOrderRequest(row));
    } catch (err) {
      console.warn('[SupplierOrdersService] getSupplierOrders exception:', err);
      return [];
    }
  }

  /**
   * Fetch a single order by its display ID (e.g. REQ-XXXX) or database UUID.
   */
  async getOrderById(orderId: string): Promise<SupplierOrderRequest | null> {
    try {
      if (!orderId) return null;

      const selectClause = `
        id,
        farmer_id,
        supplier_id,
        items,
        total_amount,
        status,
        notes,
        created_at,
        profiles!supplier_orders_farmer_id_fkey (
          id,
          full_name,
          farm_name,
          district,
          province,
          avatar_url
        )
      `;

      if (orderId.startsWith('REQ-')) {
        const { data, error } = await supabase
          .from('supplier_orders')
          .select(selectClause)
          .is('supplier_deleted_at', null)
          .order('created_at', { ascending: false });

        if (error || !Array.isArray(data)) return null;

        const match = data.find(
          (r) => `REQ-${r.id ? r.id.substring(0, 4).toUpperCase() : '0000'}` === orderId.toUpperCase()
        );
        return match ? this.mapDbRowToOrderRequest(match) : null;
      } else {
        const { data, error } = await supabase
          .from('supplier_orders')
          .select(selectClause)
          .is('supplier_deleted_at', null)
          .eq('id', orderId)
          .single();

        if (error || !data) return null;
        return this.mapDbRowToOrderRequest(data);
      }
    } catch (err) {
      console.warn('[SupplierOrdersService] getOrderById exception:', err);
      return null;
    }
  }

  /**
   * Fetch all supply orders placed by a specific Farmer.
   */
  async getFarmerOrders(farmerId: string, signal?: AbortSignal): Promise<SupplierOrderRequest[]> {
    if (!farmerId) return [];
    const query = supabase
      .from('supplier_orders')
      .select(`
        id,
        resent_order_id,
        farmer_id,
        supplier_id,
        items,
        total_amount,
        status,
        notes,
        created_at,
        profiles!supplier_orders_supplier_id_fkey (
          id,
          phone,
          full_name,
          farm_name,
          district,
          province,
          avatar_url
        )
      `)
      .eq('farmer_id', farmerId)
      .is('farmer_deleted_at', null)
      .order('created_at', { ascending: false });

    const { data, error } = await (signal ? query.abortSignal(signal) : query);
    if (error) throw error;
    return (data ?? []).map((row) => this.mapDbRowToOrderRequest(row));
  }

  async resendDeclinedFarmerOrder(orderId: string, total: number): Promise<string> {
    const { data, error } = await supabase.rpc('resend_declined_farmer_order', {
      p_order_id: orderId,
      p_expected_total: total,
    });
    if (error || !data) {
      throw new Error(error?.code === 'P0001' ? error.message : 'Check your connection and try again.');
    }
    return data;
  }

  async removeDeclinedFarmerOrder(orderId: string): Promise<void> {
    const { error } = await supabase.rpc('remove_declined_farmer_order', {
      p_order_id: orderId,
    });
    if (error) throw error;
  }

  /**
   * Place an order from Farmer to Supplier.
   * Atomically decrements stock in `catalogue_items` and inserts into `supplier_orders`.
   */
  async placeSupplierOrder(params: PlaceSupplierOrderParams): Promise<{ success: boolean; orderId?: string; error?: string }> {
    try {
      const { farmerId, supplierId, items, totalAmount, deliveryMethod, notes } = params;

      if (!farmerId || !supplierId) {
        return { success: false, error: 'Farmer and Supplier IDs required' };
      }
      if (!items || items.length === 0) {
        return { success: false, error: 'Order must contain at least one item' };
      }

      // 1. Verify and decrement inventory for each catalogue item
      for (const it of items) {
        if (it.catalogueItemId) {
          const { data: catItem } = await supabase
            .from('catalogue_items')
            .select('stock_qty, name')
            .eq('id', it.catalogueItemId)
            .single();

          if (catItem) {
            const currentStock = Number(catItem.stock_qty) || 0;
            if (currentStock < it.quantity) {
              return {
                success: false,
                error: `Insufficient stock for ${catItem.name}: only ${currentStock} available`,
              };
            }

            // Deduct stock
            await supabase
              .from('catalogue_items')
              .update({
                stock_qty: Math.max(0, currentStock - it.quantity),
                is_available: currentStock - it.quantity > 0,
              })
              .eq('id', it.catalogueItemId);
          }
        }
      }

      // 2. Format items JSONB array
      const formattedItems = items.map((it) => ({
        title: it.title,
        quantity: `${it.quantity} ${it.unit || 'kg'}`,
        price: it.price,
        imageUrl: it.imageUrl || null,
        catalogueItemId: it.catalogueItemId || null,
      }));

      // 3. Insert order
      const { data: newOrder, error } = await supabase
        .from('supplier_orders')
        .insert({
          farmer_id: farmerId,
          supplier_id: supplierId,
          items: formattedItems,
          total_amount: totalAmount,
          status: 'pending',
          notes: `[${deliveryMethod || 'Standard Delivery'}] ${notes?.trim() ?? ''}`.trimEnd(),
        })
        .select()
        .single();

      if (error || !newOrder) {
        return { success: false, error: error?.message || 'Failed to place order' };
      }

      return { success: true, orderId: newOrder.id };
    } catch (err: any) {
      console.error('[SupplierOrdersService] placeSupplierOrder exception:', err);
      return { success: false, error: err.message || 'Failed to place order' };
    }
  }

  /**
   * Update Supplier order status (Accept & Pack, Mark Delivered, Decline).
   */
  async updateOrderStatus(
    orderId: string,
    newStatus: SupplierOrderStatus
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const dbStatus = this.toDbStatus(newStatus);

      // If declining, restore stock in catalogue_items
      if (newStatus === 'Declined') {
        const { data: existing } = await supabase
          .from('supplier_orders')
          .select('items')
          .eq('id', orderId)
          .single();

        if (existing && Array.isArray(existing.items)) {
          for (const item of existing.items) {
            if (item.catalogueItemId) {
              const qtyNum = parseInt(item.quantity, 10) || 1;
              const { data: catItem } = await supabase
                .from('catalogue_items')
                .select('stock_qty')
                .eq('id', item.catalogueItemId)
                .single();

              if (catItem) {
                await supabase
                  .from('catalogue_items')
                  .update({
                    stock_qty: (Number(catItem.stock_qty) || 0) + qtyNum,
                    is_available: true,
                  })
                  .eq('id', item.catalogueItemId);
              }
            }
          }
        }
      }

      const { error } = await supabase
        .from('supplier_orders')
        .update({ status: dbStatus })
        .eq('id', orderId);

      if (error) {
        return { success: false, error: error.message };
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update order' };
    }
  }

  /**
   * Hide a completed order from the supplier without deleting it or
   * affecting the farmer's order history.
   */
  async removeCompletedOrder(orderId: string): Promise<{ success: boolean; error?: string }> {
    try {
      if (!orderId) return { success: false, error: 'Order ID is required' };

      const { error } = await supabase.rpc('remove_completed_supplier_order', {
        p_order_id: orderId,
      });

      if (error) {
        return { success: false, error: error.message };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to remove order' };
    }
  }

  async getPendingOrderCount(supplierId: string): Promise<number> {
    const { count, error } = await supabase
      .from('supplier_orders')
      .select('id', { count: 'exact', head: true })
      .eq('supplier_id', supplierId)
      .eq('status', 'pending')
      .is('supplier_deleted_at', null);
    if (error) throw error;
    return count ?? 0;
  }

  subscribeToSupplierOrders(
    filter: { supplierId?: string; farmerId?: string },
    onUpdate: (payload: any) => void,
    onConnected?: () => void
  ) {
    const rowFilter = filter.supplierId
      ? `supplier_id=eq.${filter.supplierId}`
      : filter.farmerId ? `farmer_id=eq.${filter.farmerId}` : undefined;
    const channel = supabase
      .channel(uniqueChannelName(`supplier-orders-${filter.supplierId || filter.farmerId || 'all'}`))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'supplier_orders', filter: rowFilter },
        (payload) => {
          onUpdate(payload);
        }
      )
      .subscribe(status => {
        if (status === 'SUBSCRIBED') onConnected?.();
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }

  // ── Helper mapping ──────────────────────────────────────────────

  private mapDbRowToOrderRequest(row: any): SupplierOrderRequest {
    const { status, stepperStage } = this.toUiStatus(row.status);
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;

    let parsedItems: SupplierOrderItem[] = [];
    if (Array.isArray(row.items)) {
      parsedItems = row.items.map((it: any) => {
        let img: any = require('../../assets/images/supplier_fertilizer.jpg');
        if (it.imageUrl) {
          img = typeof it.imageUrl === 'string' ? { uri: it.imageUrl } : it.imageUrl;
        } else if (it.title?.toLowerCase().includes('seed')) {
          img = require('../../assets/images/supplier_tomato_seeds.jpg');
        }
        return {
          title: it.title || 'Agri Item',
          quantity: it.quantity || '1 pack',
          price: Number(it.price) || 0,
          imageUrl: img,
          catalogueItemId: it.catalogueItemId,
        };
      });
    }

    const defaultAvatarUri =
      'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80';
    const avatar: any = { uri: profile?.avatar_url || defaultAvatarUri };

    const shortId = `REQ-${row.id ? row.id.substring(0, 4).toUpperCase() : '0000'}`;

    return {
      id: shortId,
      dbId: row.id,
      resentOrderId: row.resent_order_id ?? undefined,
      farmerName: profile?.full_name || profile?.farm_name || 'Farmer',
      farmerAvatar: avatar,
      supplierName: profile?.farm_name || profile?.full_name || 'Supplier',
      supplierContact: profile?.full_name,
      supplierPhone: profile?.phone,
      supplierLocation: [profile?.district, profile?.province].filter(Boolean).join(', '),
      supplierAvatar: avatar,
      district: profile?.district || profile?.province || 'Sri Lanka',
      timeAgo: this.formatTimeAgo(row.created_at),
      status,
      stepperStage,
      items: parsedItems,
      totalAmount: Number(row.total_amount) || 0,
      ...parseSupplierOrderNotes(row.notes),
      farmerId: row.farmer_id,
      supplierId: row.supplier_id,
      createdAt: row.created_at,
    };
  }

  private formatTimeAgo(isoString?: string): string {
    if (!isoString) return 'Recent';
    try {
      const now = new Date();
      const past = new Date(isoString);
      const diffMs = now.getTime() - past.getTime();
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
      if (diffHours < 1) return 'Just now';
      if (diffHours === 1) return '1 hour ago';
      if (diffHours < 24) return `${diffHours} hours ago`;
      const diffDays = Math.floor(diffHours / 24);
      if (diffDays === 1) return 'Yesterday';
      return `${diffDays} days ago`;
    } catch {
      return 'Recent';
    }
  }
}

export const supplierOrdersService = new SupplierOrdersService();

