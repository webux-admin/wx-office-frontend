import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiError, api } from '../../lib/api'
import { ticketsKey } from '../../lib/ticket'
import {
  ticketAttachmentComplaint,
  ticketAttachmentsKey,
  ticketAttachmentsUrl,
} from '../../lib/ticketAttachments'
import type { TicketAttachment } from '../../lib/types'

/** A file on its way to a ticket, or one that did not get there. */
export type TicketUpload = {
  key: number
  file: File
  /** `REFUSED` was never sent; `FAILED` was, and is missing on the ticket. */
  state: 'WAITING' | 'SENDING' | 'FAILED' | 'REFUSED'
  /** How much has left the browser, from 0 to 1. */
  share: number
  /** Why it did not get there. */
  reason?: string
  /** Whether sending it again could help: not once the backend has said what is wrong with it. */
  again?: boolean
  stop: AbortController
}

/** What the panel needs of the uploads of a ticket. */
export type TicketUploads = ReturnType<typeof useTicketUploads>

/**
 * Sends files to a ticket, each at once and apart from «Speichern».
 *
 * <p>They go out one after the other, so they stand on the ticket in the order they were given, and
 * one that is refused does not hold up the next. Whoever leaves the mask by a way that does not ask
 * lets them travel on; {@link TicketUploads.stopAll} ends them where somebody chose to throw them
 * away.
 *
 * @param tenantId the tenant
 * @param ticketId the ticket
 * @param present how many files it has
 * @returns the files that are not there yet, and the ways to add, repeat and drop one
 */
export function useTicketUploads(tenantId: number, ticketId: number, present: number) {
  const queryClient = useQueryClient()
  const nextKey = useRef(0)
  const [uploads, setUploads] = useState<readonly TicketUpload[]>([])
  const [done, setDone] = useState('')

  const patch = (key: number, part: Partial<TicketUpload>) =>
    setUploads((current) =>
      current.map((upload) => (upload.key === key ? { ...upload, ...part } : upload)),
    )
  const drop = (key: number) =>
    setUploads((current) => current.filter((upload) => upload.key !== key))

  const send = useMutation<TicketAttachment, Error, TicketUpload>({
    scope: { id: `ticket-upload-${ticketId}` },
    mutationFn: ({ key, file, stop }) => {
      patch(key, { state: 'SENDING' })
      return api.uploadTracked<TicketAttachment>(ticketAttachmentsUrl(tenantId, ticketId), file, {
        onProgress: (share) => patch(key, { share }),
        signal: stop.signal,
      })
    },
    onSuccess: (stored, { key }) => {
      drop(key)
      setDone(`«${stored.fileName}» ist angehängt.`)
      queryClient.setQueryData<TicketAttachment[]>(
        ticketAttachmentsKey(tenantId, ticketId),
        (list) => list && [...list.filter(({ id }) => id !== stored.id), stored],
      )
    },
    onError: (error, { key }) => {
      if (error.name === 'AbortError') drop(key)
      else {
        const again = !(error instanceof ApiError) || error.status >= 500
        patch(key, { state: 'FAILED', reason: error.message, again })
      }
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) }),
  })

  const underWay = uploads.some(({ state }) => state === 'WAITING' || state === 'SENDING')
  // A closed tab cannot send on. The browser asks in its own words.
  useEffect(() => {
    if (!underWay) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [underWay])

  return {
    uploads,
    /** Said once a file has arrived, for whoever does not see it appear. */
    done,
    /** Whether a file would be missing on the ticket that somebody gave it. */
    open: uploads.some(({ state }) => state !== 'REFUSED'),
    names: uploads.map(({ file }) => file.name),
    add: (files: readonly File[]) => {
      setDone('')
      let taken = present + uploads.filter(({ state }) => state !== 'REFUSED').length
      const added = files.map((file): TicketUpload => {
        const reason = ticketAttachmentComplaint(file, taken)
        if (reason === null) taken += 1
        nextKey.current += 1
        const upload = { key: nextKey.current, file, share: 0, stop: new AbortController() }
        return reason === null
          ? { ...upload, state: 'WAITING' }
          : { ...upload, state: 'REFUSED', reason }
      })
      setUploads((current) => [
        // What was refused before has been read by now.
        ...current.filter(({ state }) => state !== 'REFUSED'),
        ...added,
      ])
      added.filter(({ state }) => state === 'WAITING').forEach((upload) => send.mutate(upload))
    },
    retry: (upload: TicketUpload) => {
      patch(upload.key, { state: 'WAITING', share: 0, reason: undefined, again: false })
      send.mutate(upload)
    },
    remove: (upload: TicketUpload) => {
      upload.stop.abort()
      drop(upload.key)
    },
    stopAll: () => uploads.forEach(({ stop }) => stop.abort()),
  }
}
