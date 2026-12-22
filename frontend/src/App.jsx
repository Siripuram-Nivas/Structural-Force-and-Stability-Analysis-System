import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './layouts/AppLayout'
import { DashboardPage } from './pages/DashboardPage'
import { StructureDesignerPage } from './pages/StructureDesignerPage'
import { LoadsForcesPage } from './pages/LoadsForcesPage'
import { MatrixLabPage } from './pages/MatrixLabPage'
import { EquationSolverPage } from './pages/EquationSolverPage'
import { TransformationsPage } from './pages/TransformationsPage'
import { EigenPage } from './pages/EigenPage'
import { PolynomialPage } from './pages/PolynomialPage'
import { ReciprocalPage } from './pages/ReciprocalPage'
import { SvdStudioPage } from './pages/SvdStudioPage'
import { ResultsReportsPage } from './pages/ResultsReportsPage'
import { SyllabusMappingPage } from './pages/SyllabusMappingPage'

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<DashboardPage />} />
        <Route path="designer" element={<StructureDesignerPage />} />
        <Route path="loads" element={<LoadsForcesPage />} />
        <Route path="matrix" element={<MatrixLabPage />} />
        <Route path="solver" element={<EquationSolverPage />} />
        <Route path="transformations" element={<TransformationsPage />} />
        <Route path="eigen" element={<EigenPage />} />
        <Route path="polynomial" element={<PolynomialPage />} />
        <Route path="reciprocal" element={<ReciprocalPage />} />
        <Route path="svd" element={<SvdStudioPage />} />
        <Route path="results" element={<ResultsReportsPage />} />
        <Route path="syllabus" element={<SyllabusMappingPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
