ALTER TABLE gmc.leads ADD COLUMN sheet_values jsonb NOT NULL DEFAULT '{}';

CREATE TABLE gmc.lead_sheet_columns (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY
);
REVOKE ALL ON gmc.lead_sheet_columns FROM PUBLIC;
