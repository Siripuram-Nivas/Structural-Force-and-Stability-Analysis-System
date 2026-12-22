# STRUCTURA — Structural Force and Stability Analysis System

A full-stack linear-algebra engineering workbench for 2D pin-jointed truss analysis and interactive exploration of core linear algebra methods.

## Features

- **2D Truss Structural Analysis:** Model nodes, members, supports, and loads; assemble and solve the joint-equilibrium system $A X = b$; and classify structures as determinate, indeterminate, unstable, inconsistent, or invalid using $\operatorname{rank}(A)$ and $\operatorname{rank}([A \mid b])$.
- **Independent Verification:** Every numerical result is cross-checked against independent residual and NumPy verification checks.
- **Interactive Linear Algebra Modules:**
  - Vectors & Forces Lab
  - Matrix Operations & RREF Analysis
  - Linear System Solvers (Gaussian elimination, Gauss–Jordan, LU decomposition, Jacobi, Gauss–Seidel)
  - Linear Transformations
  - Eigenvalues & Eigenvectors
  - Polynomial Roots & Vieta's Formulas, Equation Formation & Transformation
  - Reciprocal Equations
  - Singular Value Decomposition (SVD)

## Tech Stack

- **Frontend (`frontend/`):** React 19, Vite 6, Tailwind CSS 4, Plotly.js, Axios, React Router
- **Backend (`backend/`):** Python, FastAPI, Uvicorn, Pydantic, NumPy, SciPy
- **Persistence:** File-backed JSON store (`backend/data/structures.json`, configurable via `STRUCTURA_DATA_FILE`)

## Running Locally

### Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
API documentation is available at `http://127.0.0.1:8000/docs`.

### Frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173/` in your browser.

## Running Tests

- **Backend:**
  ```bash
  pytest tests/backend
  ```
- **Frontend:**
  ```bash
  cd frontend
  npm test
  ```
