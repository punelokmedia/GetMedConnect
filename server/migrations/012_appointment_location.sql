ALTER TABLE gmc.appointments
  ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT '';
