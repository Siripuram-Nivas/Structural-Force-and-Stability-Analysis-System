import { useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleDot,
  Download,
  FileBarChart2,
  FileText,
  Info,
  Printer,
  ShieldCheck,
  Triangle,
  Wind,
} from 'lucide-react'
import api from '../services/api'
import { useAnalysisContext } from '../state/AnalysisContext'
import { useStructure } from '../state/StructureContext'
import { useToast } from '../state/ToastContext'
import { useAsyncTask } from '../hooks/useAsyncTask'
import { PageHeader, SectionTitle } from '../components/ui/PageHeader'
import { TrussCanvas } from '../components/truss/TrussCanvas'
import { Badge, StatusBadge } from '../components/ui/Badge'
import { VerificationBadge } from '../components/ui/VerificationBadge'
import { VerificationPanel } from '../components/ui/VerificationPanel'
import { ErrorBanner } from '../components/ui/ErrorBanner'
import { LoadingBlock, Spinner } from '../components/ui/Spinner'
import { StatCard } from '../components/ui/StatCard'
import { MatrixView } from '../components/ui/MatrixView'
import { Disclosure } from '../components/ui/Disclosure'
import { downloadTextFile, formatFixed, formatNumber, formatResidual, safeFileName, statusLabel } from '../utils/format'

const ASSUMPTIONS = [
  '2D pin-jointed truss in linear static equilibrium: every joint is a frictionless pin and every load acts at a joint.',
  'Members carry axial force only (no bending, shear, buckling or yielding); small-displacement theory applies.',
  'Supports are ideal pins (two reaction components) or rollers (one reaction component perpendicular to the rolling direction).',
  'Tension is positive: a positive member force pulls its end joints towards each other. Reactions are the forces the support exerts on the structure, positive in global +x / +y.',
  'For indeterminate trusses the displayed solution is the minimum-norm representative (unique = false); member forces additionally depend on member stiffness.',
]

function nodeLabel(nodeById, id) {
  const node = nodeById.get(id)
  return node?.label ? `${node.label}` : `N${id}`
}

function rowExpression(row, labels) {
  const terms = []
  row.forEach((value, index) => {
    if (Math.abs(value) < 5e-13) return
    const magnitude = formatNumber(Math.abs(value), { digits: 4 })
    const sign = value < 0 ? '−' : terms.length ? '+' : ''
    terms.push(`${sign} ${magnitude}·${labels?.[index] ?? `x${index + 1}`}`)
  })
  return terms.length ? terms.join(' ') : '0'
}

