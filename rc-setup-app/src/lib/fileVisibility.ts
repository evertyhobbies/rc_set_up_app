import { sql } from "drizzle-orm";

/** Chassis documents someone sees: everyone's (approved), their own, and, for an admin, ones suggested for everyone. */
export function visibleFiles(userId: string, admin: boolean, alias = "model_files") {
  const t = sql.raw(alias);
  return sql`(${t}.status = 'approved' OR ${t}.submitted_by = ${userId}${admin ? sql` OR ${t}.status = 'pending'` : sql``})`;
}
