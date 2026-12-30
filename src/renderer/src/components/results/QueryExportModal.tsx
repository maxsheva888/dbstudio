import React from 'react'
import { useTranslation } from 'react-i18next'
import type { DbType, QueryResult } from '@shared/types'
import { isReadOnlySql } from '../../lib/readOnlySql'
import ExportDialog from '../common/ExportDialog'

/** Where an editor result came from; the connection may no longer be the active one. */
export interface ResultSource {
  sql: string
  connectionId: string
  database: string | null
}

interface Props {
  /** Editor tab title: names the file and the log entry */
  name: string
  source?: ResultSource     // unknown for results cached by older app versions
  dbType: DbType
  result: QueryResult
  /** Rows the query returned, which can be more than `result` holds */
  total: number
  selectedRows: Record<string, unknown>[]
  onClose: () => void
}

/** CSV export of an editor query result: everything the query returned, or the selected rows. */
export default function QueryExportModal({ name, source, dbType, result, total, selectedRows, onClose }: Props) {
  const { t } = useTranslation()
  const partial = result.rows.length < total
  const readOnly = !!source && isReadOnlySql(source.sql, dbType)
  // A partial result has to be fetched again, which must never repeat a write
  const canExportAll = !partial || readOnly

  return (
    <ExportDialog
      title={t('tableViewer.exportTitle', { table: name })}
      formats={['csv']}
      defaultScope={selectedRows.length > 1 ? 'selected' : canExportAll ? 'query' : 'loaded'}
      scopes={[
        { key: 'query', label: t('tableViewer.exportScopeQuery'), count: total, disabled: !canExportAll,
          hint: !partial ? undefined : !source ? t('tableViewer.exportQueryStale')
            : readOnly ? t('tableViewer.exportQueryRerun') : t('tableViewer.exportQueryWrites') },
        ...(partial ? [{ key: 'loaded' as const, label: t('tableViewer.exportScopeLoaded'), count: result.rows.length }] : []),
        { key: 'selected', label: t('tableViewer.exportScopeSelected'), count: selectedRows.length, disabled: selectedRows.length === 0 },
      ]}
      fileName={(scope) => `${name.replace(/[<>:"/\\|?*]/g, '_')}${scope === 'selected' ? '_selected' : ''}`}
      buildJob={(scope, format) => {
        const rows = scope === 'selected' ? selectedRows : result.rows
        const sql = source?.sql ?? ''
        return {
          connectionId: source?.connectionId ?? '',
          database: source?.database ?? null,
          sql: scope === 'query' ? sql : `/* ${rows.length} ${scope} rows of this result */ ${sql}`,
          info: { format, scope, table: name, dbType, repeatable: scope === 'query' && readOnly },
          rows: scope === 'query' && partial ? undefined : { columns: result.columns, rows },
        }
      }}
      onClose={onClose}
    />
  )
}