function buildMarkdownReport(structure, analysis) {
  const lines = []
  const push = (text = '') => lines.push(text)
  const rows = (headers, body) => {
    push(`| ${headers.join(' | ')} |`)
    push(`| ${headers.map(() => '---').join(' | ')} |`)
    body.forEach((row) => push(`| ${row.join(' | ')} |`))
    push('')
  }
  const nodeById = new Map((structure.nodes || []).map((node) => [node.id, node]))

  push(`# STRUCTURA structural analysis report`)
  push('')
  push(`**Structure:** ${analysis.structure_name || structure.name || 'Untitled'}`)
  push('')
  push(`**Generated:** ${new Date().toISOString()}`)
  push('')
  push(`**Status:** ${statusLabel(analysis.status)}`)
  push('')
  push(`**Verification:** ${analysis.verification?.verified ? 'VERIFIED (independent checks passed)' : 'NOT VERIFIED'}`)
  push('')
  push(`**Verdict:** ${analysis.message || '—'}`)
  push('')
  push('## 1. Model')
  push('')
  rows(
    ['Entity', 'Count'],
    [
      ['Nodes', structure.nodes?.length ?? 0],
      ['Members', structure.members?.length ?? 0],
      ['Supports', structure.supports?.length ?? 0],
      ['Joint loads', structure.loads?.length ?? 0],
    ],
  )
  if (structure.description) {
    push(structure.description)
    push('')
  }
  if (analysis.status === 'invalid') {
    push('## Validation issues')
    push('')
    ;(analysis.issues || []).forEach((issue) => push(`- \`${issue.code}\` — ${issue.message}`))
    push('')
    return lines.join('\n')
  }
  push('## 2. Classification')
  push('')
  const c = analysis.classification || {}
  rows(
    ['Quantity', 'Value'],
    [
      ['Unknowns (m + r)', analysis.counts?.unknowns ?? '—'],
      ['Equilibrium equations (2n)', analysis.counts?.equations ?? '—'],
      ['rank(A)', c.rank ?? '—'],
      ['rank([A | b])', c.augmented_rank ?? '—'],
      ['Degree of indeterminacy', c.degree_of_indeterminacy ?? '—'],
      ['Mechanism count', c.mechanism_count ?? '—'],
      ['Stable', analysis.stable ? 'yes' : 'no'],
      ['Consistent', analysis.consistent ? 'yes' : 'no'],
      ['Unique solution', analysis.unique ? 'yes' : 'no'],
      ['Solver', analysis.solver?.method ?? '—'],
    ],
  )
  push('## 3. Joint loads')
  push('')
  rows(
    ['Node', 'Label', 'Magnitude (kN)', 'Angle (°)', 'Fx (kN)', 'Fy (kN)'],
    (analysis.loads || []).map((load) => [
      nodeLabel(nodeById, load.node),
      load.label || `Load ${load.id}`,
      formatNumber(load.magnitude, { digits: 4 }),
      formatNumber(load.angle_deg, { digits: 3 }),
      formatNumber(load.fx, { digits: 4 }),
      formatNumber(load.fy, { digits: 4 }),
    ]),
  )
  if (analysis.load_resultant) {
    push(
      `Resultant of applied loads: R = (${formatNumber(analysis.load_resultant.fx, { digits: 4 })}, ${formatNumber(analysis.load_resultant.fy, { digits: 4 })}) kN, |R| = ${formatNumber(analysis.load_resultant.magnitude, { digits: 4 })} kN at ${formatNumber(analysis.load_resultant.angle_deg, { digits: 3 })}°.`,
    )
    push('')
  }
  push('## 4. Support reactions')
  push('')
  rows(
    ['Symbol', 'Node', 'Support', 'Value (kN)', 'Direction'],
    (analysis.reactions || []).map((reaction) => [
      reaction.symbol,
      nodeLabel(nodeById, reaction.node),
      reaction.support_type,
      formatNumber(reaction.value, { digits: 5 }),
      reaction.direction,
    ]),
  )
  push('## 5. Member axial forces')
  push('')
  rows(
    ['Member', 'Nodes', 'Length (m)', 'Force (kN)', 'Nature', 'Description'],
    (analysis.member_forces || []).map((force) => [
      force.symbol,
      `${nodeLabel(nodeById, force.a)}–${nodeLabel(nodeById, force.b)}`,
      formatNumber(force.length, { digits: 4 }),
      formatNumber(force.force, { digits: 5 }),
      force.classification,
      force.description,
    ]),
  )
  push('## 6. Equilibrium system A·X = b')
  push('')
  push(`Unknown vector: ${(analysis.unknown_labels || []).join(', ')}`)
  push('')
  if (analysis.A?.length) {
    push('```text')
    push(`A = [`)
    analysis.A.forEach((row) => push(`  [${row.map((value) => formatNumber(value, { digits: 5 })).join(', ')}],`))
    push(`]`)
    push(`b = [${(analysis.b || []).map((value) => formatNumber(value, { digits: 5 })).join(', ')}]`)
    if (Array.isArray(analysis.solution)) {
      push(`X = [${analysis.solution.map((value) => formatNumber(value, { digits: 6 })).join(', ')}]`)
    } else {
      push('X = not available (no solution vector was returned)')
    }
    push('```')
    push('')
    ;(analysis.A || []).forEach((row, index) => {
      const rhs = analysis.b?.[index] ?? 0
      const label = analysis.equations?.[index]?.label || `Row ${index + 1}`
      push(`${label}:  ${rowExpression(row, analysis.unknown_labels)}  =  ${formatNumber(rhs, { digits: 4 })}`)
      push('')
    })
  }
  if (Array.isArray(analysis.solution_labeled) && analysis.solution_labeled.length) {
    push('### Labelled solution')
    push('')
    rows(
      ['Symbol', 'Kind', 'Value (kN)'],
      analysis.solution_labeled.map((item) => [item.symbol, item.kind, formatNumber(item.value, { digits: 6 })]),
    )
  }
  push('## 7. Independent verification')
  push('')
  if (analysis.verification?.checks?.length) {
    rows(
      ['Check', 'Value', 'Bound', 'Passed'],
      analysis.verification.checks.map((check) => [
        check.name,
        check.value !== undefined ? formatResidual(check.value) : '—',
        check.bound !== undefined ? formatResidual(check.bound) : '—',
        check.passed ? 'yes' : 'NO',
      ]),
    )
  } else {
    push('No independent verification block was returned.')
    push('')
  }
  push('## 8. Sign convention and assumptions')
  push('')
  push(analysis.sign_convention || '')
  push('')
  ASSUMPTIONS.forEach((item) => push(`- ${item}`))
  push('')
  return lines.join('\n')
}

