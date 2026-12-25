import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import fixtures from './fixtures/apiFixtures.json'
import { renderWithProviders } from './helpers'

vi.mock('../../frontend/src/services/api', () => ({
  default: {
    analyze: vi.fn(),
    matrixAnalyze: vi.fn(),
    gaussian: vi.fn(),
    gaussJordan: vi.fn(),
    lu: vi.fn(),
    iterative: vi.fn(),
    compare: vi.fn(),
  },
}))

import api from '../../frontend/src/services/api'
import { MatrixLabPage } from '../../frontend/src/pages/MatrixLabPage'
import { EquationSolverPage } from '../../frontend/src/pages/EquationSolverPage'

beforeEach(() => {
  vi.clearAllMocks()
  api.analyze.mockResolvedValue(fixtures.analyze_invalid)
})

describe('<MatrixLabPage />', () => {
  it('analyses the default matrix on mount and renders the verified RREF, determinant, inverse and subspaces', async () => {
    api.matrixAnalyze.mockResolvedValue(fixtures.matrix_default)
    renderWithProviders(<MatrixLabPage />)

    await waitFor(() => expect(api.matrixAnalyze).toHaveBeenCalledWith({ A: [[4, 1], [2, 3]] }))
    expect(await screen.findByText('Reduced row echelon form')).toBeInTheDocument()
    expect(screen.getByText('det(A) by cofactor expansion')).toBeInTheDocument()
    expect(screen.getByText('cofactor result agrees with NumPy')).toBeInTheDocument()
    expect(screen.getByText('A⁻¹ = adj(A)/det(A)')).toBeInTheDocument()
    expect(screen.getByText('Four fundamental subspaces')).toBeInTheDocument()
    expect(screen.getByText('Independent matrix verification')).toBeInTheDocument()
    expect(screen.getAllByText('Verified').length).toBeGreaterThanOrEqual(1)
    // Only the verified flag turns the badge green.
    expect(screen.queryByText('Verification failed')).not.toBeInTheDocument()
  })

  it('shows a singular matrix honestly: determinant 0, no inverse, no green badge for the inverse', async () => {
    api.matrixAnalyze
      .mockResolvedValueOnce(fixtures.matrix_default)
      .mockResolvedValueOnce(fixtures.matrix_singular)
    renderWithProviders(<MatrixLabPage />)
    await screen.findByText('Reduced row echelon form')

    fireEvent.click(screen.getByRole('button', { name: /2×2 singular/ }))

    await waitFor(() => expect(api.matrixAnalyze).toHaveBeenLastCalledWith({ A: [[1, 2], [2, 4]] }))
    expect(await screen.findByText('Singular matrix — no inverse exists')).toBeInTheDocument()
    expect(screen.getByText(/Row reduction: Matrix is singular/)).toBeInTheDocument()
    expect(screen.getAllByText('singular').length).toBeGreaterThanOrEqual(1)
    // The inverse section must not claim a verified inverse for a singular matrix.
    expect(screen.queryByText('A·A⁻¹ ≈ I')).not.toBeInTheDocument()
  })

  it('surfaces a rejected matrix in an alert banner without showing stale results', async () => {
    api.matrixAnalyze.mockRejectedValue({
      code: 'INVALID_A',
      message: 'A must contain only finite numbers.',
      details: {},
    })
    renderWithProviders(<MatrixLabPage />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Matrix analysis rejected')
    expect(alert).toHaveTextContent('INVALID_A')
    expect(alert).toHaveTextContent('A must contain only finite numbers.')
    expect(screen.queryByText('Reduced row echelon form')).not.toBeInTheDocument()
  })

  it('submits edited integer, negative, and decimal cell values when clicking Analyse A', async () => {
    api.matrixAnalyze.mockResolvedValue(fixtures.matrix_default)
    renderWithProviders(<MatrixLabPage />)
    await screen.findByText('Reduced row echelon form')

    fireEvent.change(screen.getByLabelText('A entry row 1 column 1'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('A entry row 1 column 2'), { target: { value: '-2.5' } })
    fireEvent.change(screen.getByLabelText('A entry row 2 column 1'), { target: { value: '3' } })
    fireEvent.change(screen.getByLabelText('A entry row 2 column 2'), { target: { value: '4' } })

    fireEvent.click(screen.getByRole('button', { name: /Analyse A/ }))

    await waitFor(() =>
      expect(api.matrixAnalyze).toHaveBeenLastCalledWith({
        A: [[1, -2.5], [3, 4]],
      }),
    )
  })

  it('updates dimensions with row/column controls and submits the resized matrix', async () => {
    api.matrixAnalyze.mockResolvedValue(fixtures.matrix_default)
    renderWithProviders(<MatrixLabPage />)
    await screen.findByText('Reduced row echelon form')

    fireEvent.click(screen.getByTitle('Add column'))
    expect(screen.getByLabelText('A entry row 1 column 3')).toHaveValue('0')

    fireEvent.change(screen.getByLabelText('A entry row 1 column 3'), { target: { value: '7' } })
    fireEvent.click(screen.getByRole('button', { name: /Analyse matrix/ }))

    await waitFor(() =>
      expect(api.matrixAnalyze).toHaveBeenLastCalledWith({
        A: [[4, 1, 7], [2, 3, 0]],
      }),
    )
  })

  it('disables Analyse on invalid cell input and restores inputs when selecting a same-size preset', async () => {
    api.matrixAnalyze
      .mockResolvedValueOnce(fixtures.matrix_default)
      .mockResolvedValueOnce(fixtures.matrix_singular)
    renderWithProviders(<MatrixLabPage />)
    await screen.findByText('Reduced row echelon form')

    const cell11 = screen.getByLabelText('A entry row 1 column 1')
    fireEvent.change(cell11, { target: { value: '' } })
    expect(cell11).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: /Analyse A/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Analyse matrix/ })).toBeDisabled()

    // Selecting a 2x2 preset (same shape) must sync drafts and clear invalid state.
    fireEvent.click(screen.getByRole('button', { name: /2×2 singular/ }))

    await waitFor(() =>
      expect(api.matrixAnalyze).toHaveBeenLastCalledWith({
        A: [[1, 2], [2, 4]],
      }),
    )
    expect(screen.getByLabelText('A entry row 1 column 1')).toHaveValue('1')
    expect(screen.getByLabelText('A entry row 2 column 2')).toHaveValue('4')
    expect(screen.getByRole('button', { name: /Analyse A/ })).not.toBeDisabled()
  })

  it('retries with the current edited matrix after a backend error', async () => {
    api.matrixAnalyze
      .mockResolvedValueOnce(fixtures.matrix_default)
      .mockRejectedValueOnce({ code: 'NETWORK_ERROR', message: 'Backend offline.', details: {} })
      .mockResolvedValueOnce(fixtures.matrix_default)
    renderWithProviders(<MatrixLabPage />)
    await screen.findByText('Reduced row echelon form')

    fireEvent.change(screen.getByLabelText('A entry row 1 column 1'), { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: /Analyse A/ }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Backend offline.')

    fireEvent.click(screen.getByRole('button', { name: /Retry/ }))
    await waitFor(() =>
      expect(api.matrixAnalyze).toHaveBeenLastCalledWith({
        A: [[9, 1], [2, 3]],
      }),
    )
  })
})

