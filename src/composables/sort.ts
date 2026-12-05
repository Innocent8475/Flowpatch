/**
 * Drag to reorder with pointer events, so it works with touch as well as a mouse.
 * Targets carry `attribute="<index>"`; the one under the pointer gets `data-over`.
 */
export function usePointerSort(attribute: string, move: (from: number, to: number) => void) {
  function start(event: PointerEvent, from: number) {
    if (event.button !== 0) return
    const x = event.clientX, y = event.clientY
    const scope = (event.currentTarget as HTMLElement).closest(`[${attribute}]`)?.parentElement
    let dragging = false
    let over: HTMLElement | null = null

    const clear = () => { over?.removeAttribute('data-over'); over = null }
    const onMove = (e: PointerEvent) => {
      // A small threshold keeps ordinary clicks (sorting, selecting) working.
      if (!dragging && Math.hypot(e.clientX - x, e.clientY - y) < 6) return
      dragging = true
      clear()
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(`[${attribute}]`)
      if (hit && hit.parentElement === scope) { over = hit; hit.setAttribute('data-over', '') }
    }
    const finish = (e: PointerEvent) => {
      removeEventListener('pointermove', onMove)
      removeEventListener('pointerup', finish)
      removeEventListener('pointercancel', finish)
      const to = over ? Number(over.getAttribute(attribute)) : from
      clear()
      if (!dragging) return
      // Swallow the click that follows a drag.
      const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault() }
      addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => removeEventListener('click', swallow, true))
      if (e.type === 'pointerup' && to !== from) move(from, to)
    }
    addEventListener('pointermove', onMove)
    addEventListener('pointerup', finish)
    addEventListener('pointercancel', finish)
  }
  return { start }
}
