import type { HitTestFn } from '../runtime/types'

/**
 * Tracks mouse over the transparent window and toggles click-through
 * based on canvas alpha hit-testing. Window drag uses main-process
 * setPosition (reliable with setIgnoreMouseEvents + forward).
 */
export function setupPixelHitThrough(
  hitTest: HitTestFn,
  options?: { isPanelOpen?: () => boolean }
): () => void {
  let lastIgnore: boolean | null = null
  let dragging = false

  const setIgnore = (ignore: boolean): void => {
    if (lastIgnore === ignore) return
    lastIgnore = ignore
    void window.pet?.setIgnoreMouse(ignore)
  }

  const onDragMove = (e: MouseEvent): void => {
    void window.pet?.moveWindowDrag(e.screenX, e.screenY)
  }

  const endDrag = (e: MouseEvent): void => {
    if (!dragging) return
    dragging = false
    window.removeEventListener('mousemove', onDragMove)
    window.removeEventListener('mouseup', endDrag)
    void window.pet?.endWindowDrag()
    const hit = hitTest(e.clientX, e.clientY)
    setIgnore(!hit)
  }

  const onMove = (e: MouseEvent): void => {
    if (dragging) return
    if (options?.isPanelOpen?.()) {
      setIgnore(false)
      return
    }
    const hit = hitTest(e.clientX, e.clientY)
    setIgnore(!hit)
  }

  const onDown = (e: MouseEvent): void => {
    if (options?.isPanelOpen?.()) return
    if (e.button !== 0 || dragging) return
    if (!hitTest(e.clientX, e.clientY)) return
    dragging = true
    setIgnore(false)
    void window.pet?.beginWindowDrag(e.screenX, e.screenY)
    window.addEventListener('mousemove', onDragMove)
    window.addEventListener('mouseup', endDrag)
  }

  // Forwarded mouse events arrive even when ignore=true with {forward:true}
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mousedown', onDown)

  // Start in pass-through mode
  setIgnore(true)

  return () => {
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mousedown', onDown)
    window.removeEventListener('mousemove', onDragMove)
    window.removeEventListener('mouseup', endDrag)
  }
}
