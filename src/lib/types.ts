export type RiskLevel = "SAFE" | "WARNING" | "FRAUD";
export type Decision = "ALLOW" | "REQUIRE OTP" | "BLOCK TRANSACTION";
export type DeviceType = "Mobile" | "Desktop" | "Tablet";
export type TimeOfDay = "Day" | "Night";
export type GameMode = "SIMULATOR" | "ATTACKER";
export type EngineMode = "RULE_BASED" | "ML_PREDICTION";
export type PaySimTransactionType = "PAYMENT" | "TRANSFER" | "CASH_OUT" | "DEBIT" | "CASH_IN";
export type MLDecision = "ALLOW" | "REVIEW" | "BLOCK";
export type MLRiskLevel = "LOW" | "MEDIUM" | "HIGH";
export type AIModel = "Strict Ruleset" | "Fast Heuristics" | "Deep Neural Network";

export interface PolicySettings {
  strictness: number; // 0 to 100, impacts score multiplier
  blockThreshold: number; // The score required to trigger FRAUD
  otpThreshold: number; // The score required to trigger WARNING
}

export interface TransactionScenario {
  id: string;
  sender: string;
  receiver: string;
  amount: number;
  location: string;
  device: DeviceType;
  time: TimeOfDay;
  preset: string;
  aiModel: AIModel;
}

export interface EvaluationStep {
  name: string;
  status: "idle" | "checking" | "safe" | "flagged";
  reason?: string;
}

export interface SimulationResult {
  score: number;
  level: RiskLevel;
  decision: Decision;
  story: string[];
  contributions: {
    behavior: number;
    location: number;
    device: number;
  };
  radarData: {
    subject: string;
    A: number;
    fullMark: number;
  }[];
  stepsCompleted: boolean;
}

export interface UserProfile {
  name: string;
  trustScore: number;
  avgAmount: number;
  usualLocation: string;
  trustedDevices: string[];
}

export interface RecentTransaction {
  id: string;
  amount: number;
  location: string;
  status: RiskLevel;
  date: string;
}

export interface MLTransactionInput {
  type: PaySimTransactionType;
  amount: number;
}

export interface MLPredictionResponse {
  prediction: number;
  fraud_score: number;
  risk_level: MLRiskLevel;
  decision: MLDecision;
  model: string;
  score_note: string;
  thresholds_note: string;
  story?: string[];
  explanationSource?: "gemini" | "fallback";
}

export interface MLHealthResponse {
  status: "ok" | "degraded";
  model_loaded: boolean;
  metrics_loaded: boolean;
  model: string;
  detail: string | null;
}

export interface MLMetricsResponse {
  model_name: string;
  dataset: string;
  trained_at_utc: string;
  positive_class_label: number;
  class_mapping: Record<string, string>;
  features_used: string[];
  excluded_features: string[];
  split_strategy: string;
  sample_counts: {
    total: number;
    train: number;
    test: number;
  };
  class_distribution: {
    total_fraud: number;
    total_fraud_rate: number;
    train: { legitimate: number; fraud: number; fraud_rate: number };
    test: { legitimate: number; fraud: number; fraud_rate: number };
  };
  metrics: {
    accuracy: number;
    precision: number;
    recall: number;
    f1_score: number;
    average_precision_pr_auc: number;
    confusion_matrix: {
      tn: number;
      fp: number;
      fn: number;
      tp: number;
    };
  };
  notes?: {
    class_imbalance?: string;
    probability_calibration?: string;
  };
}

export interface MLSessionPrediction {
  id: string;
  type: PaySimTransactionType;
  amount: number;
  fraud_score: number;
  risk_level: MLRiskLevel;
  decision: MLDecision;
  date: string;
}
