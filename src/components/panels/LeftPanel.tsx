"use client";

import { useState, useEffect } from "react";
import { Copy, RefreshCw, Hand, ShieldAlert, CreditCard, Crosshair, Settings2, Target, Zap, BrainCircuit, Database } from "lucide-react";
import { TransactionScenario, DeviceType, TimeOfDay, GameMode, PolicySettings, EngineMode, MLTransactionInput, PaySimTransactionType } from "@/lib/types";
import { LOCATIONS, SCENARIO_PRESETS, MOCK_RECEIVERS, MOCK_USERS } from "@/lib/mockData";
import { PAYSIM_TRANSACTION_TYPES } from "@/lib/mlApi";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface LeftPanelProps {
  engineMode: EngineMode;
  scenario: TransactionScenario;
  setScenario: (updates: Partial<TransactionScenario>) => void;
  onSimulate: () => void;
  isSimulating: boolean;
  gameMode: GameMode;
  policy: PolicySettings;
  setPolicy: React.Dispatch<React.SetStateAction<PolicySettings>>;
  onPlaybook: () => void;
  mlInput: MLTransactionInput;
  setMlInput: React.Dispatch<React.SetStateAction<MLTransactionInput>>;
  onPredictMl: () => void;
}

export function LeftPanel({
  engineMode,
  scenario,
  setScenario,
  onSimulate,
  isSimulating,
  gameMode,
  policy,
  setPolicy,
  onPlaybook,
  mlInput,
  setMlInput,
  onPredictMl,
}: LeftPanelProps) {
  const [txnId, setTxnId] = useState("TXN-10293");

  useEffect(() => {
    setTxnId(`TXN-${Math.floor(Math.random() * 90000) + 10000}`);
  }, []);

  const handlePresetSelect = (presetName: string) => {
    const presetData = SCENARIO_PRESETS[presetName];
    setScenario({ ...presetData, preset: presetName });
  };

  const regenerateTxnId = () => {
    setTxnId(`TXN-${Math.floor(Math.random() * 90000) + 10000}`);
  };

  if (engineMode === "ML_PREDICTION") {
    const isAmountValid = Number.isFinite(mlInput.amount) && mlInput.amount >= 0;

    return (
      <div className="flex flex-col gap-6 h-full p-4 md:p-6 glass-card rounded-2xl overflow-y-auto">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-semibold uppercase tracking-wider mb-3">
            <BrainCircuit className="w-3.5 h-3.5" />
            ML Prediction Mode
          </div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            Model Input Payload
          </h2>
          <p className="text-sm text-zinc-400 mt-1">
            Sends live transaction features to the FastAPI Logistic Regression endpoint.
          </p>
        </div>

        <div className="bg-zinc-900/80 border border-border rounded-xl p-3.5 flex gap-3 text-xs text-zinc-300">
          <Database className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <span className="font-semibold text-white block mb-0.5">PaySim Synthetic Dataset Context</span>
            Only <code className="text-emerald-400">type</code> and <code className="text-emerald-400">amount</code> are used during training and inference. Account IDs, balances, location, and device fields are excluded to prevent data leakage.
          </div>
        </div>

        {/* Quick PaySim Sample Inputs */}
        <div className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Quick Sample Inputs</h3>
          <div className="grid grid-cols-1 gap-2">
            {[
              { label: "Routine Payment ($120)", type: "PAYMENT" as PaySimTransactionType, amount: 120 },
              { label: "High-Value Transfer ($50,000)", type: "TRANSFER" as PaySimTransactionType, amount: 50000 },
              { label: "Large Cash-Out ($120,000)", type: "CASH_OUT" as PaySimTransactionType, amount: 120000 },
            ].map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => setMlInput({ type: sample.type, amount: sample.amount })}
                className="text-left px-3 py-2 rounded-lg border border-border bg-background hover:bg-zinc-800/60 hover:border-emerald-500/40 text-xs text-zinc-300 transition-colors"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        {/* Actual ML Model Inputs */}
        <div className="flex flex-col gap-4">
          <h3 className="text-sm font-semibold text-zinc-300 uppercase tracking-wider">Supported Model Features</h3>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Transaction Type (PaySim)</span>
            <select
              value={mlInput.type}
              onChange={(e) =>
                setMlInput((prev) => ({ ...prev, type: e.target.value as PaySimTransactionType }))
              }
              className="bg-zinc-900 border border-border rounded-lg px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none"
            >
              {PAYSIM_TRANSACTION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Transaction Amount (USD)</span>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500">$</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={Number.isNaN(mlInput.amount) ? "" : mlInput.amount}
                onChange={(e) => {
                  const parsed = e.target.value === "" ? NaN : Number(e.target.value);
                  setMlInput((prev) => ({ ...prev, amount: parsed }));
                }}
                className="bg-zinc-900 border border-border rounded-lg pl-7 pr-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none w-full"
              />
            </div>
            {!isAmountValid && (
              <span className="text-xs text-red-400">
                Enter a valid non-negative number.
              </span>
            )}
          </label>
        </div>

        <div className="mt-auto pt-4 flex flex-col gap-3">
          <button
            onClick={onPredictMl}
            disabled={isSimulating || !isAmountValid}
            className="w-full relative group overflow-hidden rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-3.5 text-black font-semibold tracking-wide transition-all shadow-[0_0_20px_-5px_rgba(16,185,129,0.5)] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSimulating ? (
              <span className="flex items-center justify-center gap-2">
                <RefreshCw className="w-5 h-5 animate-spin" />
                Querying ML Backend...
              </span>
            ) : (
              <span>Run ML Prediction</span>
            )}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 h-full p-4 md:p-6 glass-card rounded-2xl overflow-y-auto">
      <div>
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          {gameMode === "ATTACKER" ? "Attack Configuration" : "Scenario Config"}
        </h2>
        <p className="text-sm text-zinc-400 mt-1">Configure transaction details to simulate AI fraud detection.</p>
      </div>

      {gameMode === "ATTACKER" && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 flex gap-3 text-red-400">
           <Target className="w-5 h-5 shrink-0" />
           <p className="text-sm font-medium leading-snug text-red-200">
             <span className="text-red-400 font-bold block mb-1">OBJECTIVE: Bypass The Filter</span>
             Construct a transaction signature that slips past the AI filters. Goal: Achieve a "SAFE" status.
           </p>
        </div>
      )}

      {/* AI Policies Slider */}
      {gameMode === "SIMULATOR" && (
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold text-zinc-300 uppercase tracking-wider flex items-center gap-2">
            <Settings2 className="w-4 h-4" /> AI Engine Model
          </h3>
          <select
            value={scenario.aiModel}
            onChange={(e) => setScenario({ aiModel: e.target.value as any })}
            className="bg-zinc-900 border border-border rounded-xl px-4 py-3 text-sm text-white focus:border-primary focus:ring-1 focus:ring-primary outline-none"
          >
            <option value="Strict Ruleset">Strict Ruleset (Rule-based)</option>
            <option value="Fast Heuristics">Fast Heuristics (Weighted)</option>
            <option value="Deep Neural Network">Deep Neural Network (DNN)</option>
          </select>
          
          <h3 className="text-sm font-semibold text-zinc-300 uppercase tracking-wider flex items-center gap-2 mt-2">
            <Settings2 className="w-4 h-4" /> Policy Strictness
          </h3>
          <div className="bg-zinc-900 border border-border p-3 rounded-xl flex flex-col gap-2">
             <div className="flex justify-between text-xs text-zinc-400">
                <span>Lenient</span>
                <span className="font-mono text-primary">{policy.strictness}%</span>
                <span>Max Security</span>
             </div>
             <input 
               type="range" min="0" max="100" 
               value={policy.strictness} 
               onChange={(e) => setPolicy(prev => ({ ...prev, strictness: Number(e.target.value) }))}
               className="w-full accent-primary bg-zinc-700 rounded-lg appearance-none h-1.5 focus:outline-none"
             />
          </div>
        </div>
      )}

      {/* Preset Selectors */}
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold text-zinc-300 uppercase tracking-wider">Fraud Scenarios</h3>
        <div className="grid grid-cols-2 gap-2">
          {Object.keys(SCENARIO_PRESETS).map((preset) => {
            const isSelected = scenario.preset === preset;
            const Icon = 
              preset === "Normal Behavior" ? Hand :
              preset === "Stolen Card" ? CreditCard :
              preset === "Account Takeover" ? ShieldAlert : Crosshair;
            
            return (
              <button
                key={preset}
                onClick={() => handlePresetSelect(preset)}
                className={cn(
                  "flex items-center gap-2 p-3 text-left rounded-xl border text-sm transition-all duration-300",
                  isSelected 
                    ? "bg-primary/20 border-primary shadow-[0_0_15px_-3px_rgba(245,158,11,0.3)] text-primary" 
                    : "bg-background border-border hover:bg-zinc-800/50 hover:border-zinc-700 text-zinc-400"
                )}
              >
                <Icon className={cn("w-4 h-4", isSelected ? "text-primary" : "text-zinc-500")} />
                <span className="font-medium leading-tight">{preset}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Form Fields */}
      <div className="flex flex-col gap-4 mt-2">
        <h3 className="text-sm font-semibold text-zinc-300 uppercase tracking-wider">Transaction Details</h3>
        
        <div className="flex justify-between items-center text-xs p-3 bg-background border border-border rounded-lg">
          <span className="text-zinc-500 font-mono">ID: {txnId}</span>
          <button onClick={regenerateTxnId} className="text-zinc-400 hover:text-white transition-colors" title="Generate New TXN ID">
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4">
          <label className="flex flex-col gap-1.5 relative">
            <span className="text-xs font-medium text-zinc-400">Sender</span>
            <input
              type="text"
              list="senders-list"
              value={scenario.sender}
              onChange={(e) => setScenario({ sender: e.target.value })}
              placeholder="Enter custom name..."
              className="bg-zinc-900 border border-border rounded-lg px-3 py-2 text-sm text-white focus:border-primary focus:ring-1 focus:ring-primary outline-none placeholder:text-zinc-600"
            />
            <datalist id="senders-list">
              {MOCK_USERS.map((u) => <option key={u} value={u} />)}
            </datalist>
          </label>

          <label className="flex flex-col gap-1.5 relative">
            <span className="text-xs font-medium text-zinc-400">Receiver</span>
            <input
              type="text"
              list="receivers-list"
              value={scenario.receiver}
              onChange={(e) => setScenario({ receiver: e.target.value })}
              placeholder="Enter custom name..."
              className="bg-zinc-900 border border-border rounded-lg px-3 py-2 text-sm text-white focus:border-primary focus:ring-1 focus:ring-primary outline-none placeholder:text-zinc-600"
            />
            <datalist id="receivers-list">
              {MOCK_RECEIVERS.map((r) => <option key={r} value={r} />)}
            </datalist>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Amount (USD)</span>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500">$</span>
              <input
                type="number"
                value={scenario.amount}
                onChange={(e) => setScenario({ amount: Number(e.target.value) })}
                className="bg-zinc-900 border border-border rounded-lg pl-7 pr-3 py-2 text-sm text-white focus:border-primary focus:ring-1 focus:ring-primary outline-none w-full"
              />
            </div>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-zinc-400">Location</span>
              <select
                value={scenario.location}
                onChange={(e) => setScenario({ location: e.target.value })}
                className="bg-zinc-900 border border-border rounded-lg px-3 py-2 text-sm text-white focus:border-primary focus:ring-1 focus:ring-primary outline-none"
              >
                {LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-zinc-400">Device</span>
              <select
                value={scenario.device}
                onChange={(e) => setScenario({ device: e.target.value as DeviceType })}
                className="bg-zinc-900 border border-border rounded-lg px-3 py-2 text-sm text-white focus:border-primary focus:ring-1 focus:ring-primary outline-none"
              >
                {["Desktop", "Mobile", "Tablet"].map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Time of Transaction</span>
            <select
              value={scenario.time}
              onChange={(e) => setScenario({ time: e.target.value as TimeOfDay })}
              className="bg-zinc-900 border border-border rounded-lg px-3 py-2 text-sm text-white focus:border-primary focus:ring-1 focus:ring-primary outline-none"
            >
              <option value="Day">Daytime (08:00 - 20:00)</option>
              <option value="Night">Nighttime (20:00 - 08:00)</option>
            </select>
          </label>
        </div>
      </div>

      <div className="mt-auto pt-6 flex flex-col gap-3">
        {gameMode === "ATTACKER" && (
          <button
            onClick={onPlaybook}
            disabled={isSimulating}
            className="w-full relative group overflow-hidden rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-red-400 font-semibold tracking-wide transition-all hover:bg-red-500/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
           <Zap className="w-4 h-4" />
           Run Auto-Exploit Script
          </button>
        )}

        <button
          onClick={onSimulate}
          disabled={isSimulating}
          className="w-full relative group overflow-hidden rounded-xl bg-primary px-4 py-3.5 text-black font-semibold tracking-wide transition-all shadow-[0_0_20px_-5px_rgba(245,158,11,0.5)] hover:shadow-[0_0_30px_-5px_rgba(245,158,11,0.8)] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSimulating ? (
            <span className="flex items-center justify-center gap-2">
              <RefreshCw className="w-5 h-5 animate-spin" />
              Initializing AI...
            </span>
          ) : (
            <span className="relative z-10 flex flex-col items-center">
              <span>Simulate Transaction</span>
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
