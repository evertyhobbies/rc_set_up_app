// A parts catalog entry (stored in catalog_parts; see lib/partsCatalog for loading and App setup → Parts catalog to edit).
// Setups and garage cars pick them directly.

export type CatalogPart = {
  id?: string;
  category?: string;
  brand: string;
  name: string;
  details: Record<string, string>;
  notes?: string | null;
};
