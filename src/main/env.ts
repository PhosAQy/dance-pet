import { app } from 'electron'

export const is = {
  get dev(): boolean {
    return !app.isPackaged
  },
  mac: process.platform === 'darwin',
  win: process.platform === 'win32'
}
