import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  Boxes,
  Check,
  CircleDot,
  Download,
  DraftingCompass,
  FileBarChart2,
  FolderOpen,
  Info,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Triangle,
  Upload,
  Wind,
  X,
} from 'lucide-react'
import api from '../services/api'
import { useAnalysisContext } from '../state/AnalysisContext'
import { useStructure } from '../state/StructureContext'
import { useToast } from '../state/ToastContext'
import { PageHeader, SectionTitle } from '../components/ui/PageHeader'
import { Badge, StatusBadge } from '../components/ui/Badge'
import { VerificationBadge } from '../components/ui/VerificationBadge'
import { TrussCanvas } from '../components/truss/TrussCanvas'
import { NumberField, TextAreaField, TextField, SelectField } from '../components/ui/Field'
import { ErrorBanner } from '../components/ui/ErrorBanner'
import { EmptyState } from '../components/ui/EmptyState'
import { Spinner } from '../components/ui/Spinner'
import { MatrixView } from '../components/ui/MatrixView'
import { Disclosure } from '../components/ui/Disclosure'
import { downloadTextFile, formatFixed, formatNumber, safeFileName } from '../utils/format'

const CATEGORIES = ['Custom', 'Determinate', 'Indeterminate', 'Mechanism', 'Teaching example']

function ToolButton({ active, onClick, icon: Icon, children }) {
  return (
    <button type="button" onClick={onClick} className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}>
      {Icon ? <Icon size={12} /> : null}
      {children}
    </button>
  )
}

