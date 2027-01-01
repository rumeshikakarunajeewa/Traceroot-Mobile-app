-- Private CRM leads and append-only lead notes for the Admin Web.

CREATE TABLE IF NOT EXISTS admin_web.crm_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_type TEXT NOT NULL
    CHECK (lead_type IN ('farmer', 'buyer', 'supplier', 'organization')),
  contact_name TEXT NOT NULL
    CHECK (char_length(btrim(contact_name)) BETWEEN 2 AND 120),
  contact_email TEXT,
  contact_phone TEXT,
  organization_name TEXT,
  district TEXT,
  source TEXT,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'contacted', 'qualified', 'converted', 'disqualified')),
  priority TEXT NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high')),
  follow_up_date DATE,
  created_by UUID REFERENCES admin_web.admin_users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES admin_web.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (contact_email IS NOT NULL OR contact_phone IS NOT NULL)
    AND (contact_email IS NULL OR char_length(btrim(contact_email)) BETWEEN 3 AND 254)
    AND (contact_phone IS NULL OR char_length(btrim(contact_phone)) BETWEEN 3 AND 40)
  ),
  CHECK (organization_name IS NULL OR char_length(btrim(organization_name)) <= 160),
  CHECK (district IS NULL OR char_length(btrim(district)) <= 120),
  CHECK (source IS NULL OR char_length(btrim(source)) <= 120),
  CHECK (details IS NULL OR char_length(btrim(details)) <= 4000)
);

CREATE TABLE IF NOT EXISTS admin_web.crm_lead_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES admin_web.crm_leads(id) ON DELETE CASCADE,
  note TEXT NOT NULL CHECK (char_length(btrim(note)) BETWEEN 1 AND 4000),
  created_by UUID REFERENCES admin_web.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_leads_created_at
  ON admin_web.crm_leads (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_leads_status_priority
  ON admin_web.crm_leads (status, priority);
CREATE INDEX IF NOT EXISTS idx_crm_leads_follow_up_date
  ON admin_web.crm_leads (follow_up_date)
  WHERE follow_up_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_leads_contact_email
  ON admin_web.crm_leads (lower(contact_email))
  WHERE contact_email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_lead_notes_lead_created_at
  ON admin_web.crm_lead_notes (lead_id, created_at DESC);

ALTER TABLE admin_web.crm_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_web.crm_lead_notes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE admin_web.crm_leads FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE admin_web.crm_lead_notes FROM PUBLIC, anon, authenticated;
