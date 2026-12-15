"""
FastAPI backend for FraudShield AI ML Prediction Mode.

Exposes:
    GET  /health  - Backend and model availability status
    POST /predict - Fraud risk score & decision from the trained Logistic Regression pipeline
    GET  /metrics - Saved evaluation metrics from metrics.json
"""

from __future__ import annotations

import json
import math
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_MODEL_PATH = BASE_DIR / "models" / "fraud_pipeline.joblib"
DEFAULT_METRICS_PATH = BASE_DIR / "metrics.json"

ALLOWED_TRANSACTION_TYPES = ("PAYMENT", "TRANSFER", "CASH_OUT", "DEBIT", "CASH_IN")
TransactionType = Literal["PAYMENT", "TRANSFER", "CASH_OUT", "DEBIT", "CASH_IN"]

# Illustrative application-level demonstration thresholds (not validated banking policies)
MEDIUM_RISK_THRESHOLD = float(os.getenv("MEDIUM_RISK_THRESHOLD", "0.30"))
HIGH_RISK_THRESHOLD = float(os.getenv("HIGH_RISK_THRESHOLD", "0.70"))


class PredictRequest(BaseModel):
    type: TransactionType = Field(
        ...,
        description="PaySim transaction type: PAYMENT, TRANSFER, CASH_OUT, DEBIT, or CASH_IN.",
    )
    amount: float = Field(
        ...,
        description="Transaction amount (finite and non-negative).",
    )

    @field_validator("amount")
    @classmethod
    def validate_amount(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("amount must be a finite number.")
        if value < 0:
            raise ValueError("amount must be non-negative (>= 0).")
        return float(value)


class PredictResponse(BaseModel):
    prediction: int
    fraud_score: float
    risk_level: Literal["LOW", "MEDIUM", "HIGH"]
    decision: Literal["ALLOW", "REVIEW", "BLOCK"]
    model: str
    score_note: str
    thresholds_note: str


def classify_risk(
    fraud_score: float,
    medium_threshold: float = MEDIUM_RISK_THRESHOLD,
    high_threshold: float = HIGH_RISK_THRESHOLD,
) -> tuple[Literal["LOW", "MEDIUM", "HIGH"], Literal["ALLOW", "REVIEW", "BLOCK"]]:
    """
    Map a continuous model risk score to illustrative application-level
    risk levels and decisions. These are demonstration thresholds, not
    validated banking policies.
    """
    if fraud_score >= high_threshold:
        return "HIGH", "BLOCK"
    if fraud_score >= medium_threshold:
        return "MEDIUM", "REVIEW"
    return "LOW", "ALLOW"


def get_model_path() -> Path:
    return Path(os.getenv("FRAUDSHIELD_MODEL_PATH", str(DEFAULT_MODEL_PATH)))


def get_metrics_path() -> Path:
    return Path(os.getenv("FRAUDSHIELD_METRICS_PATH", str(DEFAULT_METRICS_PATH)))


def load_artifacts(app: FastAPI) -> None:
    """Load the trained Joblib pipeline and metrics once at startup."""
    model_path = get_model_path()
    metrics_path = get_metrics_path()

    app.state.pipeline = None
    app.state.model_error = None
    app.state.metrics = None

    if model_path.is_file():
        try:
            app.state.pipeline = joblib.load(model_path)
        except Exception as exc:
            app.state.model_error = f"Failed to load model from {model_path.name}: {exc}"
    else:
        app.state.model_error = (
            f"Trained model not found at {model_path}. Run train_model.py first."
        )

    if metrics_path.is_file():
        try:
            with metrics_path.open("r", encoding="utf-8") as f:
                app.state.metrics = json.load(f)
        except Exception:
            app.state.metrics = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    load_artifacts(app)
    yield


app = FastAPI(
    title="FraudShield AI ML Backend",
    description="Educational Logistic Regression fraud-detection API trained on PaySim.",
    version="1.0.0",
    lifespan=lifespan,
)

raw_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000",
)
allowed_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


@app.get("/health")
def health_check() -> dict[str, Any]:
    pipeline_loaded = getattr(app.state, "pipeline", None) is not None
    metrics_loaded = getattr(app.state, "metrics", None) is not None
    return {
        "status": "ok" if pipeline_loaded else "degraded",
        "model_loaded": pipeline_loaded,
        "metrics_loaded": metrics_loaded,
        "model": "Logistic Regression",
        "detail": None if pipeline_loaded else getattr(app.state, "model_error", "Model unavailable."),
    }


@app.post("/predict", response_model=PredictResponse)
def predict(payload: PredictRequest) -> PredictResponse:
    pipeline = getattr(app.state, "pipeline", None)
    if pipeline is None:
        raise HTTPException(
            status_code=503,
            detail=getattr(
                app.state,
                "model_error",
                "ML model is not loaded. Run backend/train_model.py first.",
            ),
        )

    input_df = pd.DataFrame(
        [{"type": payload.type, "amount": float(payload.amount)}]
    )

    try:
        fraud_score = float(pipeline.predict_proba(input_df)[0, 1])
        prediction = int(pipeline.predict(input_df)[0])
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Model inference failed: {exc}",
        ) from exc

    risk_level, decision = classify_risk(fraud_score)

    return PredictResponse(
        prediction=prediction,
        fraud_score=round(fraud_score, 4),
        risk_level=risk_level,
        decision=decision,
        model="Logistic Regression",
        score_note=(
            "Model risk score from class-balanced Logistic Regression (uncalibrated); "
            "not a reliable real-world fraud probability."
        ),
        thresholds_note=(
            f"Illustrative demonstration thresholds: <{MEDIUM_RISK_THRESHOLD:.2f} ALLOW, "
            f"{MEDIUM_RISK_THRESHOLD:.2f}-{HIGH_RISK_THRESHOLD:.2f} REVIEW, "
            f">={HIGH_RISK_THRESHOLD:.2f} BLOCK."
        ),
    )


@app.get("/metrics")
def get_metrics() -> dict[str, Any]:
    metrics = getattr(app.state, "metrics", None)
    if metrics is None:
        metrics_path = get_metrics_path()
        if metrics_path.is_file():
            try:
                with metrics_path.open("r", encoding="utf-8") as f:
                    metrics = json.load(f)
                    app.state.metrics = metrics
            except Exception as exc:
                raise HTTPException(
                    status_code=500,
                    detail=f"Failed to read metrics.json: {exc}",
                ) from exc

    if metrics is None:
        raise HTTPException(
            status_code=404,
            detail="Evaluation metrics not found. Run backend/train_model.py with the PaySim dataset first.",
        )

    return metrics