export function ResultsReportsPage() {
  const toast = useToast()
  const { structure, payload, counts } = useStructure()
  const { analysis, loading, error } = useAnalysisContext()
  const verifyTask = useAsyncTask()

  const nodeById = useMemo(() => new Map((structure.nodes || []).map((node) => [node.id, node])), [structure.nodes])

  const reVerify = useCallback(async () => {
    const result = await verifyTask.run(() => api.verify({ kind: 'structure', structure: payload }))
    if (result?.verified) toast.success('Independent verification passed for the current structure.')
    else if (result) toast.error('Independent verification did not pass for the current structure.')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload])

  const exportJson = () => {
    if (!analysis) return
    const bundle = {
      report: 'STRUCTURA structural analysis report',
      generated_at: new Date().toISOString(),
      structure: payload,
      analysis,
    }
    downloadTextFile(`${safeFileName(structure.name)}-analysis.json`, JSON.stringify(bundle, null, 2), 'application/json')
    toast.success('Analysis bundle exported as JSON.')
  }

  const exportMarkdown = () => {
    if (!analysis) return
    const text = buildMarkdownReport(structure, analysis)
    downloadTextFile(`${safeFileName(structure.name)}-report.md`, text, 'text/markdown')
    toast.success('Markdown report exported.')
  }

  const printReport = () => {
    window.print()
  }

  const forceSummary = useMemo(() => {
    const list = analysis?.member_forces || []
    const tension = list.filter((item) => item.force > 1e-9)
    const compression = list.filter((item) => item.force < -1e-9)
    const zero = list.filter((item) => Math.abs(item.force) <= 1e-9)
    return {
      tensionCount: tension.length,
      compressionCount: compression.length,
      zeroCount: zero.length,
      maxTension: tension.reduce((best, item) => (!best || item.force > best.force ? item : best), null),
      maxCompression: compression.reduce((best, item) => (!best || item.force < best.force ? item : best), null),
    }
  }, [analysis])

  const invalid = analysis?.status === 'invalid'
  const toneOfStatus = analysis?.status === 'determinate' ? 'success' : analysis?.status === 'indeterminate' ? 'gold' : 'warning'
  const issueCount = analysis?.issues?.length || 0
  const warningList = analysis?.warnings || analysis?.validation?.warnings || []

  return (
    <div>
      <PageHeader
        eyebrow="Module 5 applied · Structural solution report"
        title="Results & reports"
        description="The complete audited solution of the active structure: determinacy and stability classification, support reactions, member axial forces, the equilibrium system A·X = b, and every independent verification check. Export it as Markdown or JSON, or print it."
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={reVerify} disabled={!analysis || invalid || verifyTask.loading}>
              {verifyTask.loading ? <Spinner size={14} /> : <ShieldCheck size={14} />} Re-verify
            </button>
            <button type="button" className="btn btn-secondary" onClick={exportMarkdown} disabled={!analysis}>
              <FileText size={14} /> Markdown report
            </button>
            <button type="button" className="btn btn-secondary" onClick={exportJson} disabled={!analysis}>
              <Download size={14} /> Export JSON
            </button>
            <button type="button" className="btn btn-primary" onClick={printReport} disabled={!analysis}>
              <Printer size={14} /> Print
            </button>
          </>
        }
        meta={[
          { label: 'structure', value: structure.name || 'Untitled' },
          { label: 'status', value: statusLabel(analysis?.status) },
          { label: 'verification', value: analysis?.verification?.verified ? 'verified' : 'not verified' },
          { label: 'source', value: counts.nodes ? `${counts.nodes} nodes · ${counts.members} members` : 'empty draft' },
        ]}
      />

      {error ? <ErrorBanner error={error} title="The automatic analysis request failed" className="mb-4" /> : null}

      {loading && !analysis ? <LoadingBlock label="Solving A·X = b and checking equilibrium…" rows={7} /> : null}

      {/* Empty draft ----------------------------------------------------------- */}
      {!loading && counts.nodes === 0 ? (
        <div className="card flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/30 bg-accent/[0.07] text-accent">
            <Triangle size={22} />
          </div>
          <h2 className="mt-4 text-[16px] font-semibold text-ink">There is no structure to report yet</h2>
          <p className="mt-1.5 max-w-md text-[12.5px] leading-relaxed text-muted">
            Load a built-in truss template in the Structure Designer (triangle, Warren bridge, Pratt truss, braced square or four-bar mechanism), or draw a
            structure from scratch. This page updates automatically as soon as the model is solved.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link to="/designer" className="btn btn-primary">
              Open Structure Designer <ArrowRight size={13} />
            </Link>
            <Link to="/" className="btn btn-secondary">
              Back to dashboard
            </Link>
          </div>
        </div>
      ) : null}

      {/* Invalid structure ------------------------------------------------------ */}
      {analysis && invalid && counts.nodes > 0 ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-warning/45 bg-warning/[0.06] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle size={16} className="text-warning" />
                <h2 className="text-[13.5px] font-semibold text-warning">The structure failed validation — nothing was solved</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge tone="warning" dot>
                  invalid structure
                </Badge>
                <VerificationBadge source={analysis} label="Not verified" />
              </div>
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-ink/90">
              {analysis.message || 'Correct the issues below in the Structure Designer. No member forces or reactions are reported for an invalid model.'}
            </p>
          </div>
          <div className="card p-4">
            <SectionTitle icon={AlertTriangle} hint={`${issueCount} issue(s)`}>
              Validation issues
            </SectionTitle>
            <ul className="space-y-2">
              {(analysis.issues || []).map((issue, index) => (
                <li key={index} className="flex items-start gap-2.5 rounded-lg border border-warning/25 bg-bg/30 px-3 py-2.5">
                  <span className="mono mt-0.5 shrink-0 rounded border border-warning/40 px-1.5 py-0.5 text-[9.5px] text-warning">{issue.code}</span>
                  <span className="text-[12px] leading-relaxed text-ink/90">{issue.message}</span>
                </li>
              ))}
              {!issueCount ? <li className="text-[12px] text-muted">The backend reported invalid input without a detailed issue list.</li> : null}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/designer" className="btn btn-primary btn-sm">
                Fix in Structure Designer <ArrowRight size={12} />
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {/* Full report ------------------------------------------------------------ */}
      {analysis && !invalid ? (
        <div className="space-y-4">
          {/* Verdict */}
          <div
            className={`rounded-xl border p-4 ${
              analysis.status === 'determinate'
                ? 'border-success/30 bg-success/[0.05]'
                : analysis.status === 'indeterminate'
                  ? 'border-gold/30 bg-gold/[0.05]'
                  : 'border-warning/40 bg-warning/[0.06]'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                    analysis.status === 'determinate'
                      ? 'border-success/35 bg-success/10 text-success'
                      : analysis.status === 'indeterminate'
                        ? 'border-gold/35 bg-gold/10 text-gold'
                        : 'border-warning/40 bg-warning/10 text-warning'
                  }`}
                >
                  {analysis.status === 'determinate' ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[14px] font-semibold text-ink">
                      {analysis.status === 'determinate'
                        ? 'Statically determinate and stable'
                        : analysis.status === 'indeterminate'
                          ? 'Statically indeterminate'
                          : analysis.status === 'unstable'
                            ? 'Unstable mechanism'
                            : statusLabel(analysis.status)}
                    </h2>
                    <StatusBadge status={analysis.status} />
                    <VerificationBadge source={analysis} />
                  </div>
                  <p className="mt-1.5 max-w-3xl text-[12px] leading-relaxed text-ink/90">{analysis.message}</p>
                  {structure.description ? <p className="mt-1 text-[11px] leading-relaxed text-muted">{structure.description}</p> : null}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <Badge tone={toneOfStatus}>{analysis.solver?.method || 'solver'}</Badge>
                {analysis.unique === false ? <Badge tone="gold">non-unique · minimum-norm representative</Badge> : null}
              </div>
            </div>
            {analysis.status !== 'determinate' ? (
              <p className="mt-3 rounded-lg border border-line/30 bg-bg/30 px-3 py-2 text-[11px] leading-relaxed text-muted">
                {analysis.status === 'indeterminate'
                  ? 'Equilibrium alone does not fix every member force. The vector below is the minimum-norm solution returned by the pseudo-inverse; compatibility of deformations would additionally require member stiffness (EA). It is shown as a representative solution, not a unique answer.'
                  : analysis.status === 'unstable'
                    ? 'rank(A) < 2n, so the equilibrium equations do not uniquely determine the unknowns and a mechanism exists. Any listed vector must not be read as a safe or complete force state; treat the structure as unstable.'
                    : 'The system A·X = b is inconsistent: the applied loads cannot be balanced by the available member and reaction forces in this model.'}
              </p>
            ) : null}
          </div>

          {/* Summary stats */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
            <StatCard label="Unknowns" value={analysis.counts?.unknowns} hint="m + r" small />
            <StatCard label="Equations" value={analysis.counts?.equations} hint="2n joint equations" small />
            <StatCard label="rank(A)" value={analysis.classification?.rank} hint={`augmented ${analysis.classification?.augmented_rank}`} tone="accent" small />
            <StatCard label="Mechanisms" value={analysis.classification?.mechanism_count} hint="2n − rank(A)" tone={analysis.classification?.mechanism_count ? 'warning' : 'success'} small />
            <StatCard label="Indeterminacy" value={analysis.classification?.degree_of_indeterminacy} hint="unknowns − rank(A)" tone={analysis.classification?.degree_of_indeterminacy ? 'gold' : 'neutral'} small />
            <StatCard label="Stable" value={analysis.stable ? 'yes' : 'no'} hint="rank(A) = 2n" tone={analysis.stable ? 'success' : 'warning'} small />
            <StatCard label="Consistent" value={analysis.consistent ? 'yes' : 'no'} hint="rank(A) = rank([A|b])" tone={analysis.consistent ? 'success' : 'warning'} small />
            <StatCard
              label="Joint residual"
              value={formatResidual(analysis.verification?.joint_residual_max)}
              hint={`bound ${formatResidual(analysis.verification?.joint_residual_bound ?? analysis.verification?.checks?.[0]?.bound)}`}
              tone={analysis.verification?.verified ? 'success' : 'warning'}
              small
            />
          </div>

          {/* Canvas + classification */}
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_370px]">
            <div className="card min-w-0 p-4">
              <SectionTitle icon={Triangle} hint="colours: tension / compression / zero force · arrows: loads & reactions">
                Solved structure
              </SectionTitle>
              <TrussCanvas
                structure={structure}
                analysis={analysis}
                tool="select"
                selected={null}
                onSelect={() => {}}
                onAddNode={() => {}}
                onAddMember={() => {}}
                onMoveNode={() => {}}
                onEndDrag={() => {}}
                onDeleteNode={() => {}}
                onDeleteMember={() => {}}
                showForces
                showReactions
                showLabels
                height={430}
              />
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                Read-only view: drag the background to pan and scroll to zoom. Edit geometry, supports and loads in the{' '}
                <Link to="/designer" className="link">
                  Structure Designer
                </Link>
                .
              </p>
            </div>

            <div className="min-w-0 space-y-4">
              <div className="card p-4">
                <SectionTitle icon={Activity} hint="rank, nullity and count conditions">
                  Classification
                </SectionTitle>
                <dl className="space-y-1.5 text-[11.5px]">
                  {[
                    ['Status', statusLabel(analysis.status)],
                    ['Determinacy by count', analysis.classification?.determinacy_by_count || (analysis.counts?.indeterminacy_by_count > 0 ? `indeterminate (degree ${analysis.counts.indeterminacy_by_count})` : analysis.counts?.indeterminacy_by_count < 0 ? `unstable by count (${Math.abs(analysis.counts.indeterminacy_by_count)} short)` : 'determinate by count')],
                    ['m (members)', analysis.counts?.members],
                    ['r (reaction components)', analysis.counts?.reaction_components],
                    ['n (nodes)', analysis.counts?.nodes],
                    ['rank(A)', analysis.classification?.rank],
                    ['rank([A | b])', analysis.classification?.augmented_rank],
                    ['Nullity of A', analysis.classification?.nullity],
                    ['Self-stress dimension', analysis.classification?.self_stress_dimension],
                    ['Mechanism count', analysis.classification?.mechanism_count],
                    ['Degree of indeterminacy', analysis.classification?.degree_of_indeterminacy],
                    ['Stable / consistent / unique', `${analysis.stable ? 'yes' : 'no'} / ${analysis.consistent ? 'yes' : 'no'} / ${analysis.unique ? 'yes' : 'no'}`],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-baseline justify-between gap-3 border-b border-line/20 pb-1 last:border-0">
                      <dt className="text-muted">{label}</dt>
                      <dd className="mono text-right text-ink/90">{value ?? '—'}</dd>
                    </div>
                  ))}
                </dl>
                {analysis.classification?.maxwell_count?.statement ? (
                  <p className="mt-2.5 rounded-lg border border-line/30 bg-bg/25 px-3 py-2 text-[10.5px] leading-relaxed text-muted">
                    Count condition: m + r = {analysis.classification.maxwell_count.members} + {analysis.classification.maxwell_count.unknowns - analysis.classification.maxwell_count.members} compared with 2n ={' '}
                    {analysis.classification.counts?.equations ?? analysis.counts?.equations}. {analysis.classification.maxwell_count.statement}.
                  </p>
                ) : null}
                {analysis.solver?.name ? (
                  <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                    Solver: <span className="text-ink/85">{analysis.solver.name}</span>
                    {typeof analysis.solver.determinant === 'number' ? ` · det(A) = ${formatNumber(analysis.solver.determinant, { digits: 5 })}` : ''}
                  </p>
                ) : null}
              </div>

              {analysis.issues?.length || warningList.length ? (
                <div className="card p-4">
                  <SectionTitle icon={Info} hint="from validation and classification">
                    Issues &amp; warnings
                  </SectionTitle>
                  <ul className="space-y-1.5">
                    {(analysis.issues || []).map((issue, index) => (
                      <li key={`i-${index}`} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted">
                        <AlertTriangle size={12} className="mt-0.5 shrink-0 text-warning" />
                        <span>
                          <span className="mono mr-1.5 rounded border border-warning/35 px-1 text-[9.5px] text-warning">{issue.code}</span>
                          {issue.message}
                        </span>
                      </li>
                    ))}
                    {warningList.map((warning, index) => (
                      <li key={`w-${index}`} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-gold/90">
                        <Info size={12} className="mt-0.5 shrink-0" />
                        <span>{typeof warning === 'string' ? warning : warning.message || JSON.stringify(warning)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="rounded-xl border border-line/35 bg-bg/25 p-4">
                  <p className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted">
                    <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-success" />
                    <span>No validation issues or warnings were reported for this structure.</span>
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Loads & reactions */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card p-4">
              <SectionTitle icon={Wind} hint={`${analysis.loads?.length ?? 0} joint load(s)`} actions={analysis.load_resultant ? <Badge tone="accent">|R| = {formatFixed(analysis.load_resultant.magnitude, 3)} kN</Badge> : null}>
                Applied joint loads
              </SectionTitle>
              {analysis.loads?.length ? (
                <>
                  <div className="table-wrap">
                    <table className="table-base">
                      <thead>
                        <tr>
                          <th>Node</th>
                          <th className="text-right">Magnitude (kN)</th>
                          <th className="text-right">Angle (° CCW)</th>
                          <th className="text-right">Fx (kN)</th>
                          <th className="text-right">Fy (kN)</th>
                          <th>Direction</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analysis.loads.map((load) => (
                          <tr key={load.id}>
                            <td className="font-medium text-ink">
                              {nodeLabel(nodeById, load.node)}
                              {load.label ? <span className="ml-1.5 text-[10.5px] text-muted">({load.label})</span> : null}
                            </td>
                            <td className="mono text-right">{formatNumber(load.magnitude, { digits: 4 })}</td>
                            <td className="mono text-right">{formatNumber(load.angle_deg, { digits: 3 })}</td>
                            <td className="mono text-right">{formatNumber(load.fx, { digits: 4 })}</td>
                            <td className="mono text-right">{formatNumber(load.fy, { digits: 4 })}</td>
                            <td className="text-[11.5px] text-muted">
                              {load.direction} {load.arrow}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {analysis.load_resultant ? (
                    <p className="mono mt-2.5 text-[11px] text-muted">
                      Resultant R = ({formatNumber(analysis.load_resultant.fx, { digits: 4 })}, {formatNumber(analysis.load_resultant.fy, { digits: 4 })}) kN · |R| ={' '}
                      {formatNumber(analysis.load_resultant.magnitude, { digits: 4 })} kN at {formatNumber(analysis.load_resultant.angle_deg, { digits: 2 })}° (
                      {analysis.load_resultant.label}, {analysis.load_resultant.arrow})
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="text-[11.5px] text-muted">No joint loads act on this structure. It may still be solved; reactions will be zero.</p>
              )}
            </div>

            <div className="card p-4">
              <SectionTitle icon={CircleDot} hint={`${analysis.reactions?.length ?? 0} reaction component(s) · forces of support on structure`}>
                Support reactions
              </SectionTitle>
              {analysis.reactions?.length ? (
                <div className="table-wrap">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Symbol</th>
                        <th>Node</th>
                        <th>Support</th>
                        <th className="text-right">Value (kN)</th>
                        <th className="text-right">|R| (kN)</th>
                        <th>Direction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.reactions.map((reaction) => (
                        <tr key={reaction.symbol}>
                          <td className="mono font-medium text-accent">{reaction.symbol}</td>
                          <td>{nodeLabel(nodeById, reaction.node)}</td>
                          <td className="text-[11.5px] text-muted">{reaction.support_type}</td>
                          <td className={`mono text-right ${Math.abs(reaction.value) < 5e-13 ? 'text-muted' : 'text-ink'}`}>{formatNumber(reaction.value, { digits: 5 })}</td>
                          <td className="mono text-right">{formatNumber(reaction.abs_value, { digits: 5 })}</td>
                          <td className="text-[11.5px] text-muted">{reaction.direction}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-[10.5px] leading-relaxed text-muted">
                  No reaction components were returned. This happens when no support is assigned, when the model is unresolved, or when the equations are
                  inconsistent.
                </p>
              )}
              <p className="mt-2.5 text-[10.5px] leading-relaxed text-muted">{analysis.sign_convention}</p>
            </div>
          </div>

          {/* Member forces */}
          <div className="card p-4">
            <SectionTitle
              icon={FileBarChart2}
              hint={`${analysis.member_forces?.length ?? 0} member(s) · positive = tension`}
              actions={
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="success">{forceSummary.tensionCount} tension</Badge>
                  <Badge tone="gold">{forceSummary.compressionCount} compression</Badge>
                  <Badge tone="neutral">{forceSummary.zeroCount} zero force</Badge>
                </div>
              }
            >
              Member axial forces
            </SectionTitle>
            {analysis.member_forces?.length ? (
              <>
                <div className="table-wrap">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th>Joints</th>
                        <th className="text-right">Length (m)</th>
                        <th className="text-right">Angle (°)</th>
                        <th className="text-right">Axial force (kN)</th>
                        <th className="text-right">|F| (kN)</th>
                        <th>Nature</th>
                        <th>Diagram label</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.member_forces.map((force) => (
                        <tr key={force.id}>
                          <td className="mono font-medium text-ink">{force.symbol}</td>
                          <td>
                            {nodeLabel(nodeById, force.a)} — {nodeLabel(nodeById, force.b)}
                          </td>
                          <td className="mono text-right">{formatNumber(force.length, { digits: 4 })}</td>
                          <td className="mono text-right">{formatNumber(force.angle_deg, { digits: 2 })}</td>
                          <td
                            className={`mono text-right font-medium ${
                              force.classification === 'tension' ? 'text-success' : force.classification === 'compression' ? 'text-gold' : 'text-muted'
                            }`}
                          >
                            {force.force > 0 ? '+' : ''}
                            {formatNumber(force.force, { digits: 5 })}
                          </td>
                          <td className="mono text-right">{formatNumber(force.abs_force, { digits: 5 })}</td>
                          <td>
                            <Badge tone={force.classification === 'tension' ? 'success' : force.classification === 'compression' ? 'gold' : 'neutral'} dot>
                              {force.classification}
                            </Badge>
                          </td>
                          <td className="mono text-[11px] text-muted">{force.label}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <StatCard label="Max tension" value={forceSummary.maxTension ? `${formatNumber(forceSummary.maxTension.force, { digits: 4 })} kN` : '—'} hint={forceSummary.maxTension ? `member ${forceSummary.maxTension.symbol} (${nodeLabel(nodeById, forceSummary.maxTension.a)}–${nodeLabel(nodeById, forceSummary.maxTension.b)})` : 'no tension member'} tone="success" small />
                  <StatCard label="Max compression" value={forceSummary.maxCompression ? `${formatNumber(forceSummary.maxCompression.abs_force, { digits: 4 })} kN` : '—'} hint={forceSummary.maxCompression ? `member ${forceSummary.maxCompression.symbol} · signed ${formatNumber(forceSummary.maxCompression.force, { digits: 4 })} kN` : 'no compression member'} tone="gold" small />
                  <StatCard label="Largest |F|" value={formatNumber(Math.max(0, ...(analysis.member_forces || []).map((item) => item.abs_force)), { digits: 4 })} hint="absolute axial force" tone="accent" small />
                  <StatCard label="Zero-force members" value={forceSummary.zeroCount} hint="signed force magnitude ≤ 10⁻⁹" small />
                </div>
                <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                  Positive force means tension (member pulls the joint), negative means compression (member pushes the joint). For an indeterminate truss these
                  values are the minimum-norm representative among infinitely many equilibrium solutions.
                </p>
              </>
            ) : (
              <p className="text-[11.5px] leading-relaxed text-muted">
                No member forces are available for this status. {analysis.status === 'inconsistent' ? 'The load vector lies outside the column space of A, so no equilibrium force state exists.' : analysis.status === 'unstable' ? 'The mechanism has kinematic freedom; check the classification above.' : 'Add members and supports to obtain forces.'}
              </p>
            )}
          </div>

          {/* Equilibrium system */}
          <div className="card p-4">
            <SectionTitle
              icon={Activity}
              hint={`A is ${analysis.shape?.rows ?? '—'}×${analysis.shape?.cols ?? '—'} · each pair of rows is ΣFx = 0, ΣFy = 0 at one joint`}
              actions={
                <div className="flex flex-wrap gap-1.5">
                  {analysis.unique ? <Badge tone="success" dot>unique solution</Badge> : <Badge tone="gold" dot>non-unique · min-norm representative</Badge>}
                  <Badge tone="neutral">{analysis.unknown_labels?.length ?? 0} unknown(s)</Badge>
                </div>
              }
            >
              Equilibrium system A·X = b
            </SectionTitle>
            {analysis.A?.length ? (
              <>
                <div className="flex flex-wrap items-start gap-x-7 gap-y-4 overflow-x-auto pb-1">
                  <div>
                    <p className="label mb-2">Unknown vector X</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(analysis.unknown_labels || []).map((label, index) => (
                        <span key={label} className="mono rounded-lg border border-line/40 bg-bg/40 px-2.5 py-1.5 text-[11.5px] text-ink">
                          <span className="mr-1.5 text-[9.5px] text-accent">x{index + 1}</span>
                          {label}
                        </span>
                      ))}
                    </div>
                    <p className="mt-2 max-w-md text-[10.5px] leading-relaxed text-muted">
                      Member unknowns are T₁ … T_m (tension positive); reactions are R&#123;node&#125;x / R&#123;node&#125;y in global +x / +y.
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-start gap-x-7 gap-y-5 overflow-x-auto pb-1">
                  <div>
                    <MatrixView
                      matrix={analysis.A}
                      digits={4}
                      dense
                      caption="A (equilibrium matrix)"
                      rowLabels={analysis.equations?.map((eq) => eq.label?.replace(' = 0', ''))}
                      columnLabels={analysis.unknown_labels}
                    />
                  </div>
                  <div>
                    <p className="label mb-2">Right-hand side b = −F_ext</p>
                    <MatrixView
                      matrix={(analysis.b || []).map((value) => [value])}
                      digits={4}
                      dense
                      caption="b"
                      rowLabels={analysis.equations?.map((eq) => eq.label?.replace(' = 0', ''))}
                    />
                  </div>
                  <div>
                    <p className="label mb-2">Solution vector X</p>
                    {Array.isArray(analysis.solution) ? (
                      <MatrixView
                        matrix={analysis.solution.map((value) => [value])}
                        digits={6}
                        dense
                        caption={analysis.unique ? 'X = A⁻¹b (kN)' : 'X = A⁺b, minimum-norm representative (kN)'}
                        rowLabels={analysis.unknown_labels}
                      />
                    ) : (
                      <p className="mono rounded-lg border border-dashed border-line/45 px-2.5 py-2 text-[11.5px] text-muted">no solution vector returned</p>
                    )}
                  </div>
                </div>

                {analysis.solution_labeled?.length ? (
                  <div className="mt-3">
                    <p className="label mb-1.5">Labelled solution</p>
                    <div className="flex flex-wrap gap-1.5">
                      {analysis.solution_labeled.map((item) => (
                        <span key={item.symbol} className="mono rounded-lg border border-accent/25 bg-accent/[0.05] px-2.5 py-1.5 text-[12px] text-ink">
                          <span className="mr-1.5 text-accent">{item.symbol}</span>
                          {item.kind === 'member' && Math.abs(item.value) > 1e-9 ? (item.value > 0 ? 'T ' : 'C ') : ''}
                          {formatNumber(Math.abs(item.value), { digits: 5 })} kN
                          <span className="ml-1.5 text-[9.5px] text-muted">{item.kind}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}

                <Disclosure title="Row-by-row equilibrium equations" subtitle={`${analysis.equations?.length ?? 0} rows`} className="mt-3" defaultOpen={false}>
                  <div className="table-wrap">
                    <table className="table-base">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Equation</th>
                          <th>Left-hand side (coefficient · unknown)</th>
                          <th className="text-right">Right-hand side</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(analysis.equations || []).map((equation, index) => (
                          <tr key={index}>
                            <td className="mono text-muted">{index + 1}</td>
                            <td className="whitespace-nowrap text-ink/90">{equation.label}</td>
                            <td className="mono text-[11px] leading-relaxed text-muted">{rowExpression(analysis.A[index] || [], analysis.unknown_labels)}</td>
                            <td className="mono text-right text-ink/90">{formatNumber(analysis.b?.[index], { digits: 5 })}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Disclosure>
              </>
            ) : (
              <p className="text-[11.5px] text-muted">No equilibrium system was assembled for this structure.</p>
            )}
          </div>

          {/* Verification + joint equilibrium */}
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
            <VerificationPanel source={analysis} title="Independent verification of the structural solution" />
            <div className="space-y-4">
              <div className="card p-4">
                <SectionTitle icon={Activity} hint="residual of A·X − b per joint">
                  Joint equilibrium
                </SectionTitle>
                {analysis.joint_equilibrium?.length ? (
                  <div className="table-wrap">
                    <table className="table-base">
                      <thead>
                        <tr>
                          <th>Joint</th>
                          <th className="text-right">ΣFx residual (kN)</th>
                          <th className="text-right">ΣFy residual (kN)</th>
                          <th className="text-right">∞-norm</th>
                          <th>Check</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analysis.joint_equilibrium.map((row) => (
                          <tr key={row.node}>
                            <td className="font-medium text-ink">{nodeLabel(nodeById, row.node)}</td>
                            <td className="mono text-right">{formatResidual(row.residual_fx)}</td>
                            <td className="mono text-right">{formatResidual(row.residual_fy)}</td>
                            <td className="mono text-right">{formatResidual(row.residual_inf)}</td>
                            <td>
                              <Badge tone={row.ok ? 'success' : 'warning'} dot>
                                {row.ok ? 'ok' : 'check'}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-[11.5px] text-muted">No per-joint residual data was returned.</p>
                )}
              </div>

              <div className="card p-4">
                <SectionTitle icon={ShieldCheck} hint="POST /api/verify · kind = structure" actions={verifyTask.data ? <VerificationBadge verified={verifyTask.data.verified} /> : null}>
                  On-demand re-verification
                </SectionTitle>
                {verifyTask.error ? <ErrorBanner error={verifyTask.error} title="Re-verification failed" className="mb-2.5" /> : null}
                {verifyTask.data ? (
                  <>
                    <p className={`rounded-lg border px-3 py-2 text-[11.5px] leading-relaxed ${verifyTask.data.verified ? 'border-success/30 bg-success/[0.05] text-ink/90' : 'border-warning/40 bg-warning/[0.05] text-ink/90'}`}>
                      {verifyTask.data.message}
                    </p>
                    <ul className="mt-2.5 space-y-1.5">
                      {(verifyTask.data.checks || []).map((check, index) => (
                        <li key={index} className="flex items-start justify-between gap-3 border-b border-line/20 pb-1.5 text-[11px] last:border-0">
                          <span className="flex items-start gap-1.5 text-muted">
                            <CheckCircle2 size={12} className={`mt-0.5 shrink-0 ${check.passed ? 'text-success' : 'text-warning'}`} />
                            {check.name}
                          </span>
                          <span className="mono shrink-0 text-ink/85">{check.value !== undefined ? formatResidual(check.value) : check.passed ? 'ok' : 'fail'}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                      Re-verification recomputes the equilibrium residual, an independent NumPy solution and global force/moment balance directly from the current
                      structure, without reusing the cached analysis result.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-[11.5px] leading-relaxed text-muted">
                      The automatic analysis already includes independent NumPy cross-checks, global equilibrium and joint-equilibrium residuals. Press{' '}
                      <strong className="text-ink/85">Re-verify</strong> above to run an additional fresh verification request against the current structure.
                    </p>
                    {!verifyTask.loading ? (
                      <button type="button" className="btn btn-secondary btn-sm mt-2.5" onClick={reVerify}>
                        <ShieldCheck size={12} /> Run independent verification now
                      </button>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Assumptions */}
          <div className="rounded-xl border border-accent/20 bg-accent/[0.04] p-4">
            <p className="eyebrow mb-2">Scope, sign convention &amp; assumptions</p>
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <p className="text-[11.5px] leading-relaxed text-ink/85">{analysis.sign_convention}</p>
                <p className="mt-2 text-[11px] leading-relaxed text-muted">
                  This application analyses <strong className="text-ink/85">2D pin-jointed trusses</strong> in linear static equilibrium. It does not perform
                  frame analysis, buckling checks, dynamic analysis, yielding or code-based design checks.
                </p>
              </div>
              <ul className="space-y-1.5">
                {ASSUMPTIONS.map((item, index) => (
                  <li key={index} className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
                    <CheckCircle2 size={12} className="mt-0.5 shrink-0 text-accent/70" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
