import type { BrowserWindow } from 'electron'
import {
  PET_BASE_HEIGHT,
  PET_BASE_WIDTH,
  PET_MAX_SCALE,
  PET_MIN_SCALE,
  PET_SCALE_STEP
} from '@shared/media'

export function clampPetScale(scale: number): number {
  return Math.min(PET_MAX_SCALE, Math.max(PET_MIN_SCALE, scale))
}

export function petDimensions(scale: number): { width: number; height: number } {
  const s = clampPetScale(scale)
  return {
    width: Math.round(PET_BASE_WIDTH * s),
    height: Math.round(PET_BASE_HEIGHT * s)
  }
}

/** Resize pet window, keeping the window center fixed. */
export function applyPetScale(win: BrowserWindow, scale: number): void {
  if (win.isDestroyed()) return
  const { width, height } = petDimensions(scale)
  const [x, y] = win.getPosition()
  const [oldW, oldH] = win.getSize()
  const centerX = x + oldW / 2
  const centerY = y + oldH / 2
  win.setBounds({
    x: Math.round(centerX - width / 2),
    y: Math.round(centerY - height / 2),
    width,
    height
  })
}

export function nextPetScale(current: number, delta: number): number {
  const stepped = Math.round((current + delta) / PET_SCALE_STEP) * PET_SCALE_STEP
  return clampPetScale(stepped)
}
