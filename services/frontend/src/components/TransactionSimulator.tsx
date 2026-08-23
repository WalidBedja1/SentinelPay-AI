import axios from "axios";
import { useState } from "react";
import { TransactionApiResponse, TransactionPayload } from "../types";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;
const V_FEATURE_COUNT = 28;
const TIME_SPAN_SECONDS = 172_792;

type PresetKind = "normal" | "fraud";

// Mean shift (in std-deviations) applied to specific PCA components for the
// "fraud" preset. Mirrors FRAUD_FEATURE_SHIFTS in
// services/ml-service/dummy_model.py so the simulator's fraud preset reliably
// triggers the trained baseline model.
const FRAUD_FEATURE_SHIFTS: Record<string, number> = {
  v17: -6.5,
  v14: -6.0,
  v12: -5.5,
  v10: -5.0,
  v16: -3.0,
  v3: -3.5,
  v4: 4.0,
  v11: 3.5,
};

function standardNormal(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function gaussian(mean: number, std: number): number {
  return mean + std * standardNormal();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function buildVFeatures(kind: PresetKind): Record<string, number> {
  const scale = kind === "fraud" ? 1.3 : 1.0;
  const features: Record<string, number> = {};
  for (let i = 1; i <= V_FEATURE_COUNT; i += 1) {
    const key = `v${i}`;
    const shift = kind === "fraud" ? FRAUD_FEATURE_SHIFTS[key] ?? 0 : 0;
    features[key] = Number((gaussian(0, scale) + shift).toFixed(4));
  }
  return features;
}

function buildAmount(kind: PresetKind): number {
  const value = kind === "fraud" ? Math.exp(gaussian(4.2, 1.9)) : Math.exp(gaussian(3.5, 1.2));
  return Number(clamp(value, 0.5, 25_000).toFixed(2));
}

function buildTimeSeconds(): number {
  return Math.floor(Math.random() * TIME_SPAN_SECONDS);
}

function createTransactionDraft(kind: PresetKind): TransactionPayload {
  return {
    transaction_id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    amount: buildAmount(kind),
    time_seconds: buildTimeSeconds(),
    ...buildVFeatures(kind),
  } as TransactionPayload;
}

interface TransactionSimulatorProps {
  onResult: (payload: TransactionPayload, response: TransactionApiResponse) => void;
}

export default function TransactionSimulator({ onResult }: TransactionSimulatorProps) {
  const [draft, setDraft] = useState<TransactionPayload>(() => createTransactionDraft("normal"));
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPreset = (kind: PresetKind) => {
    setDraft(createTransactionDraft(kind));
    setError(null);
  };

  const regenerateId = () => {
    setDraft((prev) => ({ ...prev, transaction_id: crypto.randomUUID() }));
  };

  const updateNumberField = (key: string, rawValue: string) => {
    const parsed = Number.parseFloat(rawValue);
    setDraft((prev) => ({ ...prev, [key]: Number.isNaN(parsed) ? 0 : parsed }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    const payload: TransactionPayload = { ...draft, timestamp: new Date().toISOString() };

    try {
      const response = await axios.post<TransactionApiResponse>(
        `${API_BASE_URL}/api/v1/transactions`,
        payload
      );
      onResult(payload, response.data);
      setDraft((prev) => ({
        ...prev,
        transaction_id: crypto.randomUUID(),
      }));
    } catch (err) {
      if (axios.isAxiosError(err) && err.response) {
        const data = err.response.data as { error?: string; message?: string; details?: string[] };
        setError(data.message ?? data.details?.join(", ") ?? data.error ?? "Request failed");
      } else {
        setError("Ingestion API unreachable");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const vFeatureKeys = Array.from({ length: V_FEATURE_COUNT }, (_, i) => `v${i + 1}`);

  return (
    <div className="rounded-xl border border-sentinel-border bg-sentinel-panel p-5 shadow-lg">
      <h2 className="mb-1 text-lg font-semibold text-white">Transaction Simulator</h2>
      <p className="mb-4 text-xs text-slate-400">
        Submit a manual or preset transaction to the ingestion pipeline for real-time scoring.
      </p>

      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => loadPreset("normal")}
          className="flex-1 rounded-lg border border-sentinel-border bg-sentinel-approved/10 px-3 py-2 text-sm font-medium text-sentinel-approved transition hover:bg-sentinel-approved/20"
        >
          Load Normal Preset
        </button>
        <button
          type="button"
          onClick={() => loadPreset("fraud")}
          className="flex-1 rounded-lg border border-sentinel-border bg-sentinel-blocked/10 px-3 py-2 text-sm font-medium text-sentinel-blocked transition hover:bg-sentinel-blocked/20"
        >
          Load Fraud Preset
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-lg border border-sentinel-border bg-sentinel-bg/50 px-3 py-2">
          <label className="block text-[11px] uppercase tracking-wide text-slate-500">
            Transaction ID
          </label>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-mono text-xs text-slate-300">{draft.transaction_id}</span>
            <button
              type="button"
              onClick={regenerateId}
              className="shrink-0 text-xs text-sentinel-accent hover:underline"
            >
              New ID
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-[11px] uppercase tracking-wide text-slate-500">
              Amount ($)
            </span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={draft.amount}
              onChange={(e) => updateNumberField("amount", e.target.value)}
              className="mt-1 w-full rounded-lg border border-sentinel-border bg-sentinel-bg/50 px-3 py-2 text-sm text-white focus:border-sentinel-accent focus:outline-none"
              required
            />
          </label>
          <label className="block">
            <span className="block text-[11px] uppercase tracking-wide text-slate-500">
              Time (seconds)
            </span>
            <input
              type="number"
              step="1"
              min="0"
              value={draft.time_seconds}
              onChange={(e) => updateNumberField("time_seconds", e.target.value)}
              className="mt-1 w-full rounded-lg border border-sentinel-border bg-sentinel-bg/50 px-3 py-2 text-sm text-white focus:border-sentinel-accent focus:outline-none"
              required
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => setShowAdvanced((prev) => !prev)}
          className="text-xs font-medium text-sentinel-accent hover:underline"
        >
          {showAdvanced ? "Hide" : "Show"} Advanced PCA Features (V1&ndash;V28)
        </button>

        {showAdvanced && (
          <div className="grid max-h-64 grid-cols-4 gap-2 overflow-y-auto rounded-lg border border-sentinel-border bg-sentinel-bg/40 p-3">
            {vFeatureKeys.map((key) => (
              <label key={key} className="block">
                <span className="block text-[10px] uppercase text-slate-500">{key}</span>
                <input
                  type="number"
                  step="0.0001"
                  value={draft[key] as number}
                  onChange={(e) => updateNumberField(key, e.target.value)}
                  className="mt-0.5 w-full rounded border border-sentinel-border bg-sentinel-bg/60 px-2 py-1 text-xs text-white focus:border-sentinel-accent focus:outline-none"
                />
              </label>
            ))}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-sentinel-blocked/40 bg-sentinel-blocked/10 px-3 py-2 text-xs text-sentinel-blocked">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-sentinel-accent px-4 py-2.5 text-sm font-semibold text-sentinel-bg transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? "Scoring..." : "Score Transaction"}
        </button>
      </form>
    </div>
  );
}
