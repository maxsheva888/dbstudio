import React, { useState, useEffect, useRef } from 'react'
import { X, FileSpreadsheet, FileCode2, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ExportLogInfo } from '@shared/types'
import type { ExportFormat } from '../../lib/exportFormat'
import { runExport, type ExportJob } from '../../lib/exportRunner'
import { useToast } from '../../context/ToastContext'

type Scope = ExportLogInfo['scope']

const LS_FORMAT = 'dbstudio:exportFormat'

export interface ExportScopeOption {
  key: Scope
  label: string
  count: number | null
  disabled?: boolean
  hint?: string
}

interface Props {
  title: string
  scopes: ExportScopeOption[]
  defaultScope: Scope
  /** With a single format the choice is hidden */
  formats: ExportFormat[]
  /** Suggested file name without the extension */
  fileName: (scope: Scope) => string
  buildJob: (scope: Scope, format: ExportFormat) => ExportJob
  onClose: () => void
}

/** Export options, save dialog, progress and result toast; callers decide what each scope means. */
export default function ExportDialog({ title, scopes, defaultScope, formats: allowed, fileName: suggestName, buildJob, onClose }: Props) {
  const { t } = useTranslation()
  const { showToast } = useToast()
  const [format, setFormat] = useState<ExportFormat>(() => {
    try {
      const saved = localStorage.getItem(LS_FORMAT) as ExportFormat
      return allowed.includes(saved) ? saved : allowed[0]
    } catch { return allowed[0] }
  })
  const [scope, setScope] = useState<Scope>(defaultScope)
  const [progress, setProgress] = useState<{ done: number; total: number | null } | null>(null)
  const cancelRef = useRef(false)
  const running = progress !== null

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape' && !running) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, running])

  function chooseFormat(f: ExportFormat) {
    setFormat(f)
    try { localStorage.setItem(LS_FORMAT, f) } catch {}
  }

  async function run() {
    const filePath = await window.api.files.saveDialog(`${suggestName(scope)}.${format}`, format)
    if (!filePath) return

    const total = scopes.find((s) => s.key === scope)?.count ?? null
    cancelRef.current = false
    setProgress({ done: 0, total })

    try {
      const res = await runExport(buildJob(scope, format), filePath, {
        onProgress: (done) => setProgress({ done, total }),
        isCancelled: () => cancelRef.current,
      })

      const fileName = filePath.split(/[\\/]/).pop() ?? filePath
      if (res.cancelled) {
        showToast(t('tableViewer.exportCancelled'), { type: 'warning' })
      } else {
        showToast(t('tableViewer.exportDone', { count: res.rows.toLocaleString(), file: fileName }), {
          action: { label: t('tableViewer.exportShowFile'), onClick: () => { void window.api.files.reveal(filePath) } },
        })
      }
      onClose()
    } catch (e) {
      setProgress(null)
      showToast(t('tableViewer.exportFailed', { error: e instanceof Error ? e.message : String(e) }), { type: 'error' })
    }
  }

  const allFormats: { key: ExportFormat; label: string; hint: string; icon: React.ReactNode }[] = [
    { key: 'csv', label: t('tableViewer.exportFormatCsv'), hint: t('tableViewer.exportFormatCsvHint'), icon: <FileSpreadsheet size={18} className="text-[var(--c-teal)]" /> },
    { key: 'sql', label: t('tableViewer.exportFormatSql'), hint: t('tableViewer.exportFormatSqlHint'), icon: <FileCode2 size={18} className="text-[var(--c-blue)]" /> },
  ]
  const formats = allFormats.filter((f) => allowed.includes(f.key))

  const pct = progress?.total ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !running) onClose() }}
    >
      <div className="w-[440px] max-w-[92vw] flex flex-col bg-vs-sidebar border border-vs-border rounded shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-vs-border">
          <span className="text-sm font-semibold text-vs-text truncate">{title}</span>
          <button onClick={onClose} disabled={running} className="text-vs-textDim hover:text-vs-text disabled:opacity-30"><X size={15} /></button>
        </div>

        <div className="px-4 py-3 flex flex-col gap-3">
          {/* Format */}
          {formats.length > 1 && <div className="flex flex-col gap-1.5">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-vs-textDim">{t('tableViewer.exportFormat')}</span>
            <div className="grid grid-cols-2 gap-2">
              {formats.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  disabled={running}
                  onClick={() => chooseFormat(f.key)}
                  className={`flex items-start gap-2 text-left px-2.5 py-2 rounded border transition-colors ${
                    format === f.key ? 'border-vs-statusBar bg-vs-statusBar/10' : 'border-vs-border hover:border-vs-textDim'
                  }`}
                >
                  <span className="mt-0.5 shrink-0">{f.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-vs-text">{f.label}</span>
                    <span className="block text-[10px] text-vs-textDim leading-snug">{f.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>}

          {/* Scope */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-vs-textDim">{t('tableViewer.exportScope')}</span>
            <div className="flex flex-col rounded border border-vs-border overflow-hidden">
              {scopes.map((s, i) => (
                <label
                  key={s.key}
                  className={`flex items-center gap-2.5 px-2.5 py-1.5 text-xs ${i > 0 ? 'border-t border-vs-border' : ''} ${
                    s.disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer hover:bg-vs-hover'
                  } ${scope === s.key ? 'bg-vs-statusBar/10' : ''}`}
                >
                  <input
                    type="radio"
                    name="export-scope"
                    className="accent-[#007acc]"
                    checked={scope === s.key}
                    disabled={s.disabled || running}
                    onChange={() => setScope(s.key)}
                  />
                  <span className="text-vs-text shrink-0">{s.label}</span>
                  {s.hint && (
                    <span className="font-mono text-[10px] text-vs-textDim truncate min-w-0" title={s.hint}>{s.hint}</span>
                  )}
                  <span className="ml-auto font-mono text-[10px] text-[var(--c-sky)] shrink-0">
                    {s.count != null ? s.count.toLocaleString() : s.disabled ? '' : '…'}
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center gap-3 px-4 py-2.5 border-t border-vs-border">
          {running ? (
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <div className="h-1 rounded-full bg-vs-input overflow-hidden">
                <div
                  className={`h-full bg-vs-statusBar transition-all ${pct == null ? 'animate-pulse w-full' : ''}`}
                  style={pct != null ? { width: `${pct}%` } : undefined}
                />
              </div>
              <span className="text-[10px] font-mono text-vs-textDim">
                {t('tableViewer.exportProgress', {
                  done: progress!.done.toLocaleString(),
                  total: progress!.total != null ? progress!.total.toLocaleString() : '?',
                })}
              </span>
            </div>
          ) : <div className="flex-1" />}
          <button
            onClick={() => { if (running) cancelRef.current = true; else onClose() }}
            className="px-3 py-1.5 text-xs text-vs-textDim hover:text-vs-text transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={() => void run()}
            disabled={running}
            className="flex items-center gap-1.5 px-4 py-1.5 text-xs bg-[#0e7490] hover:bg-[#0c6478] text-white rounded disabled:opacity-60 transition-colors"
          >
            {running && <Loader2 size={12} className="animate-spin" />}
            {t('tableViewer.exportRun')}
          </button>
        </div>
      </div>
    </div>
  )
}
