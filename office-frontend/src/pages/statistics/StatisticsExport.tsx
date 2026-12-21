import { useMutation } from '@tanstack/react-query'
import { Check, Download } from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/Button'
import { ErrorNotice } from '../../components/Notice'
import { api } from '../../lib/api'
import { downloadFile } from '../../lib/files'
import { STATISTICS_RIGHTS } from '../../lib/statistics'

/**
 * «Als CSV exportieren»: hands the statistic on screen to the download folder as a file for a
 * spreadsheet (#185, backend ADR-0210, frontend ADR-0124).
 *
 * <p><b>The file is the question on screen.</b> The address carries the period, the comparison
 * and whatever the register narrows and orders by, so the rows of the file are the rows of the
 * screen — all of them, not only the page.
 *
 * <p>Missing without `DATA_EXPORT`: seeing a figure and carrying every row out of the application
 * are two rights. An answer belongs to its question: the name of the downloaded file, or the
 * sentence of a refusal — more than 50’000 rows —, goes once the question on screen is another.
 *
 * @param url address of the file for the question on screen
 */
export function StatisticsExport({ url }: { url: string }) {
  const { can } = useAuth()
  const exporting = useMutation({
    mutationFn: async (asked: string) => {
      const file = await api.file(asked)
      downloadFile(file)
      return file.fileName
    },
  })
  if (!can(STATISTICS_RIGHTS.export)) return null

  const shown = exporting.variables === url
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-end gap-3">
        {shown && exporting.isSuccess && (
          <p
            role="status"
            aria-live="polite"
            className="flex items-center gap-1.5 text-small text-text-secondary"
          >
            <Check size={13} className="text-accent-text" aria-hidden />
            Heruntergeladen: {exporting.data}
          </p>
        )}
        <Button
          variant="secondary"
          busy={exporting.isPending}
          onClick={() => exporting.mutate(url)}
        >
          <Download size={15} aria-hidden />
          Als CSV exportieren
        </Button>
      </div>
      {shown && exporting.isError && <ErrorNotice error={exporting.error} />}
    </div>
  )
}
