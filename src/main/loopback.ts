import { session, desktopCapturer } from 'electron'

/**
 * Electron 39+ loopback: satisfy getDisplayMedia with system audio.
 * Video track is minimal and should be stopped immediately in renderer.
 */
export function setupLoopbackCapture(): void {
  const ses = session.defaultSession

  ses.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1, height: 1 }
      })
      const source = sources[0]
      if (source) {
        callback({ video: source, audio: 'loopback' })
      } else {
        callback({})
      }
    } catch {
      callback({})
    }
  })
}
