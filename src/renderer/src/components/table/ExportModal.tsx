import React, { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import type { DbType, ExportLogInfo } from '@shared/types'
import { quoteIdent, sqlLiteral } from '../../lib/sqlDialect'
import ExportDialog from '../common/ExportDialog'

type Scope = ExportLogInfo['scope']

interface Props {
  connectionId: string
  database: string
  table: string
  dbType: DbType
  pkCols: string[]
  whereClause: string
  orderBy: string
  filterCount: number | null
  selectedRows: Record<string, unknown>[]
  selectedColumns: string[]
  onClose: () => void
}

export default function ExportModal({
  connectionId, database, table, dbType, pkCols, whereClause, orderBy,
  filterCount, selectedRows, selectedColumns, onClose,
}: Props) {
  const { t } = useTranslation()
  const hasFilter = whereClause.trim() !== ''
  const [tableCount, setTableCount] = useState<number | null>(hasFilter ? null : filterCount)

  // Total row count for "Entire table" (with no filter it equals the filter count)
  useEffect(() => {
    if (!hasFilter) return
    window.api.query.execute(connectionId, database, `SELECT COUNT(*) FROM ${quoteIdent(table, dbType)}`, '', undefined, true)
      .then((r) => { const v = r.rows[0] ? Object.values(r.rows[0])[0] : null; setTableCount(v != null ? Number(v) : null) })
      .catch(() => {})
  }, [connectionId, database, table, dbType, hasFilter])

  // The SELECT that reproduces the chosen rows; it is logged so the export can be repeated
  function buildSql(scope: Scope): { sql: string; repeatable: boolean } {
    const q = (c: string) => quoteIdent(c, dbType)
    let sql = `SELECT * FROM ${q(table)}`
    let repeatable = true
    if (scope === 'filter' && hasFilter) {
      sql += ` WHERE ${whereClause}`
    } else if (scope === 'selected') {
      if (pkCols.length === 0) {
        repeatable = false
        sql = `/* ${selectedRows.length} selected rows; no primary key, so they cannot be re-selected */ ${sql}`
      } else if (pkCols.length === 1) {
        sql += ` WHERE ${q(pkCols[0])} IN (${selectedRows.map((r) => sqlLiteral(r[pkCols[0]], dbType)).join(', ')})`
      } else {
        sql += ` WHERE ${selectedRows.map((r) => `(${pkCols.map((c) => `${q(c)} = ${sqlLiteral(r[c], dbType)}`).join(' AND ')})`).join(' OR ')}`
      }
    }
    // A stable order keeps LIMIT/OFFSET pages from overlapping
    const order = orderBy.trim() || pkCols.map(q).join(', ')
    if (order) sql += ` ORDER BY ${order}`
    return { sql, repeatable }
  }

  return (
    <ExportDialog
      title={t('tableViewer.exportTitle', { table })}
      formats={['csv', 'sql']}
      defaultScope={selectedRows.length > 0 ? 'selected' : hasFilter ? 'filter' : 'table'}
      scopes={[
        { key: 'selected', label: t('tableViewer.exportScopeSelected'), count: selectedRows.length, disabled: selectedRows.length === 0 },
        { key: 'filter', label: t('tableViewer.exportScopeFilter'), count: hasFilter ? filterCount : null, disabled: !hasFilter,
          hint: hasFilter ? whereClause : t('tableViewer.exportNoFilter') },
        { key: 'table', label: t('tableViewer.exportScopeTable'), count: tableCount },
      ]}
      fileName={(scope) => `${table}${scope === 'selected' ? '_selected' : scope === 'filter' ? '_filtered' : ''}`}
      buildJob={(scope, format) => {
        const { sql, repeatable } = buildSql(scope)
        return {
          connectionId, database, sql,
          info: { format, scope, table, dbType, repeatable },
          rows: scope === 'selected' ? { columns: selectedColumns, rows: selectedRows } : undefined,
        }
      }}
      onClose={onClose}
    />
  )
}
