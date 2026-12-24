import axios from 'axios'

/**
 * Thin client for the STRUCTURA FastAPI backend.
 *
 * Every endpoint returns the full result object (numbers, matrices, steps and a
 * `verification` block). Errors follow one envelope:
 *   HTTP 4xx/5xx  { detail: { code, message, details } }
 * and are normalised into an ApiError instance.
 */

/**
 * Resolve the API base URL from VITE_API_URL.
 *
 * VITE_API_URL is baked into the browser bundle at build/start time. It may be
 * either a full backend origin (https://api.example.com) or an origin that
 * already ends in /api (https://api.example.com/api) — both resolve to the
 * same `/api` prefix the backend mounts every route under. When unset, the
 * relative `/api` is used: in development Vite proxies it to the backend
 * (see vite.config.js), and on a same-origin deployment it hits that origin.
 */
export function resolveApiBaseUrl(raw) {
  const value = String(raw ?? '').trim().replace(/\/+$/, '')
  if (!value) return '/api'
  return value.endsWith('/api') ? value : `${value}/api`
}

const BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_URL)

const http = axios.create({
  baseURL: BASE_URL,
  timeout: 45000,
  headers: { 'Content-Type': 'application/json' },
})

export class ApiError extends Error {
  constructor({ code = 'UNKNOWN_ERROR', message = 'Unexpected error.', details = {}, status = 0 }) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.details = details || {}
    this.status = status
  }
}

export function normalizeError(error) {
  if (error instanceof ApiError) return error
  const response = error?.response
  if (response) {
    const detail = response.data?.detail
    if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
      return new ApiError({
        code: detail.code || `HTTP_${response.status}`,
        message: detail.message || `Request failed with status ${response.status}.`,
        details: detail.details || {},
        status: response.status,
      })
    }
    if (typeof detail === 'string') {
      return new ApiError({ code: `HTTP_${response.status}`, message: detail, status: response.status })
    }
    if (Array.isArray(detail)) {
      return new ApiError({
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: { errors: detail },
        status: response.status,
      })
    }
    return new ApiError({
      code: `HTTP_${response.status}`,
      message: `Request failed with status ${response.status}.`,
      status: response.status,
    })
  }
  if (error?.code === 'ECONNABORTED') {
    return new ApiError({
      code: 'TIMEOUT',
      message: 'The STRUCTURA API did not answer in time. Try a smaller problem or retry.',
    })
  }
  return new ApiError({
    code: 'NETWORK_ERROR',
    message:
      'The STRUCTURA API is not reachable. Start the backend (uvicorn app.main:app --reload --port 8000 in the backend folder) and try again.',
  })
}

async function request(promise) {
  try {
    const response = await promise
    return response.data
  } catch (error) {
    throw normalizeError(error)
  }
}

const api = {
  // --- meta -------------------------------------------------------------------------
  health: () => request(http.get('/health')),
  overview: () => request(http.get('/overview')),
  templates: () => request(http.get('/templates')),
  template: (id) => request(http.get(`/templates/${encodeURIComponent(id)}`)),

  // --- structures -------------------------------------------------------------------
  listStructures: () => request(http.get('/structures')),
  getStructure: (id) => request(http.get(`/structures/${encodeURIComponent(id)}`)),
  createStructure: (payload) => request(http.post('/structures', payload)),
  updateStructure: (id, payload) => request(http.put(`/structures/${encodeURIComponent(id)}`, payload)),
  deleteStructure: (id) => request(http.delete(`/structures/${encodeURIComponent(id)}`)),
  analyzeSaved: (id) => request(http.post(`/structures/${encodeURIComponent(id)}/analyze`)),

  // --- analysis ---------------------------------------------------------------------
  analyze: (structure, options = {}) =>
    request(
      http.post('/analyze', {
        structure,
        ...(options.tol !== undefined ? { tol: options.tol } : {}),
        ...(options.verify_tol !== undefined ? { verify_tol: options.verify_tol } : {}),
      }),
    ),
  validate: (structure) => request(http.post('/validate', { structure })),

  // --- forces -----------------------------------------------------------------------
  forces: (payload) => request(http.post('/forces', payload)),

  // --- linear systems ---------------------------------------------------------------
  gaussian: (payload) => request(http.post('/solve/gaussian', payload)),
  gaussJordan: (payload) => request(http.post('/solve/gauss-jordan', payload)),
  lu: (payload) => request(http.post('/solve/lu', payload)),
  iterative: (payload) => request(http.post('/solve/iterative', payload)),
  compare: (payload) => request(http.post('/solve/compare', payload)),

  // --- matrix / transformation ------------------------------------------------------
  matrixAnalyze: (payload) => request(http.post('/matrix/analyze', payload)),
  transformPresets: () => request(http.get('/transform/presets')),
  transform: (payload) => request(http.post('/transform', payload)),

  // --- eigen / svd ------------------------------------------------------------------
  eigen: (payload) => request(http.post('/eigen', payload)),
  svd: (payload) => request(http.post('/svd', payload)),

  // --- verification -----------------------------------------------------------------
  verify: (payload) => request(http.post('/verify', payload)),

  // --- polynomials / reciprocal equations -------------------------------------------
  polynomialAnalyze: (payload) => request(http.post('/polynomial/analyze', payload)),
  polynomialForm: (payload) => request(http.post('/polynomial/form', payload)),
  polynomialTransform: (payload) => request(http.post('/polynomial/transform', payload)),
  reciprocalRecognize: (payload) => request(http.post('/reciprocal/recognize', payload)),
  reciprocalSolve: (payload) => request(http.post('/reciprocal/solve', payload)),
  reciprocalClosure: (payload) => request(http.post('/reciprocal/closure', payload)),
}

export default api
