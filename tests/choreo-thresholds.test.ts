import { CHOREO_HYSTERESIS, CHOREO_THRESHOLDS, isMusicalEnough, wantsDanceForMode } from '../src/shared/choreo'
import { DEFAULT_CHOREO_CONFIG } from '../src/shared/clip'
import {
  pickFullDance,
  listFullDances,
  listDancesByTempo,
  scoreDanceForSong,
  tempoBandFromBpm,
  shouldSwitchDance
} from '../src/renderer/src/runtime/dances'
import type { ClipMeta } from '../src/shared/clip'
import assert from 'node:assert/strict'
import test from 'node:test'

const SAMPLE_DANCES: ClipMeta[] = [
  {
    id: 'dance_rumba',
    assetKey: 'dance_rumba',
    tags: ['groove'],
    energyMin: 0.15,
    energyMax: 0.5,
    refBPM: 95,
    bpmMin: 75,
    bpmMax: 105,
    tempoBand: 'slow',
    loop: true,
    durationBeats: 32,
    durationSec: 16
  },
  {
    id: 'dance_twist',
    assetKey: 'dance_twist',
    tags: ['groove'],
    energyMin: 0.2,
    energyMax: 0.55,
    refBPM: 110,
    bpmMin: 100,
    bpmMax: 120,
    tempoBand: 'mid',
    loop: true,
    durationBeats: 24,
    durationSec: 12
  },
  {
    id: 'dance_thriller',
    assetKey: 'dance_thriller',
    tags: ['groove'],
    energyMin: 0.3,
    energyMax: 0.8,
    refBPM: 118,
    bpmMin: 105,
    bpmMax: 130,
    tempoBand: 'mid',
    loop: true,
    durationBeats: 40,
    durationSec: 20
  },
  {
    id: 'dance_hiphop',
    assetKey: 'dance_hiphop',
    tags: ['groove', 'hype'],
    energyMin: 0.4,
    energyMax: 0.85,
    refBPM: 124,
    bpmMin: 114,
    bpmMax: 136,
    tempoBand: 'up',
    loop: true,
    durationBeats: 40,
    durationSec: 20
  },
  {
    id: 'dance_samba',
    assetKey: 'dance_samba',
    tags: ['hype'],
    energyMin: 0.5,
    energyMax: 1,
    refBPM: 132,
    bpmMin: 124,
    bpmMax: 155,
    tempoBand: 'fast',
    loop: true,
    durationBeats: 48,
    durationSec: 18
  }
]

test('choreo musicality threshold blocks dance for podcasts', () => {
  assert.ok(0.2 < CHOREO_THRESHOLDS.musicalityMin)
})

test('hysteresis defaults are 1s', () => {
  assert.equal(CHOREO_HYSTERESIS.enterDelayMs, 1000)
  assert.equal(CHOREO_HYSTERESIS.exitDelayMs, 1000)
  assert.equal(CHOREO_HYSTERESIS.demoEnterDelayMs, 1000)
  assert.equal(DEFAULT_CHOREO_CONFIG.enterDelayMs, 1000)
  assert.equal(DEFAULT_CHOREO_CONFIG.demoEnterDelayMs, 1000)
})

test('tempoBandFromBpm classifies slow/mid/up/fast', () => {
  assert.equal(tempoBandFromBpm(90), 'slow')
  assert.equal(tempoBandFromBpm(110), 'mid')
  assert.equal(tempoBandFromBpm(125), 'up')
  assert.equal(tempoBandFromBpm(140), 'fast')
})

test('pickFullDance is randomized among BPM-matching candidates', () => {
  const ids = new Set<string>()
  for (let i = 0; i < 40; i++) {
    ids.add(pickFullDance(SAMPLE_DANCES, { bpm: 112, energy: 0.5 }).id)
  }
  // Mid band has twist + thriller — expect more than one id over many rolls
  assert.ok(ids.size >= 2, `expected variety, got ${[...ids]}`)
})

test('slow BPM still prefers rumba over samba on average', () => {
  let rumba = 0
  let samba = 0
  // Energy inside rumba's window so BPM/band preference is measurable
  for (let i = 0; i < 40; i++) {
    const id = pickFullDance(SAMPLE_DANCES, { bpm: 92, energy: 0.35 }).id
    if (id === 'dance_rumba') rumba++
    if (id === 'dance_samba') samba++
  }
  assert.ok(rumba > samba, `rumba=${rumba} samba=${samba}`)
})

test('shouldSwitchDance true when BPM leaves wide window', () => {
  const rumba = SAMPLE_DANCES[0]!
  // Far outside even 2×-widened ranges
  assert.equal(shouldSwitchDance(rumba, { bpm: 200, energy: 0.4 }), true)
})

test('listDancesByTempo groups catalog', () => {
  assert.ok(listDancesByTempo(SAMPLE_DANCES, 'slow').some((d) => d.id === 'dance_rumba'))
  assert.ok(listFullDances(SAMPLE_DANCES).length === 5)
  assert.ok(scoreDanceForSong(SAMPLE_DANCES[0]!, { bpm: 95, energy: 0.4 }) > 0.5)
})

test('weak/strong gate helpers still work', () => {
  assert.equal(wantsDanceForMode('weak', true, { musicality: 0, energy: 0 }, false), true)
  assert.ok(isMusicalEnough({ musicality: 0.4, energy: 0.4 }))
})
