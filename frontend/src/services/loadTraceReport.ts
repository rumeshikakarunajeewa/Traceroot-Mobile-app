import { supabase } from '@/lib/supabase';
import { resolveCultivationPhotoUrl } from '@/services/storage.service';
import { traceQrService } from '@/services/traceQr.service';
import {
  verifyJourneyHashChain,
  HashableActivity,
} from '@/utils/sha256';
import type { JourneyReportData } from '@/utils/traceReport';

export async function loadTraceReport(id: string, userId?: string, ownerOnly = false): Promise<JourneyReportData> {
  const query = supabase.from('harvests').select('*').eq('id', id);
  const approved = !ownerOnly && await traceQrService.getStatus(id).catch(() => 'none') === 'approved';
  if (!approved) {
    if (!userId) throw new Error('This report is not approved for public access.');
    query.eq('farmer_id', userId);
  }
  const { data: harvest, error } = await query.maybeSingle();
  if (error || !harvest || (!approved && harvest.farmer_id !== userId)) {
    throw new Error('Farming journey not found or unavailable.');
  }

  // Fetch only public-safe farmer profile fields
  let farmerName = 'Farmer';
  let farmLocation = harvest.district || harvest.province || 'Sri Lanka';
  if (harvest.farmer_id) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, farm_name, district, province')
      .eq('id', harvest.farmer_id)
      .maybeSingle();
    if (profile) {
      farmerName = profile.farm_name || profile.full_name || farmerName;
      farmLocation = profile.district || profile.province || farmLocation;
    }
  }

  const { data: activitiesData, error: recordsError } = await supabase
    .from('cultivation_records')
    .select('*')
    .eq('harvest_id', harvest.id)
    .order('recorded_at', { ascending: true });
  if (recordsError) throw recordsError;

  const rawActivities = Array.isArray(activitiesData) ? activitiesData : [];
  const activities: HashableActivity[] = await Promise.all(
    rawActivities.map(async (act: any) => {
      const resolvedPhoto = act.photo_url
        ? await resolveCultivationPhotoUrl(act.photo_url)
        : null;
      return {
        ...act,
        crop_id: act.harvest_id,
        title: act.activity_type || act.stage || 'Activity',
        date_iso: act.recorded_at || act.created_at,
        photo_url: resolvedPhoto || act.photo_url || null,
      };
    })
  );
  // Signed display URLs change over time. Verify the stored photo references.
  const verification = verifyJourneyHashChain(activities.map((record, index) => ({
    ...record, photo_url: rawActivities[index].photo_url,
  })));

  return {
    harvestId: harvest.id,
    farmerId: harvest.farmer_id,
    cropName: harvest.crop_name || 'Produce',
    batchCode: harvest.batch_code || `BATCH-${String(harvest.id).slice(0, 8).toUpperCase()}`,
    farmingType: harvest.farming_type || 'Not recorded',
    farmerName,
    farmLocation,
    activities,
    verification,
  };
}
