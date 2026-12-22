import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import fixtures from './fixtures/apiFixtures.json'
import { renderWithProviders } from './helpers'

vi.mock('../../frontend/src/services/api', () => ({
  default: {
    polynomialAnalyze: vi.fn(),
    polynomialForm: vi.fn(),
    polynomialTransform: vi.fn(),
    reciprocalRecognize: vi.fn(),
    reciprocalSolve: vi.fn(),
    reciprocalClosure: vi.fn(),
    svd: vi.fn(),
    eigen: vi.fn(),
    transform: vi.fn(),
    transformPresets: vi.fn(),
    overview: vi.fn(),
    health: vi.fn(),
  },
}))

import api from '../../frontend/src/services/api'
import { PolynomialPage } from '../../frontend/src/pages/PolynomialPage'
import { ReciprocalPage } from '../../frontend/src/pages/ReciprocalPage'
import { SvdStudioPage } from '../../frontend/src/pages/SvdStudioPage'
import { SyllabusMappingPage } from '../../frontend/src/pages/SyllabusMappingPage'
import { EigenPage } from '../../frontend/src/pages/EigenPage'
import { TransformationsPage } from '../../frontend/src/pages/TransformationsPage'

const WAIT = { timeout: 4000 }

beforeEach(() => {
  vi.clearAllMocks()
  api.polynomialAnalyze.mockResolvedValue(fixtures.polynomial)
  api.polynomialForm.mockResolvedValue(fixtures.poly_form)
  api.polynomialTransform.mockResolvedValue(fixtures.poly_transform)
  api.reciprocalRecognize.mockResolvedValue(fixtures.reciprocal_recognize)
  api.reciprocalSolve.mockResolvedValue(fixtures.reciprocal_solve)
  api.reciprocalClosure.mockResolvedValue(fixtures.reciprocal_closure)
  api.svd.mockResolvedValue(fixtures.svd)
  api.eigen.mockResolvedValue(fixtures.eigen)
  api.transform.mockResolvedValue(fixtures.transform)
  api.transformPresets.mockResolvedValue(fixtures.transformPresets)
  api.overview.mockResolvedValue(fixtures.overview)
  api.health.mockResolvedValue(fixtures.health)
})

describe('<PolynomialPage />', () => {
  it('auto-analyses the default cubic: exact roots, factored form, Vieta checks and honest reciprocal banner', async () => {
    renderWithProviders(<PolynomialPage />)

    await waitFor(
      () => expect(api.polynomialAnalyze).toHaveBeenCalledWith({ coeffs: [1, -9, 23, -15], variable: 'x', tol: 1e-9 }),
      WAIT,
    )
    expect(await screen.findByText('x³ − 9x² + 23x − 15 = 0', {}, WAIT)).toBeInTheDocument()
    expect(screen.getByText(/\(x − 1\)\(x − 3\)\(x − 5\)/)).toBeInTheDocument()
    expect(screen.getByText('Not a reciprocal equation')).toBeInTheDocument()
    expect(screen.getByText(/NOT a reciprocal equation/)).toBeInTheDocument()

    const panel = screen.getByRole('heading', { name: 'Independent root verification' }).closest('section')
    expect(within(panel).getByText('Verified')).toBeInTheDocument()
    expect(within(panel).getByText('Every root satisfies p(r) = 0')).toBeInTheDocument()
    expect(screen.getByText("Vieta's formulas")).toBeInTheDocument()
    expect(screen.queryByText('Verification failed')).not.toBeInTheDocument()
  })

  it('flags a palindromic polynomial as reciprocal and offers the reciprocal solver', async () => {
    api.polynomialAnalyze.mockResolvedValue({
      ...fixtures.polynomial,
      reciprocal_recognition: {
        ...fixtures.reciprocal_recognize,
        note: 'The coefficients are palindromic.',
      },
    })
    renderWithProviders(<PolynomialPage />)

    expect(await screen.findByText('Reciprocal equation recognised (palindromic)', {}, WAIT)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Solve as reciprocal/ })).toBeInTheDocument()
    expect(screen.queryByText('Not a reciprocal equation')).not.toBeInTheDocument()
  })

  it('builds a polynomial from prescribed roots and verifies every substituted root', async () => {
    renderWithProviders(<PolynomialPage />)
    await screen.findByText('x³ − 9x² + 23x − 15 = 0', {}, WAIT)

    fireEvent.click(screen.getByRole('tab', { name: /Form from roots/ }))
    await waitFor(() => expect(api.polynomialForm).toHaveBeenCalled(), WAIT)
    expect(await screen.findByText('Polynomial with the prescribed roots', {}, WAIT)).toBeInTheDocument()
    expect(screen.getByText('x³ − 5x² + 17x − 13')).toBeInTheDocument()
    const panel = screen.getByRole('heading', { name: 'Formation verification' }).closest('section')
    expect(within(panel).getByText('Verified')).toBeInTheDocument()
  })

  it('transforms the roots with a shift and shows the mapped-root verification', async () => {
    renderWithProviders(<PolynomialPage />)
    await screen.findByText('x³ − 9x² + 23x − 15 = 0', {}, WAIT)

    fireEvent.click(screen.getByRole('tab', { name: /Transform roots/ }))
    await waitFor(
      () => expect(api.polynomialTransform).toHaveBeenCalledWith({ coeffs: [1, -9, 23, -15], operation: 'shift', value: 2 }),
      WAIT,
    )
    expect(await screen.findByText('Shift roots by h = 2: q(y) = p(y − 2)', {}, WAIT)).toBeInTheDocument()
    expect(screen.getByText('y³ − 15y² + 71y − 105')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Root mapping' })).toBeInTheDocument()
    const panel = screen.getByRole('heading', { name: 'Transformation verification' }).closest('section')
    expect(within(panel).getByText('Verified')).toBeInTheDocument()
  })

  it('keeps the verification failed when the polynomial engine rejects the input', async () => {
    api.polynomialAnalyze.mockRejectedValue({ code: 'ZERO_POLYNOMIAL', message: 'The polynomial is identically zero.', details: {} })
    renderWithProviders(<PolynomialPage />)

    const alert = await screen.findByRole('alert', {}, WAIT)
    expect(alert).toHaveTextContent('Polynomial rejected')
    expect(alert).toHaveTextContent('ZERO_POLYNOMIAL')
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
  })
})

