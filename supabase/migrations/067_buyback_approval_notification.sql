CREATE OR REPLACE FUNCTION public.notify_buyback_application_approved()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
  SELECT NEW.farmer_id, 'Buyback request approved',
         format('The supplier approved your request for %s (%s).', p.crop_name, p.program_code),
         'contract', NEW.id, 'application-approved:' || NEW.id
  FROM public.buyback_programs p WHERE p.id = NEW.program_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_buyback_application_approved() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_buyback_approval ON public.buyback_project_applications;
CREATE TRIGGER notify_buyback_approval
AFTER UPDATE OF status ON public.buyback_project_applications
FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status = 'accepted')
EXECUTE FUNCTION public.notify_buyback_application_approved();
