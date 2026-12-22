import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

// Plotly needs a real canvas/WebGL context; charts are not under test, the data
// handed to them is. Stub the module so pages render their surrounding UI in jsdom.
vi.mock('plotly.js-dist-min', () => ({
  default: {
    react: vi.fn().mockResolvedValue(undefined),
    newPlot: vi.fn().mockResolvedValue(undefined),
    purge: vi.fn(),
    Plots: { resize: vi.fn() },
  },
}))

// Node 26 exposes an inert global `localStorage` unless --localstorage-file is
// passed, which shadows jsdom's own implementation. Install a small in-memory
// Storage so app code and tests share one working API.
function createMemoryStorage() {
  const data = new Map()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key) => (data.has(String(key)) ? data.get(String(key)) : null),
    setItem: (key, value) => data.set(String(key), String(value)),
    removeItem: (key) => data.delete(String(key)),
    key: (index) => Array.from(data.keys())[index] ?? null,
  }
}

if (!window.localStorage) {
  const storage = createMemoryStorage()
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true })
}

// jsdom lacks these browser APIs used by layout components.
if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
}

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

if (!window.scrollTo) {
  window.scrollTo = () => {}
}