describe('<ReciprocalPage />', () => {
  it('recognises and solves the palindromic quartic with independent root and pairing checks', async () => {
    renderWithProviders(<ReciprocalPage />)

    await waitFor(() => expect(api.reciprocalSolve).toHaveBeenCalled(), WAIT)
    expect(api.reciprocalRecognize).toHaveBeenCalledWith({ coeffs: [3, -16, 26, -16, 3] })
    expect(await screen.findByText('Palindromic (reciprocal) equation', {}, WAIT)).toBeInTheDocument()
    expect(screen.getAllByText(/3x⁴ − 16x³ \+ 26x² − 16x \+ 3 = 0/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Coefficient pair audit')).toBeInTheDocument()

    const panel = screen.getByRole('heading', { name: 'Independent reciprocal verification' }).closest('section')
    expect(within(panel).getByText('Verified')).toBeInTheDocument()
    expect(within(panel).getByText('3/3 checks')).toBeInTheDocument()
    expect(within(panel).queryByText('Verification failed')).not.toBeInTheDocument()
    expect(screen.queryByText('Not a reciprocal equation')).not.toBeInTheDocument()
  })

  it('refuses to solve a non-reciprocal cubic and never calls the reciprocal solver', async () => {
    api.reciprocalRecognize.mockResolvedValue(fixtures.reciprocal_recognize_non)
    renderWithProviders(<ReciprocalPage />)

    expect((await screen.findAllByText('Not a reciprocal equation', {}, WAIT)).length).toBeGreaterThanOrEqual(1)
    expect(api.reciprocalSolve).not.toHaveBeenCalled()
    expect(screen.getByText('is_reciprocal = false')).toBeInTheDocument()
    expect(screen.getByText('Why no solve result is shown')).toBeInTheDocument()
    expect(screen.getByText(/refuses to solve it as a reciprocal equation/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Build the closure q\(x\) instead/ })).toBeInTheDocument()
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
    expect(screen.queryByText('Palindromic (reciprocal) equation')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /not reciprocal\)/ }))
    await waitFor(() => expect(api.reciprocalRecognize).toHaveBeenLastCalledWith({ coeffs: [1, 0, -3, 1] }), WAIT)
    expect(api.reciprocalSolve).not.toHaveBeenCalled()
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
  })

  it('closes a 2×2 matrix characteristic polynomial into a palindromic q without calling p reciprocal', async () => {
    renderWithProviders(<ReciprocalPage />, {
      route: '/reciprocal',
      state: { closureMatrix: [[2, 1], [1, 2]], name: 'Test matrix' },
    })

    await waitFor(() => expect(api.reciprocalClosure).toHaveBeenCalledWith({ matrix: [[2, 1], [1, 2]] }), WAIT)
    expect(api.reciprocalRecognize).not.toHaveBeenCalled()
    expect(await screen.findByText(/Reciprocal closure · characteristic polynomial of a 2×2 matrix/, {}, WAIT)).toBeInTheDocument()
    expect(screen.getByText('q recognised as palindromic')).toBeInTheDocument()
    expect(screen.getAllByText(/λ² − 4λ \+ 3/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(/3x⁴ − 16x³ \+ 26x² − 16x \+ 3/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/No false claim of reciprocity/)).toBeInTheDocument()

    const panel = screen.getByRole('heading', { name: 'Closure verification' }).closest('section')
    expect(within(panel).getByText('Verified')).toBeInTheDocument()
    expect(screen.queryByText('Verification failed')).not.toBeInTheDocument()
  })
})

