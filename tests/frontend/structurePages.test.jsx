import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import fixtures from './fixtures/apiFixtures.json'
import { renderWithProviders, SIMPLE_STRUCTURE } from './helpers'

vi.mock('../../frontend/src/services/api', () => ({
  default: {
    analyze: vi.fn(),
    templates: vi.fn(),
    template: vi.fn(),
    createStructure: vi.fn(),
    updateStructure: vi.fn(),
    listStructures: vi.fn(),
    forces: vi.fn(),
    verify: vi.fn(),
    overview: vi.fn(),
  },
}))

import api from '../../frontend/src/services/api'
import { StructureDesignerPage } from '../../frontend/src/pages/StructureDesignerPage'
import { LoadsForcesPage } from '../../frontend/src/pages/LoadsForcesPage'
import { ResultsReportsPage } from '../../frontend/src/pages/ResultsReportsPage'
import { DashboardPage } from '../../frontend/src/pages/DashboardPage'

const WAIT = { timeout: 4000 }

beforeEach(() => {
  vi.clearAllMocks()
  api.analyze.mockResolvedValue(fixtures.analyze_triangle)
  api.templates.mockResolvedValue(fixtures.templatesList)
  api.template.mockResolvedValue(fixtures.templateTriangle)
  api.listStructures.mockResolvedValue(fixtures.savedList)
  api.overview.mockResolvedValue(fixtures.overview)
  api.forces.mockResolvedValue(fixtures.forces_full)
  api.verify.mockResolvedValue(fixtures.verify_structure)
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

describe('<StructureDesignerPage />', () => {
  const renderDesigner = (structure = SIMPLE_STRUCTURE) =>
    renderWithProviders(<StructureDesignerPage />, {
      structure,
      withToast: true,
      withStructure: true,
      withAnalysis: true,
    })

  it('auto-analyses the active draft and shows the verified determinate verdict with A·X = b', async () => {
    renderDesigner()

    expect(screen.getByRole('heading', { name: 'Live equilibrium analysis' })).toBeInTheDocument()
    await waitFor(() => expect(api.analyze).toHaveBeenCalled(), WAIT)
    expect(api.analyze.mock.calls[0][0]).toMatchObject({
      name: SIMPLE_STRUCTURE.name,
      nodes: SIMPLE_STRUCTURE.nodes,
      members: SIMPLE_STRUCTURE.members,
    })
    expect(
      await screen.findByText(/Statically determinate and stable: 6 unknowns/, {}, WAIT),
    ).toBeInTheDocument()
    expect(screen.getAllByText('Verified').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('Verification failed')).not.toBeInTheDocument()
    expect(screen.getByText('Equilibrium system A·X = b')).toBeInTheDocument()
  })

  it('loads a built-in template through /api/templates/:id after confirmation and re-solves', async () => {
    renderDesigner()
    await screen.findByText(/Statically determinate and stable: 6 unknowns/, {}, WAIT)
    await waitFor(() => expect(api.templates).toHaveBeenCalled(), WAIT)

    const select = screen.getByLabelText('Choose a truss template')
    fireEvent.change(select, { target: { value: 'triangle' } })
    fireEvent.click(screen.getByRole('button', { name: /Load template/ }))

    expect(window.confirm).toHaveBeenCalled()
    await waitFor(() => expect(api.template).toHaveBeenCalledWith('triangle'), WAIT)
    expect(await screen.findByText('Loaded “Triangle truss”.', {}, WAIT)).toBeInTheDocument()
    // The reloaded template is analysed again.
    await waitFor(() => expect(api.analyze.mock.calls.length).toBeGreaterThanOrEqual(2), WAIT)
    const lastCall = api.analyze.mock.calls.at(-1)[0]
    expect(lastCall.name).toBe('Triangle truss')
    expect(lastCall.loads?.[0]).toMatchObject({ node: 3, magnitude: 10, angle_deg: -90 })
  })

  it('saves an unsaved draft with POST /api/structures and switches to the saved project', async () => {
    const saved = { ...SIMPLE_STRUCTURE, id: 'saved-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }
    api.createStructure.mockResolvedValue(saved)
    renderDesigner()
    await screen.findByText(/Statically determinate and stable: 6 unknowns/, {}, WAIT)

    fireEvent.click(screen.getByRole('button', { name: /Save project/ }))
    await waitFor(() => expect(api.createStructure).toHaveBeenCalledTimes(1), WAIT)
    const payload = api.createStructure.mock.calls[0][0]
    expect(payload).not.toHaveProperty('id')
    expect(payload).toMatchObject({ name: SIMPLE_STRUCTURE.name, nodes: SIMPLE_STRUCTURE.nodes })
    expect(await screen.findByRole('button', { name: /Update saved/ }, WAIT)).toBeInTheDocument()
    expect(screen.getByText('Saved “Seeded test truss”.')).toBeInTheDocument()
  })

  it('shows the backend failure in an alert banner when automatic analysis is rejected', async () => {
    api.analyze.mockRejectedValue({ code: 'ENGINE_DOWN', message: 'Solver service unavailable.' })
    renderDesigner()

    const alert = await screen.findByRole('alert', {}, WAIT)
    expect(alert).toHaveTextContent('Automatic analysis unavailable')
    expect(alert).toHaveTextContent('ENGINE_DOWN')
    expect(alert).toHaveTextContent('Solver service unavailable.')
    expect(screen.getByRole('heading', { name: 'Live equilibrium analysis' })).toBeInTheDocument()
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
  })
})

describe('<LoadsForcesPage />', () => {
  const renderLoads = () =>
    renderWithProviders(<LoadsForcesPage />, {
      structure: SIMPLE_STRUCTURE,
      withStructure: true,
      withAnalysis: true,
    })

  it('submits the lab forces and shows the verified components, resultant and direction space', async () => {
    renderLoads()

    await waitFor(() => expect(api.forces).toHaveBeenCalled(), WAIT)
    const body = api.forces.mock.calls[0][0]
    expect(body.forces.length).toBeGreaterThan(0)
    expect(body.forces[0]).toMatchObject({ magnitude: expect.any(Number), angle_deg: expect.any(Number) })
    expect(Array.isArray(body.vectors) && body.vectors.length).toBeGreaterThan(0)

    expect(await screen.findByRole('heading', { name: 'Resolved forces' }, WAIT)).toBeInTheDocument()
    expect(screen.getByText('Vector diagram')).toBeInTheDocument()
    expect(screen.getByText('Resultant R')).toBeInTheDocument()
    expect(screen.getByText('Resultant magnitude')).toBeInTheDocument()
    expect(screen.getByText('F1')).toBeInTheDocument()
    expect(screen.getByText('F2')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Direction space' })).toBeInTheDocument()
    expect(screen.getByText('Span dimension')).toBeInTheDocument()
    expect(screen.getAllByText(/span all of ℝ²/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('heading', { name: 'Independent vector verification' })).toBeInTheDocument()
    const panel = screen.getByRole('heading', { name: 'Independent vector verification' }).closest('section')
    expect(within(panel).getByText('Verified')).toBeInTheDocument()
    expect(screen.queryByText('Verification failed')).not.toBeInTheDocument()
  })

  it('submits edited forces and vectors when Resolve & verify is pressed (no stale defaults)', async () => {
    renderLoads()
    await waitFor(() => expect(api.forces).toHaveBeenCalledTimes(1), WAIT)

    fireEvent.change(screen.getByLabelText('Force 1 magnitude'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Force 1 angle'), { target: { value: '90' } })
    fireEvent.change(screen.getByLabelText('Vector 1 Fx'), { target: { value: '3' } })
    fireEvent.change(screen.getByLabelText('Vector 1 Fy'), { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: /Resolve & verify/i }))

    await waitFor(() => expect(api.forces).toHaveBeenCalledTimes(2), WAIT)
    const body = api.forces.mock.calls[1][0]
    expect(body.forces[0]).toMatchObject({ label: 'P₁', magnitude: 5, angle_deg: 90 })
    expect(body.forces[1]).toMatchObject({ label: 'P₂', magnitude: 6, angle_deg: 0 })
    expect(body.vectors[0]).toMatchObject({ fx: 3, fy: 4, fz: 0 })
    expect(body.vectors[1]).toMatchObject({ fx: 6, fy: 0, fz: 0 })
  })

  it('surfaces a rejected force request in an alert banner instead of stale results', async () => {
    api.forces.mockRejectedValue({ code: 'INVALID_FORCE', message: 'Angle must be finite.', details: {} })
    renderLoads()

    const alert = await screen.findByRole('alert', {}, WAIT)
    expect(alert).toHaveTextContent('Force calculation rejected')
    expect(alert).toHaveTextContent('INVALID_FORCE')
    expect(screen.queryByText('Resolved forces')).not.toBeInTheDocument()
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
  })
})

describe('<ResultsReportsPage />', () => {
  const renderReports = (structure = SIMPLE_STRUCTURE) =>
    renderWithProviders(<ResultsReportsPage />, {
      structure,
      withToast: true,
      withStructure: true,
      withAnalysis: true,
    })

  it('explains that there is nothing to report for an empty draft', async () => {
    api.analyze.mockResolvedValue(fixtures.analyze_invalid)
    renderWithProviders(<ResultsReportsPage />, { withToast: true, withStructure: true, withAnalysis: true })

    expect(await screen.findByText('There is no structure to report yet', {}, WAIT)).toBeInTheDocument()
    expect(screen.queryByText('Statically determinate and stable')).not.toBeInTheDocument()
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
  })

  it('refuses to report an invalid structure and never shows a green verification badge', async () => {
    api.analyze.mockResolvedValue(fixtures.analyze_invalid)
    const { container } = renderReports()

    expect(
      await screen.findByText('The structure failed validation — nothing was solved', {}, WAIT),
    ).toBeInTheDocument()
    expect(screen.getByText('TOO_FEW_NODES')).toBeInTheDocument()
    expect(screen.getByText('Not verified')).toBeInTheDocument()
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
    expect(screen.queryByText('Statically determinate and stable')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Independent verification of the structural solution' })).not.toBeInTheDocument()
    // No success-toned badge is rendered anywhere on the invalid report.
    expect(container.querySelector('.text-success')).toBeNull()
  })

  it('renders the verified report for a determinate truss: verdict, member forces, reactions and checks', async () => {
    renderReports()

    expect(await screen.findByText('Statically determinate and stable', {}, WAIT)).toBeInTheDocument()
    expect(screen.getAllByText('Verified').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Independent verification of the structural solution')).toBeInTheDocument()
    expect(screen.getByText('Joint equilibrium')).toBeInTheDocument()

    // Member forces table includes the first member T1 and its force.
    expect(screen.getByText('Member axial forces')).toBeInTheDocument()
    expect(screen.getAllByText('T1').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(/3\.333/).length).toBeGreaterThanOrEqual(1)
    // Reactions include R1y = 5 kN.
    expect(screen.getAllByText('R1y').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Equilibrium system A·X = b')).toBeInTheDocument()
  })

  it('re-verifies on demand and reports a failed verification without any success claim', async () => {
    api.verify.mockResolvedValue({
      ...fixtures.verify_structure,
      verified: false,
      status: 'failed',
      message: 'Independent re-verification failed a check.',
      residual_inf: 0.5,
      checks: [
        { name: 'Equilibrium residual', passed: false, value: 0.5, bound: 1e-8, detail: 'Residual exceeded the bound.' },
      ],
    })
    const { container } = renderReports()
    await screen.findByText('Statically determinate and stable', {}, WAIT)

    fireEvent.click(screen.getByRole('button', { name: /Re-verify/ }))
    await waitFor(() => expect(api.verify).toHaveBeenCalledWith({ kind: 'structure', structure: expect.objectContaining({ name: SIMPLE_STRUCTURE.name }) }), WAIT)

    expect(await screen.findByText('Independent re-verification failed a check.', {}, WAIT)).toBeInTheDocument()
    expect(await screen.findByText('Independent verification did not pass for the current structure.')).toBeInTheDocument()
    expect(screen.queryByText('Independent verification passed for the current structure.')).not.toBeInTheDocument()

    const section = screen.getByRole('heading', { name: 'On-demand re-verification' }).closest('.card')
    expect(within(section).getByText('Verification failed')).toBeInTheDocument()
    expect(within(section).queryByText('Verified')).not.toBeInTheDocument()
    // Still no false success styling inside the re-verification block.
    expect(section.querySelector('.text-success')).toBeNull()
    expect(container.textContent).toContain('Equilibrium residual')
    expect(within(section).getByText('Equilibrium residual')).toBeInTheDocument()
  })

  it('marks an indeterminate truss as non-unique and only a minimum-norm representative', async () => {
    api.analyze.mockResolvedValue(fixtures.analyze_braced)
    renderReports()

    expect((await screen.findAllByText('Statically indeterminate', {}, WAIT)).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('non-unique · minimum-norm representative')).toBeInTheDocument()
    expect(screen.getByText(/Equilibrium alone does not fix every member force/)).toBeInTheDocument()
    expect(screen.queryByText('Statically determinate and stable')).not.toBeInTheDocument()
  })
})

describe('<DashboardPage />', () => {
  const renderDashboard = () =>
    renderWithProviders(<DashboardPage />, {
      structure: SIMPLE_STRUCTURE,
      withToast: true,
      withStructure: true,
      withAnalysis: true,
    })

  it('loads the overview, templates and saved projects and shows the active structure verdict', async () => {
    renderDashboard()

    await waitFor(() => expect(api.overview).toHaveBeenCalled(), WAIT)
    await waitFor(() => expect(api.templates).toHaveBeenCalled(), WAIT)
    await waitFor(() => expect(api.listStructures).toHaveBeenCalled(), WAIT)
    await waitFor(() => expect(api.template).toHaveBeenCalledTimes(5), WAIT)

    expect(await screen.findByText('Truss templates', {}, WAIT)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Load/ }).length).toBeGreaterThanOrEqual(5)
    expect(screen.getByText('Syllabus modules in this workbench')).toBeInTheDocument()
    expect(screen.getByText('No saved projects yet')).toBeInTheDocument()
    expect(
      await screen.findByText(/Statically determinate and stable: 6 unknowns/, {}, WAIT),
    ).toBeInTheDocument()
    expect(screen.getAllByText('Verified').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Equilibrium verification')).toBeInTheDocument()
  })

  it('shows a retryable error banner when the workspace overview cannot be loaded', async () => {
    api.overview.mockRejectedValue({ code: 'OVERVIEW_DOWN', message: 'Overview unavailable.' })
    renderDashboard()

    // The overview section fails independently; templates and saved projects still load.
    const alert = await screen.findByRole('alert', {}, WAIT)
    expect(alert).toHaveTextContent('Module overview could not be loaded')
    expect(alert).toHaveTextContent('OVERVIEW_DOWN')
    expect(alert).toHaveTextContent('Overview unavailable.')
    expect(screen.getByRole('button', { name: /Retry|Try again|Reload/i })).toBeInTheDocument()
  })
})
