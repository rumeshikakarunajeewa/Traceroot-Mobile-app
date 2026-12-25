import type { OrderTrackingMilestone } from '../types/buyer.types';

export const eventTitles: Record<string, string> = {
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

export function buildOrderTimeline(
  createdAt: string,
  status: string,
  timestamps: Record<string, string> | null,
  declineReason?: string,
  cancellationState?: string | null
): OrderTrackingMilestone[] {
  const state = status.toLowerCase();
  const fulfillment = ['new', 'pending'].includes(state) ? 'placed' : state;
  const events = new Map<string, number>();
  for (const [key, date] of Object.entries(timestamps ?? {})) {
    const stage = key.toLowerCase();
    const time = Date.parse(date);
    if (Object.hasOwn(eventTitles, stage) && Number.isFinite(time)) events.set(stage, time);
  }
  if (!events.has('placed')) events.set('placed', Date.parse(createdAt));
  // A cancellation review updates the timeline without changing fulfillment.
  if (!events.has(fulfillment)) events.set(fulfillment, NaN);
  const review = cancellationState === 'pending' ? 'cancellation_requested'
    : cancellationState === 'declined' ? 'cancellation_declined' : undefined;
  const terminal = ['delivered', 'cancelled', 'declined'].includes(fulfillment);
  const fulfillmentTime = events.get(fulfillment) ?? NaN;
  const reviewTime = review ? events.get(review) ?? NaN : NaN;
  const current = review && !terminal && (cancellationState === 'pending'
    || !Number.isFinite(fulfillmentTime) || reviewTime >= fulfillmentTime)
    ? review : fulfillment;
  if (!events.has(current)) events.set(current, NaN);

  const sequence = Object.keys(eventTitles);
  return [...events].sort(([a, left], [b, right]) => {
    if (a === 'placed' || b === current) return -1;
    if (b === 'placed' || a === current) return 1;
    return left - right || sequence.indexOf(a) - sequence.indexOf(b);
  }).map(([stage, time]) => ({
    stage,
    title: eventTitles[stage] ?? status,
    timestamp: Number.isFinite(time) ? new Date(time).toLocaleString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }) : undefined,
    description: stage === 'declined' && declineReason ? declineReason
      : stage === current ? 'Latest update' : '',
    isCurrent: stage === current,
    isCompleted: stage !== current || stage === 'delivered',
  }));
}
