/// <reference lib="webworker" />

const FFT_SIZE = 2048
const HOP = 1024
const FLUX_HISTORY = 43

/** In-place radix-2 Cooley–Tukey FFT (real input → magnitude bins). */
function fftMag(input: Float32Array, mag: Float32Array): void {
  const n = input.length
  const re = new Float32Array(n)
  const im = new Float32Array(n)
  re.set(input)

  let j = 0
  for (let i = 1; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const tr = re[i]!
      re[i] = re[j]!
      re[j] = tr
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len
    const wlenRe = Math.cos(ang)
    const wlenIm = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let wRe = 1
      let wIm = 0
      for (let k = 0; k < len / 2; k++) {
        const uRe = re[i + k]!
        const uIm = im[i + k]!
        const vRe = re[i + k + len / 2]! * wRe - im[i + k + len / 2]! * wIm
        const vIm = re[i + k + len / 2]! * wIm + im[i + k + len / 2]! * wRe
        re[i + k] = uRe + vRe
        im[i + k] = uIm + vIm
        re[i + k + len / 2] = uRe - vRe
        im[i + k + len / 2] = uIm - vIm
        const nextWRe = wRe * wlenRe - wIm * wlenIm
        wIm = wRe * wlenIm + wIm * wlenRe
        wRe = nextWRe
      }
    }
  }

  const half = n / 2
  for (let i = 0; i < half; i++) {
    mag[i] = Math.sqrt(re[i]! * re[i]! + im[i]! * im[i]!)
  }
}

class FeatureProcessor extends AudioWorkletProcessor {
  private ring = new Float32Array(FFT_SIZE)
  private ringPos = 0
  private prevMag = new Float32Array(FFT_SIZE / 2)
  private window = new Float32Array(FFT_SIZE)
  private mag = new Float32Array(FFT_SIZE / 2)
  private fluxHist: number[] = []
  private lastFlux = 0
  private energyNorm = 0

  constructor() {
    super()
    for (let i = 0; i < FFT_SIZE; i++) {
      this.window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)))
    }
  }

  private emitFeatures(flux: number, energy: number, flatness: number, fluxVariance: number): void {
    const mean =
      this.fluxHist.length > 0
        ? this.fluxHist.reduce((a, b) => a + b, 0) / this.fluxHist.length
        : flux
    const threshold = mean + Math.sqrt(fluxVariance) * 0.85
    const onset = flux > threshold && flux > this.lastFlux * 1.05
    this.lastFlux = flux

    this.port.postMessage({
      type: 'features',
      flux,
      energy,
      flatness,
      fluxVariance,
      onset,
      timestamp: currentTime
    })
  }

  process(inputs: Float32Array[][]): boolean {
    const ch = inputs[0]?.[0]
    if (!ch) return true

    for (let i = 0; i < ch.length; i++) {
      this.ring[this.ringPos] = ch[i]!
      this.ringPos++
      if (this.ringPos < FFT_SIZE) continue

      const frame = new Float32Array(FFT_SIZE)
      for (let k = 0; k < FFT_SIZE; k++) {
        frame[k] = this.ring[k]! * this.window[k]!
      }
      // slide hop
      this.ring.copyWithin(0, HOP)
      this.ringPos = FFT_SIZE - HOP

      fftMag(frame, this.mag)

      let flux = 0
      let energy = 0
      let geo = 0
      let arith = 0
      for (let b = 2; b < this.mag.length - 2; b++) {
        const cur = this.mag[b]!
        const prev = this.prevMag[b]!
        const d = cur - prev
        if (d > 0) flux += d
        energy += cur
        geo += Math.log(Math.max(1e-9, cur))
        arith += cur
        this.prevMag[b] = cur
      }
      flux /= this.mag.length
      energy /= this.mag.length

      this.energyNorm = Math.max(this.energyNorm * 0.995, energy)
      const normEnergy = this.energyNorm > 1e-6 ? energy / this.energyNorm : 0

      const flatness = Math.exp(geo / (this.mag.length - 4)) / (arith / (this.mag.length - 4) + 1e-9)

      this.fluxHist.push(flux)
      if (this.fluxHist.length > FLUX_HISTORY) this.fluxHist.shift()
      const mean = this.fluxHist.reduce((a, b) => a + b, 0) / this.fluxHist.length
      const fluxVariance =
        this.fluxHist.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, this.fluxHist.length)

      this.emitFeatures(flux, normEnergy, flatness, fluxVariance)
    }

    return true
  }
}

registerProcessor('pet-feature-processor', FeatureProcessor)

export {}
