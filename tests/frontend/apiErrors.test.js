import { describe, expect, it } from 'vitest'
import { ApiError, normalizeError, resolveApiBaseUrl } from '../../frontend/src/services/api'

describe('API base URL resolution', () => {
  it('defaults to the relative /api prefix when VITE_API_URL is unset or blank', () => {
    expect(resolveApiBaseUrl(undefined)).toBe('/api')
    expect(resolveApiBaseUrl('')).toBe('/api')
    expect(resolveApiBaseUrl('   ')).toBe('/api')
  })

  it('accepts a bare backend origin and appends /api once', () => {
    expect(resolveApiBaseUrl('https://api.example.com')).toBe('https://api.example.com/api')
    expect(resolveApiBaseUrl('https://api.example.com/')).toBe('https://api.example.com/api')
  })

  it('does not duplicate /api when it is already present', () => {
    expect(resolveApiBaseUrl('https://api.example.com/api')).toBe('https://api.example.com/api')
    expect(resolveApiBaseUrl('https://api.example.com/api/')).toBe('https://api.example.com/api')
    expect(resolveApiBaseUrl('/api')).toBe('/api')
  })
})

describe('API error normalisation', () => {
  it('keeps an existing ApiError untouched', () => {
    const original = new ApiError({ code: 'SINGULAR_MATRIX', message: 'Singular', status: 422 })
    expect(normalizeError(original)).toBe(original)
    expect(new ApiError({})).toMatchObject({ code: 'UNKNOWN_ERROR', message: 'Unexpected error.', details: {}, status: 0 })
  })

  it('unwraps the backend envelope {detail: {code, message, details}}', () => {
    const error = normalizeError({
      response: {
        status: 422,
        data: { detail: { code: 'MATRIX_NOT_SQUARE', message: 'A must be square.', details: { shape: [2, 3] } } },
      },
    })
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      code: 'MATRIX_NOT_SQUARE',
      message: 'A must be square.',
      details: { shape: [2, 3] },
      status: 422,
    })
  })

  it('falls back to HTTP status codes when the detail is missing or a plain string', () => {
    expect(normalizeError({ response: { status: 404, data: { detail: 'Not found' } } })).toMatchObject({
      code: 'HTTP_404',
      message: 'Not found',
      status: 404,
    })
    expect(normalizeError({ response: { status: 500, data: {} } })).toMatchObject({
      code: 'HTTP_500',
      message: 'Request failed with status 500.',
      status: 500,
    })
    expect(
      normalizeError({ response: { status: 422, data: { detail: { message: 'No code supplied' } } } }),
    ).toMatchObject({ code: 'HTTP_422', message: 'No code supplied', details: {} })
  })

  it('converts FastAPI validation error arrays into a VALIDATION_ERROR', () => {
    const error = normalizeError({
      response: {
        status: 422,
        data: { detail: [{ loc: ['body', 'A'], msg: 'field required', type: 'missing' }] },
      },
    })
    expect(error).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed.',
      status: 422,
    })
    expect(error.details.errors).toHaveLength(1)
  })

  it('distinguishes timeouts from an unreachable backend', () => {
    expect(normalizeError({ code: 'ECONNABORTED' })).toMatchObject({ code: 'TIMEOUT' })
    const offline = normalizeError(new Error('Network Error'))
    expect(offline.code).toBe('NETWORK_ERROR')
    expect(offline.message).toMatch(/not reachable/i)
    expect(offline.message).toMatch(/uvicorn/)
  })
})
