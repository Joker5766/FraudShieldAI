"""
Automated tests for the FraudShield AI FastAPI backend and ML pipeline.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import joblib
import pandas as pd
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import main  # noqa: E402
import train_model  # noqa: E402


@pytest.fixture()
def trained_artifacts(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Create temporary Joblib pipeline and metrics.json for isolated API testing."""
    sample_df = pd.DataFrame(
        [
            {"step": 1, "type": "PAYMENT", "amount": 120.0, "isFraud": 0},
            {"step": 1, "type": "CASH_IN", "amount": 500.0, "isFraud": 0},
            {"step": 2, "type": "DEBIT", "amount": 250.0, "isFraud": 0},
            {"step": 2, "type": "PAYMENT", "amount": 40.0, "isFraud": 0},
            {"step": 3, "type": "TRANSFER", "amount": 50000.0, "isFraud": 1},
            {"step": 3, "type": "CASH_OUT", "amount": 75000.0, "isFraud": 1},
            {"step": 4, "type": "TRANSFER", "amount": 90000.0, "isFraud": 1},
            {"step": 4, "type": "CASH_OUT", "amount": 1500.0, "isFraud": 0},
            {"step": 5, "type": "PAYMENT", "amount": 80.0, "isFraud": 0},
            {"step": 5, "type": "TRANSFER", "amount": 120000.0, "isFraud": 1},
        ]
    )

    X_train, X_test, y_train, y_test, split_strategy = train_model.split_dataset(
        sample_df, test_size=0.3
    )
    pipeline = train_model.build_pipeline()
    pipeline.fit(X_train, y_train)
    report = train_model.evaluate_model(
        pipeline=pipeline,
        X_train=X_train,
        X_test=X_test,
        y_train=y_train,
        y_test=y_test,
        split_strategy=split_strategy,
        dataset_name="test_fixture.csv",
    )

    model_path = tmp_path / "fraud_pipeline.joblib"
    metrics_path = tmp_path / "metrics.json"
    joblib.dump(pipeline, model_path)
    metrics_path.write_text(json.dumps(report), encoding="utf-8")

    monkeypatch.setenv("FRAUDSHIELD_MODEL_PATH", str(model_path))
    monkeypatch.setenv("FRAUDSHIELD_METRICS_PATH", str(metrics_path))
    return model_path, metrics_path


def test_health_with_loaded_model(trained_artifacts):
    with TestClient(main.app) as client:
        response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["model_loaded"] is True
    assert body["metrics_loaded"] is True
    assert body["model"] == "Logistic Regression"


def test_health_when_model_missing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("FRAUDSHIELD_MODEL_PATH", str(tmp_path / "missing.joblib"))
    monkeypatch.setenv("FRAUDSHIELD_METRICS_PATH", str(tmp_path / "missing.json"))

    with TestClient(main.app) as client:
        health_res = client.get("/health")
        predict_res = client.post("/predict", json={"type": "TRANSFER", "amount": 1000})
        metrics_res = client.get("/metrics")

    assert health_res.status_code == 200
    assert health_res.json()["status"] == "degraded"
    assert health_res.json()["model_loaded"] is False
    assert predict_res.status_code == 503
    assert metrics_res.status_code == 404


def test_predict_valid_request_and_response_structure(trained_artifacts):
    with TestClient(main.app) as client:
        response = client.post(
            "/predict",
            json={"type": "TRANSFER", "amount": 50000},
        )
    assert response.status_code == 200
    body = response.json()
    assert set(body.keys()) == {
        "prediction",
        "fraud_score",
        "risk_level",
        "decision",
        "model",
        "score_note",
        "thresholds_note",
    }
    assert body["prediction"] in (0, 1)
    assert 0.0 <= body["fraud_score"] <= 1.0
    assert body["risk_level"] in ("LOW", "MEDIUM", "HIGH")
    assert body["decision"] in ("ALLOW", "REVIEW", "BLOCK")
    assert body["model"] == "Logistic Regression"


@pytest.mark.parametrize(
    "payload",
    [
        {"type": "CRYPTO_WIRE", "amount": 500},
        {"type": "transfer", "amount": 500},
        {"type": "TRANSFER", "amount": -10},
        {"type": "PAYMENT", "amount": "not_a_number"},
    ],
)
def test_predict_rejects_invalid_inputs(trained_artifacts, payload):
    with TestClient(main.app) as client:
        response = client.post("/predict", json=payload)
    assert response.status_code == 422


@pytest.mark.parametrize(
    "score,expected_level,expected_decision",
    [
        (0.0, "LOW", "ALLOW"),
        (0.2999, "LOW", "ALLOW"),
        (0.30, "MEDIUM", "REVIEW"),
        (0.6999, "MEDIUM", "REVIEW"),
        (0.70, "HIGH", "BLOCK"),
        (0.99, "HIGH", "BLOCK"),
    ],
)
def test_risk_threshold_boundaries(score, expected_level, expected_decision):
    level, decision = main.classify_risk(score)
    assert level == expected_level
    assert decision == expected_decision


def test_get_metrics_returns_evaluation_report(trained_artifacts):
    with TestClient(main.app) as client:
        response = client.get("/metrics")
    assert response.status_code == 200
    body = response.json()
    assert body["model_name"] == "Logistic Regression"
    assert body["features_used"] == ["type", "amount"]
    assert body["positive_class_label"] == 1
    assert "accuracy" in body["metrics"]
    assert "precision" in body["metrics"]
    assert "recall" in body["metrics"]
    assert "f1_score" in body["metrics"]
    assert "average_precision_pr_auc" in body["metrics"]
    assert "confusion_matrix" in body["metrics"]
