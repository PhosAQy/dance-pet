import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import { cpSync, existsSync, mkdirSync } from 'fs'
import { resolve } from 'path'

function copyDirIfExists(from: string, to: string): void {
  if (!existsSync(from)) return
  mkdirSync(to, { recursive: true })
  cpSync(from, to, { recursive: true })
}

export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin(),
      {
        name: 'copy-mediaremote-adapter',
        closeBundle() {
          const from = resolve('src/main/media/mediaremote')
          const to = resolve('out/main/mediaremote')
          copyDirIfExists(from, to)
        }
      }
    ],
    resolve: {
      alias: {
        '@main': resolve('src/main'),
        '@shared': resolve('src/shared')
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('src/shared')
      }
    }
  },
  renderer: {
    publicDir: resolve('resources'),
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
          settings: resolve('src/renderer/settings.html')
        }
      }
    }
  }
})
