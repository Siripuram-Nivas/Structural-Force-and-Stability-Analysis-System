import {
  Activity,
  BookOpen,
  DraftingCompass,
  FileBarChart2,
  FunctionSquare,
  Grid3x3,
  LayoutDashboard,
  Layers,
  Repeat,
  RotateCcw,
  Sigma,
  Wind,
} from 'lucide-react'

export const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, description: 'Workspace, templates and module map' }],
  },
  {
    label: 'Structural analysis',
    items: [
      { to: '/designer', label: 'Structure Designer', icon: DraftingCompass, description: 'Interactive 2D truss editor' },
      { to: '/loads', label: 'Loads & Forces', icon: Wind, description: 'Vector resolution and direction space' },
      { to: '/results', label: 'Results & Reports', icon: FileBarChart2, description: 'Forces, reactions and verification' },
    ],
  },
  {
    label: 'Linear algebra core',
    items: [
      { to: '/matrix', label: 'Matrix Laboratory', icon: Grid3x3, description: 'Rank, determinant, inverse, subspaces' },
      { to: '/solver', label: 'Equation Solver', icon: Sigma, description: 'Gaussian, Gauss–Jordan, LU, iterative' },
      { to: '/transformations', label: 'Linear Transformations', icon: RotateCcw, description: '2D maps, rank–nullity and geometry' },
      { to: '/eigen', label: 'Eigenvalue Analysis', icon: Activity, description: 'Spectra, diagonalization, stiffness' },
    ],
  },
  {
    label: 'Theory of equations',
    items: [
      { to: '/polynomial', label: 'Polynomial Analysis', icon: FunctionSquare, description: 'Roots, Vieta, formation, transformation' },
      { to: '/reciprocal', label: 'Reciprocal Equations', icon: Repeat, description: 'Palindromic equations and u-substitution' },
    ],
  },
  {
    label: 'Decomposition',
    items: [{ to: '/svd', label: 'SVD Studio', icon: Layers, description: 'A = UΣVᵀ, rank, pseudo-inverse, low rank' }],
  },
  {
    label: 'Reference',
    items: [{ to: '/syllabus', label: 'Syllabus Mapping', icon: BookOpen, description: 'All 10 modules and where they live' }],
  },
]

export const PAGE_TITLES = NAV_GROUPS.flatMap((group) => group.items).reduce((map, item) => {
  map[item.to] = item.label
  return map
}, {})

export function pageTitleFor(pathname) {
  if (pathname === '/') return 'Dashboard'
  const match = NAV_GROUPS.flatMap((group) => group.items)
    .filter((item) => item.to !== '/')
    .find((item) => pathname.startsWith(item.to))
  return match?.label || 'Not found'
}
