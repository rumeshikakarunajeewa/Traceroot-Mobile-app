import { supabase } from '../lib/supabase';
import { uniqueChannelName } from '../lib/realtimeChannelName';
import { authService } from './auth.service';

export type RatableRole = 'farmer' | 'buyer' | 'supplier';
export type RatingContextType = 'buyer_order' | 'supplier_order' | 'buyback_agreement' | 'direct';

export interface UserRatingItem {
  id: string;
  reviewerId: string;
  reviewerName: string;
  reviewerRole: RatableRole;
  reviewerAvatarUrl?: string | null;
  targetUserId: string;
  targetRole: RatableRole;
  rating: number;
  reviewText: string;
  contextType?: RatingContextType | null;
  contextId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserRatingSummary {
  averageRating: number;
  totalRatings: number;
  reviews: UserRatingItem[];
}

export interface SubmitUserRatingInput {
  targetUserId: string;
  targetRole: RatableRole;
  rating: number;
  reviewText?: string;
  contextType?: RatingContextType;
  contextId?: string;
}

/**
 * Pure rating score calculation helper:
 * Returns 0 when no ratings exist; otherwise arithmetic mean rounded to 1 decimal place.
 */
export function calculateAverageRating(values: number[]): number {
  const validValues = values.filter((v) => typeof v === 'number' && !isNaN(v) && v >= 1 && v <= 5);
  if (validValues.length === 0) {
    return 0;
  }
  const total = validValues.reduce((sum, score) => sum + score, 0);
  return Math.round((total / validValues.length) * 10) / 10;
}

/**
 * Formats rating for display across profile cards (`0` when unrated, `4.5` when rated).
 */
export function formatRatingScore(rating?: number | null): string {
  const numeric = typeof rating === 'number' && !isNaN(rating) ? rating : 0;
  if (numeric <= 0) {
    return '0';
  }
  return Number.isInteger(numeric) ? `${numeric}.0` : numeric.toFixed(1);
}

class RatingsService {
  /**
   * Fetches all reviews targeting a user and computes their live average rating & count.
   */
  async getUserRatingSummary(targetUserId: string): Promise<UserRatingSummary> {
    if (!targetUserId || targetUserId.trim() === '') {
      return { averageRating: 0, totalRatings: 0, reviews: [] };
    }

    try {
      const { data, error } = await supabase
        .from('user_ratings')
        .select(
          `
          id,
          reviewer_id,
          target_user_id,
          reviewer_role,
          target_role,
          rating,
          review_text,
          context_type,
          context_id,
          created_at,
          updated_at,
          reviewer:profiles!user_ratings_reviewer_id_fkey (
            full_name,
            avatar_url,
            role
          )
        `
        )
        .eq('target_user_id', targetUserId)
        .order('updated_at', { ascending: false });

      if (error) {
        console.warn('[RatingsService] Error fetching user ratings:', error.message);
        return { averageRating: 0, totalRatings: 0, reviews: [] };
      }

      const rows = Array.isArray(data) ? data : [];
      const reviews: UserRatingItem[] = rows.map((row: any) => {
        const reviewerProfile = Array.isArray(row.reviewer) ? row.reviewer[0] : row.reviewer;
        return {
          id: row.id,
          reviewerId: row.reviewer_id,
          reviewerName: reviewerProfile?.full_name?.trim() || 'TraceRoot User',
          reviewerRole: (row.reviewer_role || reviewerProfile?.role || 'farmer') as RatableRole,
          reviewerAvatarUrl: reviewerProfile?.avatar_url || null,
          targetUserId: row.target_user_id,
          targetRole: row.target_role as RatableRole,
          rating: Number(row.rating),
          reviewText: row.review_text || '',
          contextType: row.context_type || null,
          contextId: row.context_id || null,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        };
      });

      const averageRating = calculateAverageRating(reviews.map((r) => r.rating));

      return {
        averageRating,
        totalRatings: reviews.length,
        reviews,
      };
    } catch (err: any) {
      console.warn('[RatingsService] Exception fetching user ratings:', err?.message || err);
      return { averageRating: 0, totalRatings: 0, reviews: [] };
    }
  }

  /**
   * Fetches the current signed-in user's existing rating for a counterparty (if any).
   */
  async getMyRatingForUser(
    reviewerId: string,
    targetUserId: string
  ): Promise<{ rating: number; reviewText: string } | null> {
    if (!reviewerId || !targetUserId) return null;

    try {
      const { data, error } = await supabase
        .from('user_ratings')
        .select('rating, review_text')
        .eq('reviewer_id', reviewerId)
        .eq('target_user_id', targetUserId)
        .maybeSingle();

      if (error || !data) return null;

      return {
        rating: Number(data.rating),
        reviewText: data.review_text || '',
      };
    } catch {
      return null;
    }
  }

  /**
   * Submits or updates a 1-5 star rating and recalculates the target user's average score.
   */
  async submitUserRating(input: SubmitUserRatingInput): Promise<{
    success: boolean;
    averageRating: number;
    totalRatings: number;
    error: string | null;
  }> {
    try {
      const starScore = Math.round(Number(input.rating));
      if (isNaN(starScore) || starScore < 1 || starScore > 5) {
        return {
          success: false,
          averageRating: 0,
          totalRatings: 0,
          error: 'Please select a star rating between 1 and 5.',
        };
      }

      const session = await authService.getSession();
      const reviewerId = session?.user?.id;
      if (!reviewerId) {
        return {
          success: false,
          averageRating: 0,
          totalRatings: 0,
          error: 'Please sign in to submit a rating.',
        };
      }

      if (reviewerId === input.targetUserId) {
        return {
          success: false,
          averageRating: 0,
          totalRatings: 0,
          error: 'You cannot rate your own account.',
        };
      }

      const profile = await authService.getProfile(reviewerId);
      const rawRole = profile?.role || session.user?.user_metadata?.role || 'farmer';
      const reviewerRole: RatableRole =
        rawRole === 'buyer' || rawRole === 'supplier' ? rawRole : 'farmer';

      const payload = {
        reviewer_id: reviewerId,
        target_user_id: input.targetUserId,
        reviewer_role: reviewerRole,
        target_role: input.targetRole,
        rating: starScore,
        review_text: (input.reviewText || '').trim(),
        context_type: input.contextType || 'direct',
        context_id: input.contextId || null,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('user_ratings')
        .upsert(payload, { onConflict: 'reviewer_id,target_user_id' });

      if (error) {
        console.warn('[RatingsService] Error submitting rating:', error.message);
        return {
          success: false,
          averageRating: 0,
          totalRatings: 0,
          error: error.message || 'Unable to submit rating.',
        };
      }

      const refreshedSummary = await this.getUserRatingSummary(input.targetUserId);

      return {
        success: true,
        averageRating: refreshedSummary.averageRating,
        totalRatings: refreshedSummary.totalRatings,
        error: null,
      };
    } catch (err: any) {
      return {
        success: false,
        averageRating: 0,
        totalRatings: 0,
        error: err?.message || 'An unexpected error occurred while submitting rating.',
      };
    }
  }

  /**
   * Subscribes to live rating updates targeting a specific user.
   */
  subscribeToUserRatings(targetUserId: string, onUpdate: () => void): () => void {
    if (!targetUserId) return () => {};

    const channel = supabase
      .channel(uniqueChannelName(`user-ratings-${targetUserId}`))
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_ratings',
          filter: `target_user_id=eq.${targetUserId}`,
        },
        () => {
          onUpdate();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }
}

export const ratingsService = new RatingsService();
