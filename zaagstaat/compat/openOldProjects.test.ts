/**
 * Release gate: every project students saved with an earlier version must still
 * open. Each sample goes through the real API worker, client and store:
 * open by code → compare → recalculate → save → open again.
 *
 * Never edit or delete a sample to make this pass. See README.md.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker, { type Env } from '../worker/src/index'
import { optimizeStripsH, optimizeStripsV } from '../src/lib/guillotine'
import { loadProject } from '../src/lib/session'
import type { Part, Project, StockPanel } from '../src/lib/types'
import { useProjectStore } from '../src/store/useProjectStore'

const SAMPLES = new URL('./samples/', import.meta.url)

/** Formats that already failed to open when this gate was introduced. */
const KNOWN_BROKEN = new Set(['v1.0'])
/** Samples that hold no finished parts list, or are too large to calculate. */
const NOT_CALCULATED = new Set(['v1.6.2-unfinished', 'v1.6.2-limits'])

const names = readdirSync(SAMPLES)
  .filter(file => file.endsWith('.json'))
  .map(file => file.replace(/\.json$/, ''))

const read = (name: string) => readFileSync(new URL(`${name}.json`, SAMPLES), 'utf8')

/** Parts have referred to their sheet by label and by id; compare the sheet itself. */
function withSheetIds(parts: Part[], stock: StockPanel[]) {
  return parts.map(part => ({
    ...part,
    material: stock.find(s => s.id === part.material || s.label === part.material)?.id ?? part.material,
  }))
}

const content = (p: Project) => ({
  sessionCode: p.sessionCode,
  projectName: p.projectName,
  stockPanels: p.stockPanels,
  parts: withSheetIds(p.parts, p.stockPanels),
  settings: p.settings,
  lastResult: p.lastResult,
})

let kv: Map<string, string>

beforeEach(() => {
  vi.useFakeTimers()
  kv = new Map()
  const env = {
    ALLOWED_ORIGIN: '*',
    HETZNER_ORIGIN: '',
    PROJECTS: {
      get: async (key: string) => kv.get(key) ?? null,
      put: async (key: string, value: string) => { kv.set(key, value) },
    },
  } as unknown as Env
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
    worker.fetch(new Request(new URL(new URL(url, 'https://api.test').pathname, 'https://api.test'), {
      method: init?.method, headers: init?.headers, body: init?.body,
    }), env))
})

afterEach(() => {
  useProjectStore.getState().startNew()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function open(code: string) {
  useProjectStore.getState().startNew()
  useProjectStore.getState().loadFromRemote(await loadProject(code))
  return useProjectStore.getState()
}

async function roundTrip(name: string) {
  const saved = JSON.parse(read(name)) as Project
  kv.set(saved.sessionCode, read(name))

  // 1. Opens by code with nothing lost or changed, including the cutting plan
  const opened = await open(saved.sessionCode)
  expect(content(opened)).toEqual(content(saved))
  if (saved.allResults) expect(opened.allResults).toEqual(saved.allResults)
  expect(opened.activeResultIndex).toBe(saved.activeResultIndex ?? 0)

  // 2. Can be recalculated: every part still finds its sheet and gets a place
  if (!NOT_CALCULATED.has(name)) {
    const { parts, stockPanels, settings } = opened
    const results = [
      optimizeStripsH(parts, stockPanels, settings),
      optimizeStripsV(parts, stockPanels, settings),
    ]
    for (const result of results) {
      expect(result.unplacedPartIds).toEqual([])
      expect(result.placements).toHaveLength(parts.reduce((sum, p) => sum + p.qty, 0))
    }
    opened.setResults(results)
  } else {
    opened.scheduleSave()
  }

  // 3. The current server accepts the save
  const before = content(useProjectStore.getState())
  await vi.advanceTimersByTimeAsync(2_000)
  expect(useProjectStore.getState().saveError).toBeNull()
  expect(useProjectStore.getState().saveStatus).toBe('saved')

  // 4. Opens again after that save
  expect(content(await open(saved.sessionCode))).toEqual(before)
}

describe('projects saved with earlier versions', () => {
  it('has samples to test', () => {
    expect(names.length).toBeGreaterThanOrEqual(8)
  })

  for (const name of names) {
    if (KNOWN_BROKEN.has(name)) {
      // Turns red once this format opens again: then remove it from KNOWN_BROKEN.
      it.fails(`${name} (known: does not open)`, () => roundTrip(name))
    } else {
      it(`${name} opens, recalculates, saves and reopens`, () => roundTrip(name))
    }
  }
})