describe('<SvdStudioPage />', () => {
  it('auto-computes the SVD and shows the verified factors, spectrum, rank and reconstruction checks', async () => {
    renderWithProviders(<SvdStudioPage />)

    await waitFor(
      () => expect(api.svd).toHaveBeenCalledWith({ matrix: [[1, 2], [3, 4], [5, 6]], run_jacobi: true, verify_tol: 1e-8 }),
      WAIT,
    )
    expect(await screen.findByText('The three factors', {}, WAIT)).toBeInTheDocument()
    expect(screen.getByText('U · left singular vectors (columns)')).toBeInTheDocument()
    expect(screen.getByText('Singular value spectrum')).toBeInTheDocument()
    expect(screen.getByText(fixtures.svd.rank_statement)).toBeInTheDocument()
    expect(screen.getAllByText('Reconstruction ‖A − UΣVᵀ‖_F').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Independent reconstruction UΣVᵀ and error matrix')).toBeInTheDocument()

    const panel = screen.getByRole('heading', { name: 'Independent SVD verification' }).closest('section')
    expect(within(panel).getByText('Verified')).toBeInTheDocument()
    expect(within(panel).getByText('7/7 checks')).toBeInTheDocument()
    expect(screen.queryByText('Verification failed')).not.toBeInTheDocument()
  })

  it('reports rank deficiency honestly for a rank-1 matrix and the zero matrix', async () => {
    api.svd.mockResolvedValueOnce(fixtures.svd_rank1).mockResolvedValueOnce(fixtures.svd_zero)
    renderWithProviders(<SvdStudioPage />)

    expect(await screen.findByText(fixtures.svd_rank1.rank_statement, {}, WAIT)).toBeInTheDocument()
    expect(screen.getAllByText('singular matrix (κ = ∞)').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('σmin')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Zero matrix/ }))
    await waitFor(() => expect(api.svd).toHaveBeenLastCalledWith({ matrix: [[0, 0], [0, 0]], run_jacobi: true, verify_tol: 1e-8 }), WAIT)
    expect(await screen.findByText(fixtures.svd_zero.rank_statement, {}, WAIT)).toBeInTheDocument()
    expect(screen.getAllByText('singular matrix (κ = ∞)').length).toBeGreaterThanOrEqual(1)
    // The verification panel still reflects the backend flag, not the rank.
    const panel = screen.getByRole('heading', { name: 'Independent SVD verification' }).closest('section')
    expect(within(panel).getByText('Verified')).toBeInTheDocument()
  })

  it('surfaces a rejected SVD request in an alert banner without stale results', async () => {
    api.svd.mockRejectedValue({ code: 'INVALID_MATRIX', message: 'Matrix must be non-empty.', details: {} })
    renderWithProviders(<SvdStudioPage />)

    const alert = await screen.findByRole('alert', {}, WAIT)
    expect(alert).toHaveTextContent('SVD rejected')
    expect(alert).toHaveTextContent('INVALID_MATRIX')
    expect(screen.queryByText('The three factors')).not.toBeInTheDocument()
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
  })
})

describe('<SyllabusMappingPage />', () => {
  it('loads the live overview, lists all 10 modules and shows the 14-case coverage matrix', async () => {
    renderWithProviders(<SyllabusMappingPage />)

    await waitFor(() => expect(api.overview).toHaveBeenCalled(), WAIT)
    expect((await screen.findAllByText('Scalars, Vectors & NumPy', {}, WAIT)).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('live overview')).toBeInTheDocument()
    expect(screen.getByText(/STRUCTURA — Structural Force and Stability Analysis System · v1\.0\.0/)).toBeInTheDocument()
    expect(screen.getAllByText('Reciprocal Equations').length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByRole('tab', { name: /Verification cases/ }))
    expect(screen.getByText('Test coverage matrix')).toBeInTheDocument()
    const table = screen.getByRole('table')
    const bodyRows = within(table).getAllByRole('row')
    expect(bodyRows).toHaveLength(15) // header + 14 required cases
    expect(screen.getByText('Iterative convergence & divergence')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Solution structure/ }))
    expect(screen.getByText('Project structure')).toBeInTheDocument()
    expect(screen.getByText('Request lifecycle')).toBeInTheDocument()
  })

  it('falls back to the bundled syllabus map when the overview endpoint fails', async () => {
    api.overview.mockRejectedValue({ code: 'OVERVIEW_DOWN', message: 'Overview unavailable.', details: {} })
    renderWithProviders(<SyllabusMappingPage />)

    const alert = await screen.findByRole('alert', {}, WAIT)
    expect(alert).toHaveTextContent('Live overview unavailable — showing the bundled syllabus map')
    expect(alert).toHaveTextContent('OVERVIEW_DOWN')
    expect(screen.getByText('offline fallback')).toBeInTheDocument()
    expect(screen.queryByText('live overview')).not.toBeInTheDocument()
    expect((await screen.findAllByText('Scalars, Vectors & NumPy')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('static fallback')).toBeInTheDocument()
  })
})

