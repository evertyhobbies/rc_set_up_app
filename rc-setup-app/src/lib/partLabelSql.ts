import { sql } from "drizzle-orm";

/** SQL twin of lib/partNames brandAndName: brand + name for a catalog_parts alias, without doubling the brand. */
export const brandAndNameSql = (alias: string) => {
  const t = sql.raw(alias);
  return sql`CASE WHEN coalesce(${t}.brand, '') = '' OR lower(${t}.name) = lower(${t}.brand) OR lower(${t}.name) LIKE lower(${t}.brand) || ' %'
              THEN ${t}.name ELSE ${t}.brand || ' ' || ${t}.name END`;
};
