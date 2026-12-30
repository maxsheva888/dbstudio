import type { DbType } from '@shared/types'

// SET is allowed only for MySQL user variables (SET @x = …), which reports often start with
const READ_STMT_RE = /^(SELECT|WITH|SHOW|DESCRIBE|DESC|VALUES|TABLE|EXPLAIN|PRAGMA\s+\w+\s*(\(|$)|SET\s+@(?!@))/i
// Writes that can hide inside a statement: WITH … DELETE, SELECT … INTO, EXPLAIN ANALYZE UPDATE
const INNER_WRITE_RE = /\b(INSERT|UPDATE|DELETE|MERGE|INTO|TRUNCATE|DROP|ALTER|CREATE)\b/i

/** Removes comments and literals so keywords can be searched for safely. */
function stripNoise(sql: string, dbType: DbType): string {
  // Literals and comments go in one pass, so quotes in comments (and vice versa) don't confuse it.
  // Backslash escapes, # comments and executable /*! comments exist only in MySQL.
  const noise = dbType === 'mysql'
    ? /'(?:[^'\\]|\\[\s\S])*'|"(?:[^"\\]|\\[\s\S])*"|`[^`]*`|--[^\n]*|#[^\n]*|\/\*(?!!)[\s\S]*?\*\//g
    : /'[^']*'|"[^"]*"|--[^\n]*|\/\*[\s\S]*?\*\//g
  return sql.replace(noise, (m) => (/^['"`]/.test(m) ? ' x ' : ' '))
}

/** True when `sql` may have changed tables, columns or databases. */
export function changesSchema(sql: string, dbType: DbType = 'mysql'): boolean {
  return /\b(CREATE|ALTER|DROP|RENAME|TRUNCATE)\b/i.test(stripNoise(sql, dbType))
}

/**
 * True only when re-running `sql` surely changes nothing. Errs on the safe side:
 * anything not recognised as a plain read is treated as a write.
 */
export function isReadOnlySql(sql: string, dbType: DbType = 'mysql'): boolean {
  const statements = stripNoise(sql, dbType).split(';').map((s) => s.trim().replace(/^\(+\s*/, '')).filter(Boolean)
  return statements.length > 0 && statements.every((s) => READ_STMT_RE.test(s) && !INNER_WRITE_RE.test(s))
}
