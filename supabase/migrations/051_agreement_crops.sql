-- Each crop can have a sale allocation and a separate long-term allocation.
-- Existing listings stay sale-only. Existing contracts keep their original terms.
ALTER TABLE public.harvest_listings
  ADD COLUMN IF NOT EXISTS agreement_only BOOLEAN NOT NULL DEFAULT FALSE,
  ALTER COLUMN price_per_unit DROP NOT NULL;
ALTER TABLE public.contracts ALTER COLUMN price_agreed DROP NOT NULL;

DROP INDEX IF EXISTS public.uq_harvest_listings_one_active_per_harvest;
CREATE UNIQUE INDEX uq_harvest_listings_one_active_per_harvest
  ON public.harvest_listings (harvest_id, agreement_only) WHERE is_active;

CREATE OR REPLACE FUNCTION public.validate_harvest_listing()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_harvest_owner UUID;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.agreement_only IS DISTINCT FROM OLD.agreement_only
       OR NEW.farmer_id IS DISTINCT FROM OLD.farmer_id
       OR NEW.harvest_id IS DISTINCT FROM OLD.harvest_id THEN
      RAISE EXCEPTION 'A listing cannot be moved to another farmer, crop or marketplace section.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Ownership: the listed harvest must belong to the listing farmer, and a
  -- signed-in non-admin caller can only write listings for themselves.
  IF TG_OP = 'INSERT' THEN
    SELECT farmer_id INTO v_harvest_owner
    FROM public.harvests
    WHERE id = NEW.harvest_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The crop for this listing was not found.'
        USING ERRCODE = 'P0002';
    END IF;

    IF v_harvest_owner IS DISTINCT FROM NEW.farmer_id THEN
      RAISE EXCEPTION 'You can only publish your own crops.'
        USING ERRCODE = '42501';
    END IF;

    IF v_actor IS NOT NULL AND v_actor <> NEW.farmer_id AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'You can only publish listings for your own account.'
        USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.profiles WHERE id = NEW.farmer_id AND role = 'farmer'
    ) THEN
      RAISE EXCEPTION 'Only farmer accounts can publish to the marketplace.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Field validation (only when a value is set or changed, so the order RPC's
  -- stock decrement never trips over legacy rows)
  IF TG_OP = 'INSERT' OR NEW.title IS DISTINCT FROM OLD.title THEN
    NEW.title := btrim(NEW.title);
    IF char_length(NEW.title) < 2 OR char_length(NEW.title) > 80 THEN
      RAISE EXCEPTION 'Listing title must be 2-80 characters.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' OR NEW.description IS DISTINCT FROM OLD.description THEN
    NEW.description := NULLIF(btrim(COALESCE(NEW.description, '')), '');
    IF NEW.description IS NOT NULL AND char_length(NEW.description) > 500 THEN
      RAISE EXCEPTION 'Listing description must be 500 characters or fewer.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF NEW.agreement_only THEN
    NEW.price_per_unit := NULL;
  ELSIF TG_OP = 'INSERT' OR NEW.price_per_unit IS DISTINCT FROM OLD.price_per_unit THEN
    IF NEW.price_per_unit IS NULL OR NEW.price_per_unit <= 0 OR NEW.price_per_unit > 1000000 THEN
      RAISE EXCEPTION 'Price must be between 0.01 and 1,000,000 LKR.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' OR NEW.unit IS DISTINCT FROM OLD.unit THEN
    NEW.unit := lower(btrim(COALESCE(NEW.unit, 'kg')));
    IF NEW.unit NOT IN ('kg', 'g', 'piece', 'bunch', 'box') THEN
      RAISE EXCEPTION 'Unit must be one of kg, g, piece, bunch or box.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF NEW.available_qty IS NULL OR NEW.available_qty < 0 OR NEW.available_qty > 1000000 THEN
    RAISE EXCEPTION 'Available quantity must be between 0 and 1,000,000.'
      USING ERRCODE = '22023';
  END IF;

  -- A sold-out listing cannot be live
  IF NEW.available_qty = 0 THEN
    NEW.is_active := FALSE;
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_agreement_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_listing RECORD;
BEGIN
  -- Legacy contract rows (no listing) keep their old behaviour.
  IF NEW.listing_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_actor IS NOT NULL AND v_actor <> NEW.buyer_id THEN
    RAISE EXCEPTION 'You can only request agreements for your own account.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.buyer_id AND role = 'buyer') THEN
    RAISE EXCEPTION 'Only buyer accounts can request agreements.'
      USING ERRCODE = '42501';
  END IF;

  SELECT l.agreement_only, l.id, l.farmer_id, l.harvest_id, l.title, l.unit, l.available_qty, l.is_active,
         h.crop_name, h.farming_type
    INTO v_listing
  FROM public.harvest_listings l
  LEFT JOIN public.harvests h ON h.id = l.harvest_id
  WHERE l.id = NEW.listing_id FOR SHARE OF l;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This listing is no longer available.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT COALESCE(v_listing.is_active, FALSE) THEN
    RAISE EXCEPTION 'This listing is not live right now.' USING ERRCODE = '22023';
  END IF;

  IF NEW.quantity IS NULL OR NEW.quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be more than 0.' USING ERRCODE = '22023';
  END IF;

  IF NEW.quantity > COALESCE(v_listing.available_qty, 0) THEN
    RAISE EXCEPTION 'Only % % is available for this listing.',
      v_listing.available_qty, COALESCE(v_listing.unit, 'kg')
      USING ERRCODE = '22023';
  END IF;

  IF NOT v_listing.agreement_only THEN
    RAISE EXCEPTION 'This farmer has not offered this listing for agreements.' USING ERRCODE = '22023';
  END IF;
  NEW.price_agreed := NULL;

  IF NEW.delivery_date IS NULL OR NEW.delivery_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Choose a delivery date from today onwards.' USING ERRCODE = '22023';
  END IF;

  IF v_listing.farmer_id = NEW.buyer_id THEN
    RAISE EXCEPTION 'You cannot make an agreement with yourself.' USING ERRCODE = '22023';
  END IF;

  -- Derive the farmer side from the listing so it cannot be spoofed.
  NEW.farmer_id := v_listing.farmer_id;
  NEW.harvest_id := v_listing.harvest_id;
  NEW.crop_required := COALESCE(NULLIF(trim(v_listing.crop_name), ''), v_listing.title);
  NEW.unit := COALESCE(v_listing.unit, 'kg');
  NEW.farming_type := CASE
    WHEN v_listing.farming_type IN ('greenhouse', 'open_field') THEN v_listing.farming_type
    ELSE 'any'
  END;
  NEW.status := 'pending';
  NEW.buyer_note := NULLIF(left(trim(COALESCE(NEW.buyer_note, '')), 500), '');
  NEW.delivery_location := NULLIF(left(trim(COALESCE(NEW.delivery_location, '')), 200), '');
  NEW.farmer_note := NULL;
  NEW.accepted_at := NULL;
  NEW.delivered_at := NULL;
  NEW.completed_at := NULL;
  NEW.cancelled_at := NULL;
  NEW.cancelled_by := NULL;
  NEW.created_at := NOW();
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.place_buyer_order(
  p_buyer_id UUID,
  p_crop_id UUID DEFAULT NULL,
  p_quantity DECIMAL DEFAULT 1.0,
  p_unit TEXT DEFAULT 'kg',
  p_unit_price DECIMAL DEFAULT 0.0,
  p_listing_id UUID DEFAULT NULL,
  p_farmer_id UUID DEFAULT NULL,
  p_buyer_notes TEXT DEFAULT NULL,
  p_deadline TEXT DEFAULT NULL,
  p_linked_batch TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id UUID;
  v_farmer_id UUID;
  v_crop_name TEXT;
  v_listing_harvest_id UUID;
  v_listing_price DECIMAL(10,2);
  v_listing_unit TEXT;
  v_available_qty DECIMAL(10,2);
  v_is_active BOOLEAN;
  v_final_price DECIMAL(10,2);
  v_final_unit TEXT;
  v_seq_val BIGINT;
  v_order_id TEXT;
  v_invoice_num TEXT;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  -- 1. AUTHENTICATE CALLER & AUTHORIZATION CHECK
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    IF p_buyer_id IS NULL THEN
      RAISE EXCEPTION 'Authentication required: buyer ID must be provided';
    END IF;
  ELSE
    -- If caller has an active JWT session, prevent spoofing another user unless admin
    IF p_buyer_id IS NULL THEN
      p_buyer_id := v_caller_id;
    ELSIF p_buyer_id <> v_caller_id THEN
      IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_caller_id AND role = 'admin') THEN
        RAISE EXCEPTION 'Unauthorized: You can only place orders for your own account';
      END IF;
    END IF;
  END IF;

  -- Verify buyer profile exists
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_buyer_id) THEN
    RAISE EXCEPTION 'Buyer profile % not found', p_buyer_id;
  END IF;

  -- 2. VALIDATE QUANTITY
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Order quantity must be greater than zero';
  END IF;

  -- 3. PREVENT DUPLICATE SUBMISSIONS (Double-tap within 5 seconds)
  IF EXISTS (
    SELECT 1 FROM public.orders
    WHERE buyer_id = p_buyer_id
      AND (
        (p_crop_id IS NOT NULL AND crop_id = p_crop_id)
        OR (p_linked_batch IS NOT NULL AND linked_crop_batch = p_linked_batch)
      )
      AND quantity = p_quantity
      AND status = 'new'
      AND created_at > (v_now - INTERVAL '5 seconds')
  ) THEN
    RAISE EXCEPTION 'Duplicate order detected. Please wait a moment before submitting again.';
  END IF;

  -- 4. PROCESS LISTING & INVENTORY LOCKING (FOR UPDATE)
  IF p_listing_id IS NOT NULL THEN
    SELECT
      available_qty,
      farmer_id,
      harvest_id,
      price_per_unit,
      unit,
      is_active
    INTO
      v_available_qty,
      v_farmer_id,
      v_listing_harvest_id,
      v_listing_price,
      v_listing_unit,
      v_is_active
    FROM public.harvest_listings
    WHERE id = p_listing_id AND NOT agreement_only
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Listing % not found', p_listing_id;
    END IF;

    IF NOT v_is_active THEN
      RAISE EXCEPTION 'This produce listing is no longer active';
    END IF;

    IF v_available_qty < p_quantity THEN
      RAISE EXCEPTION 'Insufficient stock: only % % available', v_available_qty, COALESCE(v_listing_unit, 'kg');
    END IF;

    -- Decrement inventory atomically
    UPDATE public.harvest_listings
    SET
      available_qty = available_qty - p_quantity,
      is_active = CASE WHEN (available_qty - p_quantity) > 0 THEN TRUE ELSE FALSE END
    WHERE id = p_listing_id;

    -- Inherit crop_id, unit, and authoritative price from listing
    IF p_crop_id IS NULL THEN
      p_crop_id := v_listing_harvest_id;
    END IF;
  ELSE
    v_farmer_id := p_farmer_id;
  END IF;

  -- 5. RESOLVE HARVEST & CROP DETAILS
  IF p_crop_id IS NOT NULL THEN
    SELECT farmer_id, crop_name
    INTO v_farmer_id, v_crop_name
    FROM public.harvests
    WHERE id = p_crop_id;
  END IF;

  -- Fallback farmer if still not resolved
  IF v_farmer_id IS NULL THEN
    v_farmer_id := p_farmer_id;
  END IF;

  -- Prevent self-ordering
  IF v_farmer_id IS NOT NULL AND v_farmer_id = p_buyer_id THEN
    RAISE EXCEPTION 'Farmers cannot place orders on their own listings';
  END IF;

  -- Verify farmer profile exists if resolved
  IF v_farmer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_farmer_id) THEN
    RAISE EXCEPTION 'Farmer profile % not found', v_farmer_id;
  END IF;

  -- Determine final authoritative unit price and unit
  v_final_price := COALESCE(v_listing_price, p_unit_price, 0.0);
  IF v_final_price < 0 THEN
    RAISE EXCEPTION 'Unit price cannot be negative';
  END IF;

  v_final_unit := COALESCE(v_listing_unit, p_unit, 'kg');

  -- 6. GENERATE SEQUENTIAL ORDER ID & INVOICE NUMBER
  v_seq_val := nextval('trace_id_seq');
  v_order_id := 'ORD-' || LPAD(v_seq_val::TEXT, 4, '0');
  v_invoice_num := 'INV-' || to_char(v_now, 'YYYY') || '-' || LPAD(v_seq_val::TEXT, 4, '0');

  -- 7. INSERT INTO ORDERS TABLE
  INSERT INTO public.orders (
    id,
    farmer_id,
    buyer_id,
    crop_id,
    quantity,
    unit,
    unit_price,
    status,
    status_timestamps,
    buyer_notes,
    deadline,
    linked_crop_batch,
    invoice_number,
    created_at,
    updated_at
  ) VALUES (
    v_order_id,
    v_farmer_id,
    p_buyer_id,
    p_crop_id,
    p_quantity,
    v_final_unit,
    v_final_price,
    'new',
    jsonb_build_object('placed', v_now),
    p_buyer_notes,
    COALESCE(p_deadline, 'Within 7 business days'),
    COALESCE(p_linked_batch, COALESCE(v_crop_name, 'Produce') || ' Batch'),
    v_invoice_num,
    v_now,
    v_now
  );

  -- 8. INSERT INTO ORDER_ITEMS TABLE
  INSERT INTO public.order_items (
    order_id,
    item_name,
    quantity,
    unit,
    unit_price
  ) VALUES (
    v_order_id,
    COALESCE(v_crop_name, 'Produce Order'),
    p_quantity,
    v_final_unit,
    v_final_price
  );

  -- 9. RETURN CREATED ORDER DETAILS
  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'invoice_number', v_invoice_num,
    'farmer_id', v_farmer_id,
    'buyer_id', p_buyer_id,
    'quantity', p_quantity,
    'unit', v_final_unit,
    'unit_price', v_final_price,
    'total_price', (p_quantity * v_final_price),
    'status', 'new'
  );
END;
$$;
