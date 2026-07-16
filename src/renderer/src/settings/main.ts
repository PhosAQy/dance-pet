const hideOnFullscreen = document.getElementById('hideOnFullscreen') as HTMLInputElement
const autoLaunch = document.getElementById('autoLaunch') as HTMLInputElement
const autoUpdate = document.getElementById('autoUpdate') as HTMLInputElement
const saveBtn = document.getElementById('save') as HTMLButtonElement
const checkBtn = document.getElementById('checkUpdate') as HTMLButtonElement
const statusEl = document.getElementById('status')!

function setStatus(text: string): void {
  statusEl.textContent = text
}

async function load(): Promise<void> {
  const s = await window.pet?.getSettings()
  if (!s) return
  hideOnFullscreen.checked = s.hideOnFullscreen
  autoLaunch.checked = s.autoLaunch
  autoUpdate.checked = s.autoUpdate
}

saveBtn.addEventListener('click', () => {
  void (async () => {
    await window.pet?.setSettings({
      hideOnFullscreen: hideOnFullscreen.checked,
      autoLaunch: autoLaunch.checked,
      autoUpdate: autoUpdate.checked
    })
    setStatus('已保存')
  })()
})

checkBtn.addEventListener('click', () => {
  setStatus('检查中…')
  void window.pet?.checkUpdate().then(() => {
    setStatus('检查完成（见系统对话框）')
  })
})

window.pet?.onUpdateStatus(({ phase, error }) => {
  if (phase === 'checking') setStatus('正在检查更新…')
  else if (phase === 'available') setStatus('发现新版本')
  else if (phase === 'not-available') setStatus('已是最新版本')
  else if (phase === 'error') setStatus(`更新错误: ${error}`)
})

void load()
