import { useCallback, useState } from 'react'

/** A size in pixels. */
export type ElementSize = { width: number; height: number }

/**
 * How big an element is right now, for something that has to be drawn to measure.
 *
 * @returns the ref for the element, and its size: undefined until it is on the page, and while it
 *   has no room at all
 */
export function useElementSize(): [
  (element: HTMLElement | null) => (() => void) | undefined,
  ElementSize | undefined,
] {
  const [size, setSize] = useState<ElementSize>()

  const ref = useCallback((element: HTMLElement | null) => {
    if (element === null) return
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = element
      setSize((before) =>
        before?.width === width && before.height === height ? before : { width, height },
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return [ref, size === undefined || size.width <= 0 || size.height <= 0 ? undefined : size]
}
