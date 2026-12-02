CREATE TABLE gmc.whatsapp_consent (
  phone text PRIMARY KEY,
  opted_in boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE gmc.whatsapp_campaigns (
  id uuid PRIMARY KEY,
  audience text NOT NULL CHECK (audience IN ('doctor', 'patient')),
  template_sid text NOT NULL,
  template_name text NOT NULL,
  variables jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE gmc.whatsapp_messages (
  id uuid PRIMARY KEY,
  appointment_id uuid,
  campaign_id uuid REFERENCES gmc.whatsapp_campaigns(id),
  event text NOT NULL,
  recipient_type text NOT NULL CHECK (recipient_type IN ('doctor', 'patient')),
  recipient_name text NOT NULL,
  phone text,
  message_sid text UNIQUE,
  status text NOT NULL,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((appointment_id IS NULL) <> (campaign_id IS NULL)),
  UNIQUE (campaign_id, phone)
);
CREATE INDEX whatsapp_messages_history_idx ON gmc.whatsapp_messages (created_at DESC, id DESC);
CREATE INDEX whatsapp_messages_campaign_status_idx ON gmc.whatsapp_messages (campaign_id, status);
