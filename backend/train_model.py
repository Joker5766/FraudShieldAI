"""
Train a Logistic Regression fraud detection pipeline on the PaySim dataset.

Usage:
    python train_model.py
    python train_model.py --data data/PS_20174392719_1491204439457_log.csv

Expected dataset:
    PaySim Synthetic Financial Dataset for Fraud Detection
    https://www.kaggle.com/datasets/ealaxi/paysim1
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MODELS_DIR = BASE_DIR / "models"
DEFAULT_MODEL_PATH = MODELS_DIR / "fraud_pipeline.joblib"
DEFAULT_METRICS_PATH = BASE_DIR / "metrics.json"

REQUIRED_COLUMNS = ["step", "type", "amount", "isFraud"]
FEATURE_COLUMNS = ["type", "amount"]
EXCLUDED_COLUMNS = [
    "nameOrig",
    "nameDest",
    "oldbalanceOrg",
    "newbalanceOrig",
    "oldbalanceDest",
    "newbalanceDest",
    "isFlaggedFraud",
]
RANDOM_STATE = 42


def find_dataset_path(explicit_path: str | None = None) -> Path:
    """Locate the PaySim CSV dataset in backend/data or raise a helpful error."""
    if explicit_path:
        candidate = Path(explicit_path)
        if candidate.is_file():
            return candidate
        raise FileNotFoundError(f"Dataset file not found at: {candidate}")

    preferred_names = [
        "PS_20174392719_1491204439457_log.csv",
        "paysim.csv",
    ]
    for name in preferred_names:
        candidate = DATA_DIR / name
        if candidate.is_file():
            return candidate

    csv_files = sorted(DATA_DIR.glob("*.csv"))
    if csv_files:
        return csv_files[0]

    raise FileNotFoundError(
        "PaySim CSV dataset not found in backend/data/.\n"
        "Please download the PaySim dataset from:\n"
        "  https://www.kaggle.com/datasets/ealaxi/paysim1\n"
        "and place the CSV file (e.g., PS_20174392719_1491204439457_log.csv or paysim.csv)\n"
        f"inside: {DATA_DIR}"
    )


def load_and_validate_dataset(csv_path: Path) -> pd.DataFrame:
    """Load only required PaySim columns with memory-friendly dtypes and validate schema."""
    header_cols = pd.read_csv(csv_path, nrows=0).columns.tolist()
    missing_cols = [col for col in REQUIRED_COLUMNS if col not in header_cols]
    if missing_cols:
        raise ValueError(
            f"Dataset {csv_path.name} is missing required columns: {missing_cols}. "
            f"Found columns: {header_cols}"
        )

    df = pd.read_csv(
        csv_path,
        usecols=REQUIRED_COLUMNS,
        dtype={
            "step": "int32",
            "type": "category",
            "amount": "float64",
            "isFraud": "int8",
        },
    )

    missing_counts = df.isna().sum().to_dict()
    total_missing = sum(missing_counts.values())
    if total_missing > 0:
        print(f"Found missing values: {missing_counts}. Dropping affected rows.")
        df = df.dropna(subset=REQUIRED_COLUMNS).copy()

    # Keep only valid finite non-negative amounts
    df = df[np.isfinite(df["amount"]) & (df["amount"] >= 0)].copy()
    df["type"] = df["type"].astype(str)
    df["isFraud"] = df["isFraud"].astype(int)

    return df


def split_dataset(
    df: pd.DataFrame,
    test_size: float = 0.2,
    random_state: int = RANDOM_STATE,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.Series, pd.Series, str]:
    """
    Prefer a chronological split on `step` when both classes exist in train and test.
    Fall back to a reproducible stratified split if a chronological split lacks fraud
    examples in either partition.
    """
    df_sorted = df.sort_values("step", kind="mergesort").reset_index(drop=True)
    split_idx = int(len(df_sorted) * (1.0 - test_size))
    cutoff_step = df_sorted.loc[split_idx, "step"]

    train_df = df_sorted[df_sorted["step"] < cutoff_step]
    test_df = df_sorted[df_sorted["step"] >= cutoff_step]

    if (
        len(train_df) > 0
        and len(test_df) > 0
        and train_df["isFraud"].nunique() == 2
        and test_df["isFraud"].nunique() == 2
    ):
        return (
            train_df[FEATURE_COLUMNS],
            test_df[FEATURE_COLUMNS],
            train_df["isFraud"],
            test_df["isFraud"],
            f"chronological (step < {int(cutoff_step)} vs step >= {int(cutoff_step)})",
        )

    X = df[FEATURE_COLUMNS]
    y = df["isFraud"]
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=test_size,
        stratify=y,
        random_state=random_state,
    )
    return (
        X_train,
        X_test,
        y_train,
        y_test,
        "stratified_random (fallback because chronological split lacked both classes)",
    )


def build_pipeline(random_state: int = RANDOM_STATE) -> Pipeline:
    """Create the Scikit-learn preprocessing + Logistic Regression pipeline."""
    preprocessor = ColumnTransformer(
        transformers=[
            ("type_encoder", OneHotEncoder(handle_unknown="ignore"), ["type"]),
            ("amount_scaler", StandardScaler(), ["amount"]),
        ],
        remainder="drop",
    )

    classifier = LogisticRegression(
        class_weight="balanced",
        max_iter=1000,
        random_state=random_state,
    )

    return Pipeline(
        steps=[
            ("preprocessor", preprocessor),
            ("classifier", classifier),
        ]
    )


def evaluate_model(
    pipeline: Pipeline,
    X_train: pd.DataFrame,
    X_test: pd.DataFrame,
    y_train: pd.Series,
    y_test: pd.Series,
    split_strategy: str,
    dataset_name: str,
) -> dict[str, Any]:
    """Compute held-out test metrics and dataset distribution metadata."""
    y_pred = pipeline.predict(X_test)
    y_scores = pipeline.predict_proba(X_test)[:, 1]

    tn, fp, fn, tp = confusion_matrix(y_test, y_pred, labels=[0, 1]).ravel()

    train_fraud_count = int((y_train == 1).sum())
    train_legit_count = int((y_train == 0).sum())
    test_fraud_count = int((y_test == 1).sum())
    test_legit_count = int((y_test == 0).sum())

    total_samples = len(y_train) + len(y_test)
    total_fraud = train_fraud_count + test_fraud_count

    return {
        "model_name": "Logistic Regression",
        "dataset": dataset_name,
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "positive_class_label": 1,
        "class_mapping": {"0": "Legitimate", "1": "Fraud"},
        "features_used": FEATURE_COLUMNS,
        "excluded_features": EXCLUDED_COLUMNS,
        "split_strategy": split_strategy,
        "sample_counts": {
            "total": int(total_samples),
            "train": int(len(y_train)),
            "test": int(len(y_test)),
        },
        "class_distribution": {
            "total_fraud": total_fraud,
            "total_fraud_rate": round(total_fraud / total_samples, 6) if total_samples else 0.0,
            "train": {
                "legitimate": train_legit_count,
                "fraud": train_fraud_count,
                "fraud_rate": round(train_fraud_count / len(y_train), 6) if len(y_train) else 0.0,
            },
            "test": {
                "legitimate": test_legit_count,
                "fraud": test_fraud_count,
                "fraud_rate": round(test_fraud_count / len(y_test), 6) if len(y_test) else 0.0,
            },
        },
        "metrics": {
            "accuracy": round(float(accuracy_score(y_test, y_pred)), 6),
            "precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 6),
            "recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 6),
            "f1_score": round(float(f1_score(y_test, y_pred, zero_division=0)), 6),
            "average_precision_pr_auc": round(
                float(average_precision_score(y_test, y_scores)), 6
            ),
            "confusion_matrix": {
                "tn": int(tn),
                "fp": int(fp),
                "fn": int(fn),
                "tp": int(tp),
            },
        },
        "notes": {
            "class_imbalance": (
                "Fraudulent transactions are rare in PaySim (~0.13%). "
                "Accuracy alone is misleading because predicting all transactions as "
                "legitimate yields >99.8% accuracy while catching 0% of fraud. "
                "Precision, recall, F1-score, and average precision (PR-AUC) are therefore "
                "more informative."
            ),
            "probability_calibration": (
                "Logistic Regression is trained with class_weight='balanced' and is not "
                "post-hoc calibrated. predict_proba() outputs should be treated as a "
                "model risk score rather than a calibrated real-world fraud probability."
            ),
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Train FraudShield AI ML model on PaySim.")
    parser.add_argument(
        "--data",
        type=str,
        default=None,
        help="Optional path to the PaySim CSV file.",
    )
    args = parser.parse_args()

    try:
        csv_path = find_dataset_path(args.data)
    except FileNotFoundError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    print(f"Loading dataset from: {csv_path}")
    df = load_and_validate_dataset(csv_path)
    print(f"Loaded {len(df):,} valid transactions.")
    print(f"Class distribution:\n{df['isFraud'].value_counts().to_dict()}")
    print(f"Transaction types:\n{df['type'].value_counts().to_dict()}")

    X_train, X_test, y_train, y_test, split_strategy = split_dataset(df)
    print(f"Split strategy: {split_strategy}")
    print(f"Train samples: {len(X_train):,} | Test samples: {len(X_test):,}")

    pipeline = build_pipeline()
    print("Training Logistic Regression pipeline (fitted exclusively on training data)...")
    pipeline.fit(X_train, y_train)

    report = evaluate_model(
        pipeline=pipeline,
        X_train=X_train,
        X_test=X_test,
        y_train=y_train,
        y_test=y_test,
        split_strategy=split_strategy,
        dataset_name=csv_path.name,
    )

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipeline, DEFAULT_MODEL_PATH)
    with DEFAULT_METRICS_PATH.open("w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    print(f"Saved trained pipeline to: {DEFAULT_MODEL_PATH}")
    print(f"Saved evaluation metrics to: {DEFAULT_METRICS_PATH}")
    print("Evaluation summary:")
    print(json.dumps(report["metrics"], indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
