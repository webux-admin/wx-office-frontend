import { useEffect, useRef } from 'react'

/** What a text is pasted into. */
const TEXT_FIELD =
  '[contenteditable="true"], textarea, input:not([type="checkbox"], [type="radio"], [type="file"])'

/**
 * Takes files and screenshots that are pasted anywhere on the page.
 *
 * <p><b>Text belongs to the field it is pasted into.</b> Word and Excel put a picture beside the
 * text they copy, so inside a field a clipboard with text is left alone. A picture without text
 * would do nothing there, and is taken. While a dialog is open nothing is taken: what would become
 * of it lies behind the dialog.
 *
 * <p>Listens before the fields do: the editor of formatted text stops every paste it sees.
 *
 * @param onFiles who takes the files, `null` where nothing can be attached
 */
export function useFilePaste(onFiles: ((files: File[]) => void) | null): void {
  const take = useRef(onFiles)
  useEffect(() => {
    take.current = onFiles
  })

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])]
      if (take.current === null || files.length === 0) return
      if (document.querySelector('[role="dialog"]') !== null) return
      const inField = event.target instanceof Element && event.target.closest(TEXT_FIELD) !== null
      if (inField && event.clipboardData?.getData('text/plain').trim()) return
      event.preventDefault()
      event.stopPropagation()
      take.current(files)
    }
    document.addEventListener('paste', onPaste, true)
    return () => document.removeEventListener('paste', onPaste, true)
  }, [])
}

/**
 * Keeps a file that is dropped beside the place for it from replacing the page: a browser would
 * open it and throw away everything typed. Dragged text is left alone.
 */
export function useDropGuard(): void {
  useEffect(() => {
    const onDrag = (event: DragEvent) => {
      if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', onDrag)
    window.addEventListener('drop', onDrag)
    return () => {
      window.removeEventListener('dragover', onDrag)
      window.removeEventListener('drop', onDrag)
    }
  }, [])
}
