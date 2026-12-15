-- Persist buyer-facing order and contract activity in the notification inbox.

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS ref_key TEXT;

CREATE OR REPLACE FUNCTION public.notify_buyer_of_order_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  notification_title TEXT;
  notification_body TEXT;
BEGIN
  IF NEW.buyer_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    notification_title := 'Order placed';
    notification_body := format('Your order %s has been placed.', NEW.id);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    CASE lower(NEW.status)
      WHEN 'accepted', 'confirmed' THEN
        notification_title := 'Order accepted';
        notification_body := format('Your order %s has been accepted by the farmer.', NEW.id);
      WHEN 'processing' THEN
        notification_title := 'Order being prepared';
        notification_body := format('Your order %s is being prepared.', NEW.id);
      WHEN 'ready' THEN
        notification_title := 'Order ready';
        notification_body := format('Your order %s is ready for delivery.', NEW.id);
      WHEN 'in_transit' THEN
        notification_title := 'Order on the way';
        notification_body := format('Your order %s is on its way.', NEW.id);
      WHEN 'delivered', 'completed' THEN
        notification_title := 'Order delivered';
        notification_body := format('Your order %s has been delivered.', NEW.id);
      WHEN 'declined', 'rejected' THEN
        notification_title := 'Order declined';
        notification_body := format('Your order %s was declined by the farmer.', NEW.id);
      WHEN 'cancelled' THEN
        notification_title := 'Order cancelled';
        notification_body := format('Your order %s has been cancelled.', NEW.id);
      ELSE
        notification_title := 'Order updated';
        notification_body := format('The status of your order %s changed to %s.', NEW.id, NEW.status);
    END CASE;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (user_id, title, body, type, ref_key)
  VALUES (NEW.buyer_id, notification_title, notification_body, 'order', NEW.id::TEXT);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_buyer_order_change ON public.orders;
CREATE TRIGGER trg_notify_buyer_order_change
  AFTER INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_buyer_of_order_change();

CREATE OR REPLACE FUNCTION public.notify_buyer_of_contract_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  notification_title TEXT;
  notification_body TEXT;
BEGIN
  IF NEW.buyer_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    notification_title := 'Contract request created';
    notification_body := format('Your contract request for %s has been created.', NEW.crop_required);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    CASE lower(NEW.status)
      WHEN 'matched' THEN
        notification_title := 'Contract matched';
        notification_body := format('A farmer has been matched to your %s contract.', NEW.crop_required);
      WHEN 'in_progress' THEN
        notification_title := 'Contract in progress';
        notification_body := format('Your %s contract is now in progress.', NEW.crop_required);
      WHEN 'completed' THEN
        notification_title := 'Contract completed';
        notification_body := format('Your %s contract has been completed.', NEW.crop_required);
      WHEN 'disputed' THEN
        notification_title := 'Contract update';
        notification_body := format('Your %s contract has been marked as disputed.', NEW.crop_required);
      WHEN 'cancelled' THEN
        notification_title := 'Contract cancelled';
        notification_body := format('Your %s contract has been cancelled.', NEW.crop_required);
      ELSE
        notification_title := 'Contract updated';
        notification_body := format('Your %s contract status changed to %s.', NEW.crop_required, NEW.status);
    END CASE;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
  VALUES (NEW.buyer_id, notification_title, notification_body, 'contract', NEW.id, NEW.id::TEXT);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_buyer_contract_change ON public.contracts;
CREATE TRIGGER trg_notify_buyer_contract_change
  AFTER INSERT OR UPDATE OF status ON public.contracts
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_buyer_of_contract_change();

CREATE OR REPLACE FUNCTION public.notify_buyer_of_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  recipient_role TEXT;
BEGIN
  SELECT role
  INTO recipient_role
  FROM public.profiles
  WHERE id = NEW.receiver_id;

  IF recipient_role = 'buyer' THEN
    INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
    VALUES (
      NEW.receiver_id,
      'New message',
      'You received a new message.',
      'message',
      NEW.id,
      NEW.sender_id::TEXT
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_buyer_of_message ON public.messages;
CREATE TRIGGER trg_notify_buyer_of_message
  AFTER INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_buyer_of_message();

CREATE OR REPLACE FUNCTION public.notify_buyer_of_verification_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  notification_title TEXT;
  notification_body TEXT;
BEGIN
  IF NEW.role <> 'buyer' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    notification_title := 'Verification request submitted';
    notification_body := 'Your buyer verification request has been submitted.';
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    CASE NEW.status
      WHEN 'approved' THEN
        notification_title := 'Buyer account verified';
        notification_body := 'Your buyer verification request has been approved.';
      WHEN 'rejected' THEN
        notification_title := 'Verification request not approved';
        notification_body := 'Your buyer verification request was not approved.';
      WHEN 'more_info_needed' THEN
        notification_title := 'More information needed';
        notification_body := 'Please review your profile for the next steps on verification.';
      ELSE
        notification_title := 'Verification request updated';
        notification_body := format('Your buyer verification request status is now %s.', NEW.status);
    END CASE;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
  VALUES (
    NEW.user_id,
    notification_title,
    notification_body,
    'verification',
    NEW.id,
    NEW.id::TEXT
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_buyer_verification_change ON public.verification_requests;
CREATE TRIGGER trg_notify_buyer_verification_change
  AFTER INSERT OR UPDATE OF status ON public.verification_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_buyer_of_verification_change();

ALTER TABLE public.notifications REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'notifications'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;
