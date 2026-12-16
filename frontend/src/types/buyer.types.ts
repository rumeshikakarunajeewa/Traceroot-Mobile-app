export type FarmingType = 'greenhouse' | 'open-field';

export interface BuyerProfile {
  id: string;
  fullName: string;
  initials: string;
  isVerified: boolean;
  avatarUrl?: string | null;
  roleTitle?: string;
  role?: string;
  company?: string;
  district?: string;
  province?: string;
  country?: string;
  address?: string;
  coordinates?: string;
  latitude?: number;
  longitude?: number;
  bio?: string;
  ordersCount?: number;
  contractsCount?: number;
  kgSourced?: string;
  trustScore?: number;
  trustScoreLabel?: string;
  trustRating?: string;
  rating?: number;
  ratingCount?: number;
  trustScoreDetail?: string;
  trustDescription?: string;
  phone?: string;
  email?: string;
  businessType?: string;
  registrationId?: string;
  regId?: string;
  heroBackgroundUrl?: string;
}

export interface BuyerStats {
  activeOrders: number;
  contractsCount: number;
  verifiedFarmsCount: number;
}

export interface QuickActionItem {
  id: string;
  title: string;
  iconName: string;
  isActive?: boolean;
  route: string;
}

export interface ProduceListing {
  harvestId?: string;
  id: string;
  cropName: string;
  cropEmoji?: string;
  farmingType: FarmingType;
  quantityKg: number;
  farmerName: string;
  farmerAvatarUrl?: string;
  location: string;
  recordsCount: number;
  completedStages: number;
  totalStages: number;
  pricePerKg: number;
  currency: string;
  imageUrl: string;
  category?: 'Vegetables' | 'Fruits' | 'Spices' | 'Grains' | 'Tubers';
  farmerId?: string;
  isOrganic?: boolean;
  /** harvest_listings.id — pass as listingId when ordering so stock is reserved */
  listingId?: string;
  /** harvests.id of the listed crop, for traceability */
  harvestId?: string;
  title?: string;
  description?: string;
  /** Selling unit; pricePerKg / quantityKg are per this unit */
  unit?: string;
  publishedAt?: string;
}

export interface ActiveContractItem {
  id: string;
  code: string; // e.g. "CF-001"
  cropName: string;
  farmingType?: FarmingType;
  quantityKg: number;
  farmerName: string;
  farmerStatusText?: string; // e.g. "Matching farmers..."
  dueDate: string; // e.g. "Due Dec 2026"
  deliveryMonth?: string; // e.g. "Dec 2026"
  progressPercentage: number; // e.g. 60
  status: 'In Progress' | 'Completed' | 'Pending' | 'Declined' | 'Withdrawn';
  /** Database status: pending | active | fulfilled | rejected | cancelled */
  rawStatus?: 'pending' | 'active' | 'fulfilled' | 'rejected' | 'cancelled';
  coverImageUrl: string;
  notes?: string;
  agreedPrice?: number;
  totalCommitment?: number;
  unit?: string;
  farmerId?: string;
  createdAt?: string;
}

export type OrderStatus =
  | 'Growing'
  | 'Pending'
  | 'Delivered'
  | 'Cancelled'
  | 'processing'
  | 'confirmed'
  | 'in_transit'
  | 'delivered'
  | 'cancelled';

export interface OrderTrackingMilestone {
  stage: string;
  title: string;
  description: string;
  timestamp?: string;
  isCompleted: boolean;
  isCurrent: boolean;
}

export interface BuyerOrder {
  id: string;
  orderNumber: string; // e.g. "ORD-0012"
  createdAt: string;   // e.g. "18 Oct 2026, 09:30 AM"
  status: OrderStatus;
  cropName: string;
  cropEmoji?: string;
  farmingType: FarmingType;
  quantityKg: number;
  pricePerKg: number;
  totalPrice: number;
  currency: string;
  imageUrl: string;
  farmerId: string;
  farmerName: string;
  location: string;
  recordsCount: number;
  stagesCount?: number;
  progressPercentage: number;
  batchId: string;
  /** harvests.id this order was placed against (orders.crop_id); matches the id in the farmer's QR code */
  harvestId?: string;
  estimatedDelivery: string;
  deliveryAddress: string;
  courierName?: string;
  courierPhone?: string;
  notes?: string;
  trackingSteps: OrderTrackingMilestone[];
}

export type MessageCategory = 'Request' | 'Note';
export type MessageStatus = 'New' | 'Replied' | 'Pending';

export interface BuyerMessageThread {
  id: string;
  senderId: string;
  senderName: string;
  partnerRole?: string;
  avatarUrl: string;
  category: MessageCategory;
  status: MessageStatus;
  timestamp: string;
  messageSnippet: string;
  isOnline?: boolean;
  isUnread?: boolean;
  unreadCount?: number;
}

export interface BuyerOrderItem {
  id: string;
  orderNumber: string;
  cropName: string;
  quantityKg: number;
  pricePerKg: number;
  totalPrice: number;
  currency: string;
  farmerName: string;
  location: string;
  status: OrderStatus;
  farmingType: FarmingType;
  deliveryDateEst: string;
  progressPercentage: number;
  completedStages: number;
  totalStages: number;
  lockedRecordsCount: number;
  imageUrl: string;
  harvestId?: string;
}

export type MessageTagType = 'Request' | 'Note';
export type MessageStatusType = 'New' | 'Replied' | 'Pending';

export interface BuyerMessageItem {
  id: string;
  senderId?: string;
  senderName: string;
  partnerRole?: string;
  avatarUrl: string;
  timestamp: string;
  tag: MessageTagType;
  status: MessageStatusType;
  snippet: string;
  isUnread?: boolean;
  unreadCount?: number;
}



