CREATE TABLE gmc.lead_sheet_colors (
  target text PRIMARY KEY,
  color text NOT NULL CHECK (color ~ '^#[0-9a-fA-F]{6}$')
);
REVOKE ALL ON gmc.lead_sheet_colors FROM PUBLIC;
