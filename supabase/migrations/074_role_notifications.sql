-- The existing trigger on messages calls this function for every recipient.
CREATE OR REPLACE FUNCTION public.notify_buyer_of_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.notifications(user_id, title, body, type, ref_id, ref_key)
  SELECT id, 'New message', 'You received a new message.', 'message', NEW.id, NEW.sender_id::text
  FROM public.profiles
  WHERE id = NEW.receiver_id AND role IN ('buyer', 'farmer', 'supplier');
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_farmer_new_order()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.notifications(user_id, title, body, type, ref_key)
  VALUES (NEW.farmer_id, 'New order received',
          format('Order %s for %s %s is awaiting your response.', NEW.id, NEW.quantity, NEW.unit),
          'order', NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_farmer_new_order ON public.orders;
CREATE TRIGGER trg_notify_farmer_new_order AFTER INSERT ON public.orders
FOR EACH ROW WHEN (NEW.farmer_id IS NOT NULL AND lower(NEW.status) IN ('new','pending'))
EXECUTE FUNCTION public.notify_farmer_new_order();

CREATE OR REPLACE FUNCTION public.notify_supplier_order_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications(user_id, title, body, type, ref_id, ref_key)
    VALUES (NEW.supplier_id, 'New farmer order',
            format('Order REQ-%s is awaiting your response.', upper(left(NEW.id::text, 4))),
            'order', NEW.id, 'supplier-order:' || NEW.id);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.notifications(user_id, title, body, type, ref_id, ref_key)
    VALUES (CASE WHEN auth.uid() = NEW.farmer_id THEN NEW.supplier_id ELSE NEW.farmer_id END,
            'Supply order updated',
            format('Order REQ-%s is now %s.', upper(left(NEW.id::text, 4)), replace(NEW.status, '_', ' ')),
            'order', NEW.id, 'supplier-order:' || NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_supplier_order_activity ON public.supplier_orders;
CREATE TRIGGER trg_notify_supplier_order_activity AFTER INSERT OR UPDATE OF status ON public.supplier_orders
FOR EACH ROW EXECUTE FUNCTION public.notify_supplier_order_activity();

-- Keep pending requests visible when switching from dashboard-generated reminders.
INSERT INTO public.notifications(user_id, title, body, type, ref_key, created_at)
SELECT o.farmer_id, 'New order received',
       format('Order %s for %s %s is awaiting your response.', o.id, o.quantity, o.unit),
       'order', o.id, o.created_at
FROM public.orders o
WHERE o.farmer_id IS NOT NULL AND lower(o.status) IN ('new','pending')
AND NOT EXISTS (SELECT FROM public.notifications n WHERE n.user_id = o.farmer_id AND n.ref_key = o.id);

INSERT INTO public.notifications(user_id, title, body, type, ref_id, ref_key, created_at)
SELECT o.supplier_id, 'New farmer order',
       format('Order REQ-%s is awaiting your response.', upper(left(o.id::text, 4))),
       'order', o.id, 'supplier-order:' || o.id, o.created_at
FROM public.supplier_orders o
WHERE o.status = 'pending'
AND NOT EXISTS (SELECT FROM public.notifications n WHERE n.user_id = o.supplier_id AND n.ref_key = 'supplier-order:' || o.id);
