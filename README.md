# FraudShield AI

An educational, interview-defensible fintech AI prototype that pairs an interactive Next.js fraud simulator (**Rule-Based Mode**) with a Python Scikit-learn + FastAPI machine learning backend (**ML Prediction Mode**).

> **Disclaimer:** This is an educational prototype trained on synthetic mobile-money data (PaySim), not a production banking or payment-risk system.

---

## Attribution

- **Original collaborative repository:** [`Joker5766/FraudShieldAI`](https://github.com/Joker5766/FraudShieldAI.git) (original commits by Sudhanshu Ray).
- **ML Backend Upgrade:** Independent extension adding a real Scikit-learn training pipeline, FastAPI inference server, automated API tests, and an isolated ML Prediction Mode in the existing frontend.

---

## New ML Backend Capabilities

- **End-to-end training pipeline** (`backend/train_model.py`) using Pandas, Scikit-learn `Pipeline` + `ColumnTransformer`, and Joblib.
- **Leakage-safe feature selection:** Trains strictly on `type` and `amount` to predict `isFraud`, excluding account IDs, `isFlaggedFraud`, and all four balance columns.
- **Class imbalance handling:** Uses `LogisticRegression(class_weight="balanced")` and evaluates with Precision, Recall, F1-score, Confusion Matrix, and Average Precision (PR-AUC) in addition to Accuracy.
- **FastAPI REST API** (`backend/main.py`) exposing `/health`, `/predict`, and `/metrics` with Pydantic input validation and startup-only model loading.
- **Frontend ML Prediction Mode:** Connects to the FastAPI backend via `NEXT_PUBLIC_ML_BACKEND_URL`, displays live model risk scores, threshold decisions, evaluation metrics, and optional Gemini explanations without mixing heuristic scores into ML predictions.

---

## Technology Stack

- **Frontend:** Next.js 14, React 18, TypeScript, Tailwind CSS, Framer Motion, Recharts, `react-globe.gl`
- **ML & Backend:** Python 3.13, Pandas, NumPy, Scikit-learn, Joblib, FastAPI, Uvicorn, Pydantic, Pytest
- **Explanations (Optional):** Google Gemini API (`@google/generative-ai` via Next.js `/api/analyze` route)

---

## System Architecture

```mermaid
flowchart LR
    User["User Browser"] --> UI["Next.js Frontend (/simulator)"]
    UI -->|Rule-Based Mode| Heuristics["Client-Side Heuristic Rules"]
    UI -->|ML Prediction Mode: POST /predict| FastAPI["FastAPI Backend (backend/main.py)"]
    UI -->|GET /health & GET /metrics| FastAPI
    FastAPI -->|Startup Load| Joblib["Joblib Pipeline (backend/models/fraud_pipeline.joblib)"]
    FastAPI -->|Reads| Metrics["backend/metrics.json"]
    Train["backend/train_model.py"] -->|Fits on Train Split| Joblib
    Train -->|Evaluates on Test Split| Metrics
    PaySim["PaySim CSV (backend/data/)"] --> Train
    UI -->|POST /api/analyze| NextAPI["Next.js Route (/api/analyze)"]
    NextAPI -->|Server-Side Key| Gemini["Gemini API (Explanation Only)"]
```

---

## Dataset Source & Limitations

- **Dataset:** [PaySim Synthetic Financial Dataset for Fraud Detection](https://www.kaggle.com/datasets/ealaxi/paysim1)
- **Download Instructions:**
  1. Download the dataset CSV from Kaggle (`PS_20174392719_1491204439457_log.csv`).
  2. Place it inside `backend/data/` (or rename it to `backend/data/paysim.csv`).
  3. Raw CSV files are excluded from Git via `.gitignore`.
- **Limitations:** PaySim is synthetic mobile-money simulation data, not real bank card traffic. Fraudulent transactions are rare (~0.13% of rows), and simulator artifacts exist in the balance fields.

### Model Input Features vs. Excluded Features

| Status | Columns | Reason |
| --- | --- | --- |
| **Used** | `type`, `amount` | Available at prediction time without leakage |
| **Target** | `isFraud` | Binary label (`1` = Fraud, `0` = Legitimate) |
| **Excluded** | `oldbalanceOrg`, `newbalanceOrig`, `oldbalanceDest`, `newbalanceDest` | PaySim simulator balance-update artifacts can leak the fraud label |
| **Excluded** | `nameOrig`, `nameDest`, `isFlaggedFraud` | High-cardinality identifiers / rule-based flag not suitable as independent features |

---

## Data Preprocessing & Logistic Regression

1. **Validation & Cleaning:** `load_and_validate_dataset()` in `backend/train_model.py` reads only `step`, `type`, `amount`, and `isFraud`, drops missing rows, and enforces finite non-negative amounts.
2. **Train/Test Split:** `split_dataset()` prefers a chronological split on `step` (80% / 20%) when both classes exist in both partitions, falling back to a reproducible stratified split (`random_state=42`) otherwise.
3. **Preprocessing (`ColumnTransformer`):**
   - `OneHotEncoder(handle_unknown="ignore")` on `type` (`PAYMENT`, `TRANSFER`, `CASH_OUT`, `DEBIT`, `CASH_IN`).
   - `StandardScaler()` on `amount`.
4. **Classifier:** `LogisticRegression(class_weight="balanced", max_iter=1000, random_state=42)` wrapped in a single Scikit-learn `Pipeline` so training and inference apply identical transformations.
5. **Score Interpretation:** Because `class_weight="balanced"` reweights the minority class and no post-hoc probability calibration is applied, `predict_proba()` outputs are treated as a **model risk score** rather than a calibrated real-world fraud probability.

---

## Model Training Instructions (Windows)

```powershell
# 1. Create and activate Python virtual environment
python -m venv backend\.venv
backend\.venv\Scripts\Activate.ps1

# 2. Install dependencies
pip install -r backend\requirements.txt

# 3. Place PaySim CSV in backend\data\, then train and evaluate
python backend\train_model.py
```

This generates:
- `backend/models/fraud_pipeline.joblib`
- `backend/metrics.json`

### Evaluation Metrics

Actual evaluation metrics are written to `backend/metrics.json` when you run `python backend\train_model.py` against the downloaded PaySim CSV, and are displayed in the UI under **ML Prediction Mode → Model Evaluation** as well as `GET /metrics`.

> **Why Accuracy Alone Is Misleading:** When fraud accounts for ~0.13% of transactions, a trivial model that predicts `0` (Legitimate) for every transaction achieves ~99.87% accuracy while catching 0% of fraud. Precision, Recall, F1-score, Confusion Matrix counts, and Average Precision (PR-AUC) are therefore essential.

---

## FastAPI Endpoints

Start the backend:

```powershell
backend\.venv\Scripts\uvicorn.exe main:app --app-dir backend --reload --port 8000
```

### `GET /health`
Returns backend and model availability (`status: "ok" | "degraded"`, `model_loaded`, `metrics_loaded`).

### `POST /predict`
Example request:
```json
{
  "type": "TRANSFER",
  "amount": 50000
}
```
Example response structure (illustrative values):
```json
{
  "prediction": 1,
  "fraud_score": 0.78,
  "risk_level": "HIGH",
  "decision": "BLOCK",
  "model": "Logistic Regression",
  "score_note": "Model risk score from class-balanced Logistic Regression (uncalibrated); not a reliable real-world fraud probability.",
  "thresholds_note": "Illustrative demonstration thresholds: <0.30 ALLOW, 0.30-0.69 REVIEW, >=0.70 BLOCK."
}
```
*Note: The `<0.30 ALLOW`, `0.30–0.69 REVIEW`, `>=0.70 BLOCK` thresholds are illustrative application-level demonstration policies, not validated banking policies.*

### `GET /metrics`
Returns the saved contents of `backend/metrics.json` (or `404` if the model has not been trained yet).

---

## Frontend Setup (Windows)

```powershell
# 1. Install Node dependencies
npm install

# 2. Configure environment variables
copy .env.example .env.local

# 3. Start Next.js dev server
npm run dev
```

Open [http://localhost:3000/simulator](http://localhost:3000/simulator) and switch between **Rule-Based Mode** and **ML Prediction Mode** in the top navigation bar.

### Environment Variables (`.env.example`)

- `NEXT_PUBLIC_ML_BACKEND_URL`: URL of the FastAPI server (default `http://localhost:8000`)
- `GEMINI_API_KEY`: Optional server-side Google Gemini API key
- `GEMINI_MODEL`: Optional Gemini model ID (default `gemini-2.0-flash`)
- `ALLOWED_ORIGINS`: Comma-separated CORS origins for FastAPI (default `http://localhost:3000,http://127.0.0.1:3000`)
- `MEDIUM_RISK_THRESHOLD` / `HIGH_RISK_THRESHOLD`: Demonstration risk thresholds (`0.30` / `0.70`)

---

## Rule-Based Mode vs. ML Prediction Mode

| Aspect | Rule-Based Mode | ML Prediction Mode |
| --- | --- | --- |
| **Scoring Engine** | Client-side heuristic rules & policy sliders | FastAPI + Scikit-learn Logistic Regression |
| **Inputs** | Sender, receiver, amount, location, device, time, preset | PaySim `type` and `amount` only |
| **Visualizations** | Radar, Geo Map, Entity Graph, CyberGlobe, Attacker Mode | Risk Gauge, Threshold Decision, Evaluation Metrics, Backend Health |
| **Fallback on Error** | Runs locally in browser | Displays error banner; never substitutes heuristic scores |

---

## Gemini Integration & Limitations

- The Next.js `/api/analyze` route uses `GEMINI_API_KEY` strictly on the server side.
- In **ML Prediction Mode**, Gemini receives the already-computed ML prediction and inputs and explains them in plain language. It **cannot** override the prediction, invent scores, or claim knowledge of location/device/account history.
- If `GEMINI_API_KEY` is missing or the Gemini API fails, `/api/analyze` returns a clearly labelled factual fallback summary, and ML predictions continue working independently.

---

## Future Improvements

- Post-hoc probability calibration (`CalibratedClassifierCV`) on a validation split so scores better reflect calibrated probabilities.
- Time-windowed velocity features engineered strictly from historical `step` windows without future leakage.
- Precision-Recall curve visualization in the Model Evaluation tab.