export function StructureDesignerPage() {
  const toast = useToast()
  const {
    structure,
    dispatch,
    counts,
    loadStructure,
    loadTemplate,
    newStructure,
    payload,
    source,
    canUndo,
    canRedo,
    undo,
    redo,
  } = useStructure()
  const { analysis, loading: analysing, error: analysisError } = useAnalysisContext()

  const [selection, setSelection] = useState(null)
  const [tool, setTool] = useState('select')
  const [fitToken, setFitToken] = useState(0)
  const [templates, setTemplates] = useState([])
  const [templateId, setTemplateId] = useState('')
  const [templatesLoading, setTemplatesLoading] = useState(true)
  const [busy, setBusy] = useState(null)
  const [saveName, setSaveName] = useState(structure.name)
  const [quickNode, setQuickNode] = useState({ x: 0, y: 0 })
  const fileRef = useRef(null)

  useEffect(() => {
    setSaveName(structure.name)
  }, [structure.name])

  const fetchTemplates = useCallback(async () => {
    setTemplatesLoading(true)
    try {
      const data = await api.templates()
      setTemplates(data.templates || [])
    } catch (error) {
      toast.error(error.message || 'Could not load templates.')
    } finally {
      setTemplatesLoading(false)
    }
  }, [toast])

  useEffect(() => {
    fetchTemplates()
  }, [fetchTemplates])

  const selectedNode = selection?.kind === 'node' ? structure.nodes.find((node) => node.id === selection.id) : null
  const selectedMember =
    selection?.kind === 'member' ? structure.members.find((member) => member.id === selection.id) : null
  const nodeById = useMemo(() => new Map(structure.nodes.map((node) => [node.id, node])), [structure.nodes])
  const memberLength = useMemo(() => {
    if (!selectedMember) return null
    const a = nodeById.get(selectedMember.nodes[0])
    const b = nodeById.get(selectedMember.nodes[1])
    if (!a || !b) return null
    return Math.hypot(b.x - a.x, b.y - a.y)
  }, [selectedMember, nodeById])

  // Clear selection when the referenced entity disappears (delete or undo).
  useEffect(() => {
    if (!selection) return
    if (selection.kind === 'node' && !structure.nodes.some((node) => node.id === selection.id)) setSelection(null)
    if (selection.kind === 'member' && !structure.members.some((member) => member.id === selection.id)) setSelection(null)
  }, [selection, structure.nodes, structure.members])

  const handleAddNode = useCallback(
    (x, y) => {
      dispatch({ type: 'ADD_NODE', x, y })
      setQuickNode({ x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) })
    },
    [dispatch],
  )

  const handleAddMember = useCallback(
    (a, b) => {
      const exists = structure.members.some(
        (member) => (member.nodes[0] === a && member.nodes[1] === b) || (member.nodes[0] === b && member.nodes[1] === a),
      )
      if (exists) {
        toast.info('Those nodes are already joined by a member.')
        return
      }
      dispatch({ type: 'ADD_MEMBER', a, b })
    },
    [dispatch, structure.members, toast],
  )

  const handleDeleteNode = useCallback(
    (id) => {
      dispatch({ type: 'DELETE_NODE', id })
      setSelection(null)
    },
    [dispatch],
  )

  const handleDeleteMember = useCallback(
    (id) => {
      dispatch({ type: 'DELETE_MEMBER', id })
      setSelection(null)
    },
    [dispatch],
  )

  const applyTemplate = async () => {
    if (!templateId) return
    if (counts.nodes > 0 && !window.confirm('Load this template? The current draft is replaced (local draft only — saved projects are untouched).')) return
    setBusy('template')
    try {
      const detail = await api.template(templateId)
      loadTemplate(detail)
      setSelection(null)
      setTool('select')
      setFitToken((value) => value + 1)
      toast.success(`Loaded “${detail.name}”.`)
    } catch (error) {
      toast.error(error.message || 'Could not load the template.')
    } finally {
      setBusy(null)
    }
  }

  const startBlank = () => {
    if (counts.nodes > 0 && !window.confirm('Start a blank structure? The current draft is cleared.')) return
    newStructure()
    setSelection(null)
    setTool('select')
  }

  const handleSave = async () => {
    if (!structure.name.trim()) {
      toast.error('Give the structure a name before saving.')
      return
    }
    setBusy('save')
    try {
      if (structure.id) {
        const updated = await api.updateStructure(structure.id, payload)
        loadStructure(updated, { label: `Saved project · ${updated.name}` })
        toast.success(`Updated “${updated.name}”.`)
      } else {
        const created = await api.createStructure(payload)
        loadStructure(created, { label: `Saved project · ${created.name}` })
        toast.success(`Saved “${created.name}”.`)
      }
    } catch (error) {
      toast.error(error.message || 'Could not save the project.')
    } finally {
      setBusy(null)
    }
  }

  const handleSaveAsNew = async () => {
    setBusy('save-new')
    try {
      const { id, ...rest } = payload
      const created = await api.createStructure({ ...rest, name: structure.name.trim() || 'Untitled copy' })
      loadStructure(created, { label: `Saved project · ${created.name}` })
      toast.success(`Saved a copy as “${created.name}”.`)
    } catch (error) {
      toast.error(error.message || 'Could not save the copy.')
    } finally {
      setBusy(null)
    }
  }

  const handleExport = () => {
    const body = JSON.stringify(payload, null, 2)
    downloadTextFile(`${safeFileName(structure.name)}.json`, body, 'application/json')
    toast.success('Structure exported as JSON.')
  }

  const handleImportFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      if (!Array.isArray(parsed.nodes)) throw new Error('The file does not contain a nodes array.')
      loadStructure(parsed, { label: `Imported JSON · ${file.name}` })
      setSelection(null)
      setFitToken((value) => value + 1)
      toast.success(`Imported “${file.name}”.`)
    } catch (error) {
      toast.error(error.message || 'The file is not a valid STRUCTURA structure.')
    }
  }

  const addLoadToSelected = () => {
    if (!selectedNode) return
    dispatch({ type: 'ADD_LOAD', node: selectedNode.id, magnitude: 10, angle_deg: -90, label: 'P' })
  }

  const setSupport = (type, axis = 'y') => {
    if (!selectedNode) return
    dispatch({ type: 'SET_SUPPORT', node: selectedNode.id, supportType: type, axis })
  }

  const nodeSupport = selectedNode ? structure.supports.find((support) => support.node === selectedNode.id) : null
  const nodeLoads = selectedNode ? structure.loads.filter((load) => load.node === selectedNode.id) : []
  const issues = analysis?.issues || []
  const warnings = analysis?.warnings || analysis?.validation?.warnings || []
  const classification = analysis?.classification
  const equationLabels = analysis?.equations?.map((eq) => eq.label?.replace(' = 0', ''))

  const matrixPreview = analysis?.A ? (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 overflow-x-auto">
          <MatrixView
            matrix={analysis.A}
            digits={3}
            rowLabels={equationLabels}
            columnLabels={analysis.unknown_labels?.slice(0, analysis.A[0]?.length)}
            dense
          />
        </div>
        <div className="min-w-0 overflow-x-auto">
          <MatrixView
            matrix={analysis.A.map((row, index) => [row, analysis.b?.[index] ?? 0])}
            digits={3}
            rowLabels={equationLabels}
            columnLabels={['A', 'b']}
            dense
            caption="Augmented [A | b]"
          />
        </div>
      </div>
      <p className="text-[11px] leading-relaxed text-muted">
        Each pair of rows enforces joint equilibrium: <span className="mono">ΣFx = 0</span> and <span className="mono">ΣFy = 0</span>. Tension is
        positive; reactions are the forces of the support on the truss.
      </p>
    </div>
  ) : null

  return (
    <div>
      <PageHeader
        eyebrow="Module 1–2 · Structural modelling"
        title="Structure designer"
        description="Place joints, draw members, assign ideal supports and joint loads. Every edit is solved automatically as A·X = b and checked for static determinacy, instability and equilibrium."
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={handleExport} title="Download the structure as JSON">
              <Download size={14} /> Export
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()} title="Import a structure JSON file">
              <Upload size={14} /> Import
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={handleImportFile} />
            <button type="button" className="btn btn-secondary" onClick={startBlank}>
              <Plus size={14} /> New
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSave} disabled={busy === 'save'}>
              {busy === 'save' ? <Spinner size={13} /> : <Save size={14} />}
              {structure.id ? 'Update saved' : 'Save project'}
            </button>
          </>
        }
        meta={[
          { label: 'draft', value: source.label },
          { label: 'nodes', value: counts.nodes },
          { label: 'members', value: counts.members },
          { label: 'supports', value: counts.supports },
          { label: 'loads', value: counts.loads },
          { label: 'draft id', value: structure.id || 'unsaved' },
        ]}
      />

      {/* Template strip */}
      <div className="card mb-4 flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Boxes size={15} className="shrink-0 text-accent" />
          <span className="text-[12px] font-medium text-ink">Templates</span>
        </div>
        <select
          className="input input-sm max-w-[320px] min-w-[200px] flex-1"
          value={templateId}
          onChange={(event) => setTemplateId(event.target.value)}
          aria-label="Choose a truss template"
        >
          <option value="">{templatesLoading ? 'Loading templates…' : 'Choose a built-in truss…'}</option>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.name}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-secondary btn-sm" onClick={applyTemplate} disabled={!templateId || busy === 'template'}>
          {busy === 'template' ? <Spinner size={12} /> : <FolderOpen size={13} />} Load template
        </button>
        <button type="button" className="btn-icon" onClick={fetchTemplates} title="Refresh templates" aria-label="Refresh templates">
          <RefreshCw size={13} className={templatesLoading ? 'animate-spin' : ''} />
        </button>
        <span className="ml-auto hidden items-center gap-1.5 text-[10.5px] text-muted lg:inline-flex">
          <Info size={12} /> Templates are solved immediately once loaded.
        </span>
      </div>

      {analysisError ? (
        <ErrorBanner
          error={analysisError}
          title="Automatic analysis unavailable"
          className="mb-4"
          onRetry={() => window.location.reload()}
        />
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_370px]">
        {/* Canvas column ---------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <ToolButton active={tool === 'select'} onClick={() => setTool('select')} icon={DraftingCompass}>
              Select / drag
            </ToolButton>
            <ToolButton active={tool === 'add-node'} onClick={() => setTool('add-node')} icon={Plus}>
              Add node
            </ToolButton>
            <ToolButton active={tool === 'add-member'} onClick={() => setTool('add-member')} icon={Triangle}>
              Add member
            </ToolButton>
            <ToolButton active={tool === 'delete'} onClick={() => setTool('delete')} icon={Trash2}>
              Delete
            </ToolButton>
            <span className="ml-auto flex items-center gap-1.5">
              <button type="button" className="btn-icon" onClick={undo} disabled={!canUndo} title="Undo" aria-label="Undo">
                <RefreshCw size={13} className="-scale-x-100" />
              </button>
              <button type="button" className="btn-icon" onClick={redo} disabled={!canRedo} title="Redo" aria-label="Redo">
                <RefreshCw size={13} />
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFitToken((value) => value + 1)}>
                Fit view
              </button>
            </span>
          </div>

          <TrussCanvas
            structure={structure}
            analysis={analysis}
            tool={tool}
            onToolChange={setTool}
            selected={selection}
            onSelect={setSelection}
            onAddNode={handleAddNode}
            onAddMember={handleAddMember}
            onMoveNode={(id, x, y, transient) => dispatch({ type: 'MOVE_NODE', id, x, y, transient })}
            onEndDrag={() => dispatch({ type: 'END_DRAG' })}
            onDeleteNode={handleDeleteNode}
            onDeleteMember={handleDeleteMember}
            height={560}
            fitToken={fitToken}
          />

          {/* Analysis summary under the canvas */}
          <div className="card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Activity size={15} className="text-accent" />
                <h2 className="text-[13px] font-semibold text-ink">Live equilibrium analysis</h2>
                {analysing ? <Spinner size={12} className="text-accent" /> : null}
                {analysis?.status ? <StatusBadge status={analysis.status} /> : null}
                {analysis ? <VerificationBadge source={analysis} /> : null}
              </div>
              <Link to="/results" className="btn btn-ghost btn-sm">
                <FileBarChart2 size={13} /> Full report
              </Link>
            </div>

            {analysis?.message ? (
              <p
                className={`mt-2.5 rounded-lg border px-3 py-2 text-[12px] leading-relaxed ${
                  analysis.status === 'determinate'
                    ? 'border-success/25 bg-success/[0.05] text-ink/90'
                    : 'border-warning/30 bg-warning/[0.05] text-ink/90'
                }`}
              >
                {analysis.message}
              </p>
            ) : !analysis && !analysing ? (
              <p className="mt-2 text-[12px] text-muted">Add nodes, members and supports to see the equilibrium verdict.</p>
            ) : null}

            {analysis && analysis.status !== 'invalid' ? (
              <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-1.5 text-[11.5px] sm:grid-cols-4">
                {[
                  ['Unknowns', analysis.counts?.unknowns],
                  ['Equations', analysis.counts?.equations],
                  ['rank(A)', classification?.rank],
                  ['Mechanisms', classification?.mechanism_count],
                  ['Indeterminacy', classification?.degree_of_indeterminacy],
                  ['Unique', analysis.unique ? 'yes' : 'no'],
                  ['Joint residual', formatNumber(analysis.verification?.joint_residual_max, { digits: 3 })],
                  ['Determinacy by count', classification?.determinacy_by_count],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-2 border-b border-line/20 pb-1">
                    <dt className="text-muted">{label}</dt>
                    <dd className="mono text-ink/90">{value ?? '—'}</dd>
                  </div>
                ))}
              </dl>
            ) : null}

            {issues.length ? (
              <ul className="mt-3 space-y-1.5">
                {issues.map((issue, index) => (
                  <li key={index} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted">
                    <AlertTriangle size={12} className="mt-0.5 shrink-0 text-warning" />
                    <span>
                      <span className="mono mr-1.5 rounded border border-warning/35 px-1 text-[9.5px] text-warning">{issue.code}</span>
                      {issue.message}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}

            {warnings.length ? (
              <ul className="mt-2.5 space-y-1">
                {warnings.map((warning, index) => (
                  <li key={index} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-gold/90">
                    <Info size={11} className="mt-0.5 shrink-0" />
                    <span>{typeof warning === 'string' ? warning : warning.message || JSON.stringify(warning)}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            {analysis?.A && matrixPreview ? (
              <Disclosure title="Equilibrium system A·X = b" subtitle={`${analysis.A.length} equations · ${analysis.unknown_labels?.length ?? 0} unknowns`} className="mt-3" icon={Activity}>
                {matrixPreview}
                {analysis.unknown_labels?.length ? (
                  <p className="mt-2 text-[11px] text-muted">
                    Unknowns: <span className="mono text-ink/85">{analysis.unknown_labels.join(', ')}</span>
                  </p>
                ) : null}
              </Disclosure>
            ) : null}
          </div>
        </div>

        {/* Inspector column ------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          <div className="card p-4">
            <SectionTitle icon={DraftingCompass} hint={selectedNode || selectedMember ? 'selected element' : 'nothing selected'}>
              {selectedNode ? `Joint ${selectedNode.label || selectedNode.id}` : selectedMember ? `Member ${selectedMember.id}` : 'Structure properties'}
            </SectionTitle>

            {selectedNode ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <NumberField
                    label="x coordinate"
                    unit="m"
                    value={selectedNode.x}
                    onChange={(value) => typeof value === 'number' && dispatch({ type: 'UPDATE_NODE', id: selectedNode.id, patch: { x: value } })}
                  />
                  <NumberField
                    label="y coordinate"
                    unit="m"
                    value={selectedNode.y}
                    onChange={(value) => typeof value === 'number' && dispatch({ type: 'UPDATE_NODE', id: selectedNode.id, patch: { y: value } })}
                  />
                </div>
                <TextField
                  label="Label"
                  value={selectedNode.label || ''}
                  onChange={(value) => dispatch({ type: 'UPDATE_NODE', id: selectedNode.id, patch: { label: value } })}
                />

                <div>
                  <p className="label mb-1.5">Support</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className={`btn btn-sm ${!nodeSupport ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => dispatch({ type: 'REMOVE_SUPPORT', node: selectedNode.id })}
                    >
                      Free
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${nodeSupport?.type === 'pin' ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => setSupport('pin')}
                    >
                      Pin (2 reactions)
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${nodeSupport?.type === 'roller' ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => setSupport('roller', nodeSupport?.axis || 'y')}
                    >
                      Roller (1 reaction)
                    </button>
                  </div>
                  {nodeSupport?.type === 'roller' ? (
                    <div className="mt-2 flex items-center gap-2">
                      <span className="text-[11px] text-muted">Reaction axis</span>
                      <button
                        type="button"
                        className={`btn btn-sm ${nodeSupport.axis !== 'x' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setSupport('roller', 'y')}
                      >
                        Vertical (y)
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${nodeSupport.axis === 'x' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setSupport('roller', 'x')}
                      >
                        Horizontal (x)
                      </button>
                    </div>
                  ) : null}
                  {nodeSupport ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm mt-1.5 px-1 text-warning/90"
                      onClick={() => dispatch({ type: 'REMOVE_SUPPORT', node: selectedNode.id })}
                    >
                      <X size={12} /> Remove support
                    </button>
                  ) : null}
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <p className="label">Joint loads</p>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={addLoadToSelected}>
                      <Plus size={12} /> Add load
                    </button>
                  </div>
                  {nodeLoads.length ? (
                    <ul className="space-y-2">
                      {nodeLoads.map((load) => (
                        <li key={load.id} className="rounded-lg border border-line/35 bg-bg/30 p-2.5">
                          <div className="grid grid-cols-3 gap-2">
                            <NumberField
                              label="Magnitude"
                              unit="kN"
                              value={load.magnitude}
                              inputClassName="input input-sm"
                              onChange={(value) =>
                                typeof value === 'number' && dispatch({ type: 'UPDATE_LOAD', id: load.id, patch: { magnitude: Math.max(0, value) } })
                              }
                            />
                            <NumberField
                              label="Angle"
                              unit="°"
                              value={load.angle_deg}
                              inputClassName="input input-sm"
                              onChange={(value) => typeof value === 'number' && dispatch({ type: 'UPDATE_LOAD', id: load.id, patch: { angle_deg: value } })}
                            />
                            <TextField
                              label="Label"
                              value={load.label || ''}
                              inputClassName="input input-sm"
                              onChange={(value) => dispatch({ type: 'UPDATE_LOAD', id: load.id, patch: { label: value } })}
                            />
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <span className="mono text-[10px] text-muted">
                              Fx {formatFixed(load.magnitude * Math.cos((load.angle_deg * Math.PI) / 180), 2)} · Fy{' '}
                              {formatFixed(load.magnitude * Math.sin((load.angle_deg * Math.PI) / 180), 2)} kN
                            </span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm px-1.5 text-warning/85"
                              onClick={() => dispatch({ type: 'DELETE_LOAD', id: load.id })}
                              aria-label={`Delete load ${load.id}`}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-muted">No load at this joint. Angles are measured counter-clockwise from +x; −90° points down.</p>
                  )}
                </div>

                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => handleDeleteNode(selectedNode.id)}
                >
                  <Trash2 size={12} /> Delete joint (and attached elements)
                </button>
              </div>
            ) : selectedMember ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">
                    {nodeById.get(selectedMember.nodes[0])?.label || selectedMember.nodes[0]} —{' '}
                    {nodeById.get(selectedMember.nodes[1])?.label || selectedMember.nodes[1]}
                  </Badge>
                  <span className="mono text-[11px] text-muted">L = {formatFixed(memberLength, 4)} m</span>
                </div>
                <NumberField
                  label="Axial rigidity EA"
                  unit="kN"
                  value={selectedMember.EA}
                  hint="Used only for the stiffness matrix K_ff in the eigenvalue laboratory, not for the method of joints."
                  onChange={(value) => typeof value === 'number' && dispatch({ type: 'UPDATE_MEMBER', id: selectedMember.id, patch: { EA: Math.max(0, value) } })}
                />
                <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteMember(selectedMember.id)}>
                  <Trash2 size={12} /> Delete member
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <TextField
                  label="Name"
                  value={structure.name}
                  onChange={(value) => dispatch({ type: 'SET_META', patch: { name: value } })}
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <SelectField
                    label="Category"
                    value={structure.category}
                    options={CATEGORIES.map((category) => ({ value: category, label: category }))}
                    onChange={(value) => dispatch({ type: 'SET_META', patch: { category: value } })}
                  />
                  <TextField
                    label="Draft id"
                    value={structure.id || 'unsaved'}
                    readOnly
                    className="opacity-80"
                  />
                </div>
                <TextAreaField
                  label="Description"
                  value={structure.description}
                  rows={3}
                  placeholder="What does this truss demonstrate?"
                  onChange={(value) => dispatch({ type: 'SET_META', patch: { description: value } })}
                />
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleSave} disabled={busy === 'save'}>
                    <Save size={12} /> {structure.id ? 'Update' : 'Save'}
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleSaveAsNew} disabled={busy === 'save-new'}>
                    {busy === 'save-new' ? <Spinner size={12} /> : <Save size={12} />} Save as new
                  </button>
                </div>
                <p className="text-[10.5px] leading-relaxed text-muted">
                  Click a joint or member on the canvas to edit it. With the <strong className="text-ink/85">Add node</strong> tool click empty
                  canvas; with <strong className="text-ink/85">Add member</strong> click two joints.
                </p>
              </div>
            )}
          </div>

          {/* Quick add joint */}
          <div className="card p-4">
            <SectionTitle icon={Plus} hint="grid coordinates">
              Quick add joint
            </SectionTitle>
            <div className="grid grid-cols-2 gap-2.5">
              <NumberField label="x" unit="m" value={quickNode.x} onChange={(value) => setQuickNode((node) => ({ ...node, x: typeof value === 'number' ? value : 0 }))} />
              <NumberField label="y" unit="m" value={quickNode.y} onChange={(value) => setQuickNode((node) => ({ ...node, y: typeof value === 'number' ? value : 0 }))} />
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm mt-2.5"
              onClick={() => dispatch({ type: 'ADD_NODE', x: quickNode.x, y: quickNode.y })}
            >
              <Plus size={12} /> Add joint at ({formatFixed(quickNode.x, 2)}, {formatFixed(quickNode.y, 2)})
            </button>
          </div>

          {/* Supports & loads overview */}
          <div className="card p-4">
            <SectionTitle icon={CircleDot} hint={`${structure.supports.length} support(s) · ${structure.loads.length} load(s)`}>
              Supports &amp; loads
            </SectionTitle>
            {structure.supports.length || structure.loads.length ? (
              <ul className="space-y-1.5">
                {structure.supports.map((support) => {
                  const node = nodeById.get(support.node)
                  return (
                    <li key={`s-${support.id}`} className="flex items-center justify-between gap-2 rounded-lg border border-line/30 bg-bg/25 px-2.5 py-1.5 text-[11.5px]">
                      <span className="flex min-w-0 items-center gap-2">
                        <Badge tone="gold">support</Badge>
                        <button type="button" className="link truncate text-left" onClick={() => setSelection({ kind: 'node', id: support.node })}>
                          {node?.label || `Node ${support.node}`}
                        </button>
                        <span className="text-muted">
                          {support.type === 'pin' ? 'pin · Rx, Ry' : `roller · R${support.axis === 'x' ? 'x' : 'y'}`}
                        </span>
                      </span>
                      <button
                        type="button"
                        className="btn-icon h-6 w-6"
                        title="Remove support"
                        aria-label="Remove support"
                        onClick={() => dispatch({ type: 'REMOVE_SUPPORT', id: support.id })}
                      >
                        <X size={11} />
                      </button>
                    </li>
                  )
                })}
                {structure.loads.map((load) => {
                  const node = nodeById.get(load.node)
                  return (
                    <li key={`l-${load.id}`} className="flex items-center justify-between gap-2 rounded-lg border border-line/30 bg-bg/25 px-2.5 py-1.5 text-[11.5px]">
                      <span className="flex min-w-0 items-center gap-2">
                        <Badge tone="gold">load</Badge>
                        <button type="button" className="link truncate text-left" onClick={() => setSelection({ kind: 'node', id: load.node })}>
                          {node?.label || `Node ${load.node}`}
                        </button>
                        <span className="mono text-muted">
                          {formatFixed(load.magnitude, 2)} kN @ {formatFixed(load.angle_deg, 1)}°
                        </span>
                      </span>
                      <button
                        type="button"
                        className="btn-icon h-6 w-6"
                        title="Delete load"
                        aria-label="Delete load"
                        onClick={() => dispatch({ type: 'DELETE_LOAD', id: load.id })}
                      >
                        <X size={11} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <EmptyState
                compact
                icon={CircleDot}
                title="No supports or loads yet"
                description="Select a joint and assign a pin or roller support, then add a joint load."
              />
            )}
          </div>

          {source.notes?.length ? (
            <div className="rounded-xl border border-accent/20 bg-accent/[0.04] p-4">
              <p className="eyebrow mb-2">Teaching notes</p>
              <ul className="space-y-1.5">
                {source.notes.map((note, index) => (
                  <li key={index} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted">
                    <Check size={12} className="mt-0.5 shrink-0 text-accent" />
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
