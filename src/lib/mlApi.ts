import {
  MLHealthResponse,
  MLMetricsResponse,
  MLPredictionResponse,
  MLTransactionInput,
  PaySimTransactionType,
} from "./types";

export const PAYSIM_TRANSACTION_TYPES: PaySimTransactionType[] = [
  "PAYMENT",
  "TRANSFER",
  "CASH_OUT",
  "DEBIT",
  "CASH_IN",
];

export function getMlBackendUrl(): string {
  const configured = process.env.NEXT_PUBLIC_ML_BACKEND_URL?.trim();
  return (configured || "http://localhost:8000").replace(/\/+$/, "");
}

async function parseErrorDetail(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") return body.detail;
    if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
      return String(body.detail[0].msg);
    }
  } catch {
    // Ignore non-JSON error payloads
  }
  return fallback;
}

export async function fetchMlHealth(): Promise<MLHealthResponse> {
  const res = await fetch(`${getMlBackendUrl()}/health`, {
    method: "GET",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(await parseErrorDetail(res, `Health check failed (${res.status})`));
  }
  return res.json();
}

export async function predictTransaction(
  input: MLTransactionInput
): Promise<MLPredictionResponse> {
  const res = await fetch(`${getMlBackendUrl()}/predict`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(await parseErrorDetail(res, `Prediction request failed (${res.status})`));
  }
  return res.json();
}

export async function fetchMlMetrics(): Promise<MLMetricsResponse> {
  const res = await fetch(`${getMlBackendUrl()}/metrics`, {
    method: "GET",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(await parseErrorDetail(res, `Metrics unavailable (${res.status})`));
  }
  return res.json();
}