describe('<EquationSolverPage />', () => {
  const renderSolver = () =>
    renderWithProviders(<EquationSolverPage />, { withStructure: true, withAnalysis: true })

  it('solves the default system with Gaussian elimination and shows the independent verification', async () => {
    api.gaussian.mockResolvedValue(fixtures.gaussian)
    renderSolver()

    await waitFor(() => expect(api.gaussian).toHaveBeenCalled())
    expect(await screen.findByRole('heading', { name: 'Gaussian elimination with partial pivoting' })).toBeInTheDocument()
    expect(screen.getAllByText('Unique solution').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('heading', { name: 'Independent solution verification' })).toBeInTheDocument()
    expect(screen.getByText('Upper-triangular U · c')).toBeInTheDocument()
    // Manual solution (2, 3, −1): each entry renders as x1 2, x2 3, x3 −1.
    const solutionCard = screen.getByText('Solution vector x').closest('div.rounded-xl')
    expect(solutionCard.textContent.replace(/\s+/g, '')).toMatch(/x12x23x3−1/)
    const verificationPanel = screen.getByRole('heading', { name: 'Independent solution verification' }).closest('section')
    expect(within(verificationPanel).getByText('Verified')).toBeInTheDocument()
  })

  it('follows the selected tab: Gauss–Jordan and LU call their own endpoints', async () => {
    api.gaussian.mockResolvedValue(fixtures.gaussian)
    api.gaussJordan.mockResolvedValue(fixtures.gauss_jordan)
    api.lu.mockResolvedValue(fixtures.lu)
    renderSolver()
    await screen.findByRole('heading', { name: 'Gaussian elimination with partial pivoting' })

    fireEvent.click(screen.getByRole('tab', { name: 'Gauss–Jordan' }))
    fireEvent.click(screen.getByRole('button', { name: /Solve with Gauss–Jordan/ }))
    await waitFor(() => expect(api.gaussJordan).toHaveBeenCalled())
    expect(await screen.findByRole('heading', { name: 'Gauss-Jordan elimination (reduced row echelon form)' })).toBeInTheDocument()
    expect(screen.getByText('RREF(A) and reduced RHS')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /LU decomposition/ }))
    fireEvent.click(screen.getByRole('button', { name: /Solve with LU decomposition/ }))
    await waitFor(() => expect(api.lu).toHaveBeenCalled())
    expect(await screen.findByRole('heading', { name: 'LU decomposition (Doolittle) with partial pivoting' })).toBeInTheDocument()
    expect(screen.getByText('Factors L, U and permutation P')).toBeInTheDocument()
    expect(screen.getByText('LU steps')).toBeInTheDocument()
  })

  it('reports a diverged iterative method as unverified and refuses to show a solution vector', async () => {
    api.gaussian.mockResolvedValue(fixtures.gaussian)
    api.iterative.mockResolvedValue(fixtures.iterative)
    renderSolver()
    await screen.findByRole('heading', { name: 'Gaussian elimination with partial pivoting' })

    fireEvent.click(screen.getByRole('tab', { name: /Jacobi/ }))
    fireEvent.click(screen.getByRole('button', { name: /Solve with Jacobi/ }))
    await waitFor(() => expect(api.iterative).toHaveBeenCalled())
    expect(await screen.findByRole('heading', { name: 'Jacobi iteration' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Gauss-Seidel iteration' })).toBeInTheDocument()
    expect(screen.getAllByText('No trustworthy solution vector')).toHaveLength(2)
    expect(screen.getAllByText('Diverged').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Not converged').length).toBeGreaterThanOrEqual(1)
    // The backend says verification failed; the page must not show a green "Verified" badge.
    expect(screen.getAllByText('Verification failed').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
    expect(screen.getAllByText(/solution = null/)).toHaveLength(2)
  })

  it('shows the converged iterative solution with iteration counts and a verified badge for a diagonally dominant system', async () => {
    api.gaussian.mockResolvedValue(fixtures.gaussian)
    api.iterative.mockResolvedValue(fixtures.iterative_converged)
    renderSolver()
    await screen.findByRole('heading', { name: 'Gaussian elimination with partial pivoting' })

    fireEvent.click(screen.getByRole('tab', { name: /Jacobi/ }))
    fireEvent.click(screen.getByRole('button', { name: /Solve with Jacobi/ }))
    expect(await screen.findByRole('heading', { name: 'Jacobi iteration' })).toBeInTheDocument()
    expect(screen.getAllByText('Converged').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText('No trustworthy solution vector')).not.toBeInTheDocument()
    expect(screen.queryByText('Verification failed')).not.toBeInTheDocument()
    expect(screen.getByText(/Jacobi iteration solution/)).toBeInTheDocument()
    // 27 Jacobi iterations and 10 Gauss–Seidel iterations from the engine response.
    expect(screen.getByText('27')).toBeInTheDocument()
    expect(screen.getAllByText('10').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('Diverged')).not.toBeInTheDocument()
  })

  it('compares all five solvers and marks each row with the backend verification result', async () => {
    api.gaussian.mockResolvedValue(fixtures.gaussian)
    api.compare.mockResolvedValue(fixtures.compare)
    renderSolver()
    await screen.findByRole('heading', { name: 'Gaussian elimination with partial pivoting' })

    fireEvent.click(screen.getByRole('tab', { name: 'Compare all' }))
    fireEvent.click(screen.getByRole('button', { name: /Solve with Compare all/ }))
    await waitFor(() => expect(api.compare).toHaveBeenCalled())
    expect(await screen.findByRole('heading', { name: 'All five solvers on the same system' })).toBeInTheDocument()
    expect(screen.getByText('Method comparison')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Comparison verdict' })).toBeInTheDocument()
    // Three direct solvers verified, two iterative methods did not converge → overall verdict failed.
    const verdict = screen.getByRole('heading', { name: 'Comparison verdict' }).closest('section')
    expect(within(verdict).getByText('Verification failed')).toBeInTheDocument()
    expect(within(verdict).queryByText('Verified')).not.toBeInTheDocument()
    const comparisonCard = screen.getByText('Method comparison').closest('.card')
    expect(within(comparisonCard).getAllByText('Not verified')).toHaveLength(2)
    // Three verified rows in the body (the fourth "Verified" match is the column header).
    expect(within(comparisonCard.querySelector('tbody')).getAllByText('Verified')).toHaveLength(3)
  })

  it('shows the backend SINGULAR_MATRIX rejection for LU on a singular system', async () => {
    api.gaussian.mockResolvedValue(fixtures.gaussian)
    api.lu.mockRejectedValue(fixtures.lu_singular_error.body.detail)
    renderSolver()
    await screen.findByRole('heading', { name: 'Gaussian elimination with partial pivoting' })

    fireEvent.click(screen.getByRole('tab', { name: /LU decomposition/ }))
    fireEvent.click(screen.getByRole('button', { name: /Solve with LU decomposition/ }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The solver rejected this system')
    expect(alert).toHaveTextContent('SINGULAR_MATRIX')
    expect(alert).toHaveTextContent(/largest remaining pivot is 0/)
    expect(screen.queryByText('Factors L, U and permutation P')).not.toBeInTheDocument()
  })
})
