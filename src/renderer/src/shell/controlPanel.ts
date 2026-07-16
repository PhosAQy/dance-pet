import type { FollowMode } from '@shared/media'
import { PET_MAX_SCALE, PET_MIN_SCALE } from '@shared/media'
import type { SkinInfo } from '@shared/skin'

export interface ControlPanelOptions {
  initialScale: number
  initialMode: FollowMode
  initialSkins: SkinInfo[]
  initialSkinId?: string
  initialStatusVisible: boolean
  onScaleChange: (scale: number) => void
  onModeChange: (mode: FollowMode) => void
  onSkinChange: (skinId: string) => void
  onFlip: () => void
  onStatusToggle: (visible: boolean) => void
  onOpenChange: (open: boolean) => void
}

const MODE_LABELS: Record<FollowMode, string> = {
  demo: '演示',
  weak: '弱',
  strong: '强'
}

const MODE_HINTS: Record<FollowMode, string> = {
  demo: '自动跳舞（约 1 秒后进舞），用于验证动画',
  weak: '检测到系统正在播放即跳舞（约 1 秒后进舞）',
  strong: '环回分析音乐性；Now Playing 漏检时可用音频能量旁路'
}

export function setupControlPanel(opts: ControlPanelOptions): {
  openAt: (clientX: number, clientY: number) => void
  close: () => void
  isOpen: () => boolean
  refreshSkins: (skins: SkinInfo[], selectedId?: string) => void
  setScale: (scale: number) => void
  setMode: (mode: FollowMode) => void
} {
  const backdrop = document.createElement('div')
  backdrop.id = 'panel-backdrop'
  backdrop.hidden = true

  const panel = document.createElement('div')
  panel.id = 'control-panel'
  panel.hidden = true
  panel.innerHTML = `
    <div class="panel-title">桌宠控制</div>
    <label class="panel-row">
      <span class="panel-label">大小</span>
      <input type="range" id="panel-scale" min="${PET_MIN_SCALE}" max="${PET_MAX_SCALE}" step="0.01" />
      <span class="panel-value" id="panel-scale-val"></span>
    </label>
    <fieldset class="panel-fieldset">
      <legend>跟拍模式</legend>
      <div class="panel-modes" id="panel-modes"></div>
      <p class="panel-hint" id="panel-mode-hint"></p>
    </fieldset>
    <label class="panel-row">
      <span class="panel-label">换肤</span>
      <select id="panel-skin"></select>
    </label>
    <div class="panel-actions">
      <button type="button" id="panel-flip">转身 180°</button>
      <button type="button" id="panel-status">隐藏状态栏</button>
    </div>
  `

  document.body.appendChild(backdrop)
  document.body.appendChild(panel)

  const scaleInput = panel.querySelector<HTMLInputElement>('#panel-scale')!
  const scaleVal = panel.querySelector('#panel-scale-val')!
  const modesEl = panel.querySelector('#panel-modes')!
  const modeHint = panel.querySelector('#panel-mode-hint')!
  const skinSelect = panel.querySelector<HTMLSelectElement>('#panel-skin')!
  const flipBtn = panel.querySelector<HTMLButtonElement>('#panel-flip')!
  const statusBtn = panel.querySelector<HTMLButtonElement>('#panel-status')!

  let open = false
  let statusVisible = opts.initialStatusVisible
  let scaleTimer: ReturnType<typeof setTimeout> | null = null

  const formatScale = (s: number): string => `${Math.round(s * 100)}%`

  const updateScaleLabel = (s: number): void => {
    scaleVal.textContent = formatScale(s)
  }

  const buildModes = (active: FollowMode): void => {
    modesEl.innerHTML = ''
    modeHint.textContent = MODE_HINTS[active]
    for (const mode of ['demo', 'weak', 'strong'] as FollowMode[]) {
      const id = `panel-mode-${mode}`
      const label = document.createElement('label')
      label.className = 'panel-mode'
      label.innerHTML = `<input type="radio" name="follow-mode" id="${id}" value="${mode}" /> ${MODE_LABELS[mode]}`
      const input = label.querySelector('input')!
      input.checked = mode === active
      input.addEventListener('change', () => {
        if (input.checked) {
          modeHint.textContent = MODE_HINTS[mode]
          opts.onModeChange(mode)
        }
      })
      modesEl.appendChild(label)
    }
  }

  const buildSkins = (skins: SkinInfo[], selectedId?: string): void => {
    skinSelect.innerHTML = ''
    for (const skin of skins) {
      const opt = document.createElement('option')
      opt.value = skin.id
      opt.textContent = skin.name
      if (skin.id === selectedId) opt.selected = true
      skinSelect.appendChild(opt)
    }
  }

  scaleInput.value = String(opts.initialScale)
  updateScaleLabel(opts.initialScale)
  buildModes(opts.initialMode)
  buildSkins(opts.initialSkins, opts.initialSkinId)

  const syncStatusBtn = (): void => {
    statusBtn.textContent = statusVisible ? '隐藏状态栏' : '显示状态栏'
  }
  syncStatusBtn()

  const positionPanel = (clientX: number, clientY: number): void => {
    const pad = 8
    const rect = panel.getBoundingClientRect()
    let left = clientX
    let top = clientY
    if (left + rect.width > window.innerWidth - pad) {
      left = window.innerWidth - rect.width - pad
    }
    if (top + rect.height > window.innerHeight - pad) {
      top = window.innerHeight - rect.height - pad
    }
    left = Math.max(pad, left)
    top = Math.max(pad, top)
    panel.style.left = `${left}px`
    panel.style.top = `${top}px`
  }

  const notifyOpen = (next: boolean): void => {
    open = next
    backdrop.hidden = !open
    panel.hidden = !open
    opts.onOpenChange(open)
  }

  const close = (): void => {
    if (!open) return
    notifyOpen(false)
  }

  const openAt = (clientX: number, clientY: number): void => {
    notifyOpen(true)
    positionPanel(clientX, clientY)
    void window.pet?.setIgnoreMouse(false)
  }

  scaleInput.addEventListener('input', () => {
    const scale = Number(scaleInput.value)
    updateScaleLabel(scale)
    opts.onScaleChange(scale)
    if (scaleTimer) clearTimeout(scaleTimer)
    scaleTimer = setTimeout(() => {
      void window.pet?.setPetScale(scale)
    }, 16)
  })

  scaleInput.addEventListener('change', () => {
    if (scaleTimer) clearTimeout(scaleTimer)
    void window.pet?.setPetScale(Number(scaleInput.value))
  })

  skinSelect.addEventListener('change', () => {
    opts.onSkinChange(skinSelect.value)
  })

  flipBtn.addEventListener('click', () => {
    opts.onFlip()
  })

  statusBtn.addEventListener('click', () => {
    statusVisible = !statusVisible
    syncStatusBtn()
    opts.onStatusToggle(statusVisible)
  })

  backdrop.addEventListener('mousedown', (e) => {
    e.stopPropagation()
    close()
  })

  panel.addEventListener('mousedown', (e) => e.stopPropagation())
  panel.addEventListener('contextmenu', (e) => e.preventDefault())

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close()
  }

  const onContextMenu = (e: MouseEvent): void => {
    e.preventDefault()
    openAt(e.clientX, e.clientY)
  }

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('contextmenu', onContextMenu)

  return {
    openAt,
    close,
    isOpen: () => open,
    refreshSkins: (skins, selectedId) => buildSkins(skins, selectedId),
    setScale: (scale) => {
      scaleInput.value = String(scale)
      updateScaleLabel(scale)
    },
    setMode: (mode) => buildModes(mode)
  }
}
