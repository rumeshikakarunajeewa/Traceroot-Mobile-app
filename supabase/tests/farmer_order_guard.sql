-- Exercise the deployed trigger on synthetic orders only.
BEGIN;
CREATE TEMP TABLE test_farmer_orders (
  id int, farmer_id uuid, status text, cancellation_state text,
  quantity numeric, unit_price numeric,
  total_price numeric GENERATED ALWAYS AS (quantity * unit_price) STORED
);
INSERT INTO test_farmer_orders
SELECT i, '00000000-0000-4000-8000-000000000001'::uuid,
       CASE WHEN i = 3 THEN 'accepted' ELSE 'new' END,
       CASE WHEN i = 3 THEN 'pending' END, 2, 100
FROM generate_series(1,4) i;
CREATE TRIGGER guard_test BEFORE UPDATE ON test_farmer_orders
FOR EACH ROW EXECUTE FUNCTION public.guard_order_changes();
GRANT SELECT, UPDATE ON test_farmer_orders TO authenticated;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
DECLARE statement text;
BEGIN
  UPDATE test_farmer_orders SET status='accepted' WHERE id=1;
  UPDATE test_farmer_orders SET status='ready' WHERE id=1;
  UPDATE test_farmer_orders SET status='delivered' WHERE id=1;
  UPDATE test_farmer_orders SET status='declined' WHERE id=2;
  IF (SELECT count(*) FROM test_farmer_orders WHERE status IN ('delivered','declined') AND total_price=200) <> 2 THEN
    RAISE EXCEPTION 'Expected updates failed';
  END IF;
  FOREACH statement IN ARRAY ARRAY[
    'UPDATE test_farmer_orders SET status=''accepted'' WHERE id=1',
    'UPDATE test_farmer_orders SET status=''ready'' WHERE id=3',
    'UPDATE test_farmer_orders SET status=''accepted'', quantity=3 WHERE id=4',
    'UPDATE test_farmer_orders SET status=''delivered'' WHERE id=4'
  ] LOOP
    BEGIN
      EXECUTE statement;
      RAISE EXCEPTION 'Unexpected update allowed';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM <> 'Order changed or cancellation awaiting review. Refresh the order.' THEN RAISE; END IF;
    END;
  END LOOP;
END;
$$;
ROLLBACK;