describe('<EigenPage />', () => {
  it('computes the eigendecomposition of the default matrix with verification and diagonalization badges', async () => {
    renderWithProviders(<EigenPage />, { withStructure: true })

    await waitFor(() => expect(api.eigen).toHaveBeenCalledWith({ source: 'A', matrix: [[2, 1], [1, 2]] }), WAIT)
    expect(await screen.findByRole('heading', { name: 'Eigenvalues and eigenspaces' }, WAIT)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Characteristic polynomial' })).toBeInTheDocument()
    expect(screen.getByText('λ1 = 3')).toBeInTheDocument()
    expect(screen.getByText('λ2 = 1')).toBeInTheDocument()
    expect(screen.getByText('AP = PD verified')).toBeInTheDocument()
    const panel = screen.getByRole('heading', { name: 'Independent eigenvalue verification' }).closest('section')
    expect(within(panel).getByText('Verified')).toBeInTheDocument()
  })

  it('marks a defective matrix as not diagonalizable instead of faking a P matrix', async () => {
    api.eigen.mockResolvedValue(fixtures.eigen_defective)
    renderWithProviders(<EigenPage />, { withStructure: true })

    expect(await screen.findByText('Matrix is defective — not diagonalizable', {}, WAIT)).toBeInTheDocument()
    expect(screen.getByText(/geometric multiplicity smaller than its algebraic multiplicity/)).toBeInTheDocument()
    expect(screen.queryByText('AP = PD verified')).not.toBeInTheDocument()
    expect(screen.getAllByText('Defective').length).toBeGreaterThanOrEqual(1)
  })

  it('surfaces a rejected eigen request without stale results', async () => {
    api.eigen.mockRejectedValue({ code: 'MATRIX_NOT_SQUARE', message: 'A must be square.', details: {} })
    renderWithProviders(<EigenPage />, { withStructure: true })

    const alert = await screen.findByRole('alert', {}, WAIT)
    expect(alert).toHaveTextContent('Eigen analysis rejected')
    expect(alert).toHaveTextContent('MATRIX_NOT_SQUARE')
    expect(screen.queryByText('Eigenvalues and eigenspaces')).not.toBeInTheDocument()
  })
})

describe('<TransformationsPage />', () => {
  it('applies the default 30° rotation to the force (10, 0) and verifies linearity and the transformed vector', async () => {
    renderWithProviders(<TransformationsPage />)

    await waitFor(
      () => expect(api.transform).toHaveBeenCalledWith({ preset: 'rotation', params: { theta_deg: 30 }, force: { fx: 10, fy: 0 } }),
      WAIT,
    )
    await waitFor(() => expect(api.transformPresets).toHaveBeenCalled(), WAIT)
    expect(await screen.findByRole('heading', { name: 'Rotation' }, WAIT)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Geometric action of T' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Matrix properties' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Linearity' })).toBeInTheDocument()
    expect(screen.getByText(/T\(c·u \+ d·v\) = c·T\(u\) \+ d·T\(v\)/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Eigen-analysis of T' })).toBeInTheDocument()
    expect(screen.getByText('Independent transformation verification')).toBeInTheDocument()
    expect(screen.getAllByText('Verified').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('Verification failed')).not.toBeInTheDocument()
  })

  it('re-runs the transform when another preset is chosen', async () => {
    renderWithProviders(<TransformationsPage />)
    await screen.findByRole('heading', { name: 'Rotation' }, WAIT)

    fireEvent.click(screen.getByRole('button', { name: /Reflection in x-axis/ }))
    await waitFor(
      () => expect(api.transform).toHaveBeenLastCalledWith({ preset: 'reflection_x', params: {}, force: { fx: 10, fy: 0 } }),
      WAIT,
    )
  })

  it('surfaces a rejected transformation in an alert banner', async () => {
    api.transform.mockRejectedValue({ code: 'INVALID_TRANSFORMATION', message: 'Unknown transformation preset.', details: {} })
    renderWithProviders(<TransformationsPage />)

    const alert = await screen.findByRole('alert', {}, WAIT)
    expect(alert).toHaveTextContent('Transformation rejected')
    expect(alert).toHaveTextContent('INVALID_TRANSFORMATION')
    expect(screen.queryByText('Geometric action of T')).not.toBeInTheDocument()
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
  })
})
