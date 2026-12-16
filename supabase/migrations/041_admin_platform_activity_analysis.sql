-- Exact seven-day platform activity counts, grouped by the admin's local day.
CREATE OR REPLACE FUNCTION public.admin_platform_activity_analysis(
  p_timezone TEXT DEFAULT 'UTC'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_timezone TEXT := COALESCE(NULLIF(TRIM(p_timezone), ''), 'UTC');
  v_today DATE;
  v_result JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_platform_activity_analysis: admin role required'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_timezone) THEN
    RAISE EXCEPTION 'admin_platform_activity_analysis: invalid time zone'
      USING ERRCODE = '22023';
  END IF;

  v_today := (NOW() AT TIME ZONE v_timezone)::DATE;

  WITH calendar AS (
    SELECT v_today - day_offset AS activity_date
    FROM generate_series(0, 6) AS offsets(day_offset)
  ),
  daily_counts AS (
    SELECT
      calendar.activity_date,
      COUNT(records.id) AS records,
      COUNT(records.id) FILTER (WHERE COALESCE(records.is_correction, FALSE)) AS corrections
    FROM calendar
    LEFT JOIN public.cultivation_records records
      ON records.recorded_at >= (calendar.activity_date::TIMESTAMP AT TIME ZONE v_timezone)
     AND records.recorded_at < ((calendar.activity_date + 1)::TIMESTAMP AT TIME ZONE v_timezone)
    GROUP BY calendar.activity_date
  )
  SELECT jsonb_build_object(
    'generated_at', NOW(),
    'total_records', COALESCE(SUM(records), 0),
    'daily_records', COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'date', activity_date,
          'records', records,
          'corrections', corrections
        )
        ORDER BY activity_date
      ),
      '[]'::JSONB
    )
  )
  INTO v_result
  FROM daily_counts;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_platform_activity_analysis(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_platform_activity_analysis(TEXT) TO authenticated;
