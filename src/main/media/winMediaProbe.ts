import { execFile } from 'child_process'
import { promisify } from 'util'
import type { NowPlayingState } from '@shared/media'

const execFileAsync = promisify(execFile)

const SILENT: NowPlayingState = {
  isPlaying: false,
  title: '',
  artist: '',
  source: '',
  probe: 'none',
  updatedAt: 0
}

/**
 * Windows SMTC probe via PowerShell + GlobalSystemMediaTransportControlsSessionManager.
 * Requires Windows 10 1809+. Falls back to silent on error.
 */
export async function probeWinNowPlaying(): Promise<NowPlayingState> {
  const ps = `
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
Function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media,ContentType=WindowsRuntime] | Out-Null
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$session = $mgr.GetCurrentSession()
if ($null -eq $session) { exit 1 }
$props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.MediaProperties.MusicDisplayProperties])
$playback = $session.GetPlaybackInfo()
$status = $playback.PlaybackStatus
$playing = ($status -eq 4)
$title = if ($props.Title) { $props.Title } else { '' }
$artist = if ($props.Artist) { $props.Artist } else { '' }
$src = if ($session.SourceAppUserModelId) { $session.SourceAppUserModelId } else { 'SMTC' }
Write-Output ($playing.ToString().ToLower() + '|' + $title + '|' + $artist + '|' + $src)
`

  try {
    const { stdout, stderr } = await execFileAsync(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { timeout: 5000, windowsHide: true, maxBuffer: 1024 * 256 }
    )
    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
    const line = lines.pop()
    if (!line || line.includes('Cannot') || /Exception|Error/i.test(stderr)) {
      return { ...SILENT, updatedAt: Date.now() }
    }
    const parts = line.split('|')
    if (parts.length < 4) return { ...SILENT, updatedAt: Date.now() }
    const [playingStr, title = '', artist = '', source = ''] = parts
    return {
      isPlaying: playingStr === 'true',
      title,
      artist,
      source: source || 'SMTC',
      probe: 'smtc',
      updatedAt: Date.now()
    }
  } catch (err) {
    console.warn('[winMediaProbe] SMTC probe failed', err)
    return { ...SILENT, updatedAt: Date.now() }
  }
}
