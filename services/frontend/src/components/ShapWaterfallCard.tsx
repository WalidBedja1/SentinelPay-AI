import { TransactionRecord } from "../types";

interface ShapWaterfallCardProps {
  transaction: TransactionRecord | null;
}

function featureLabel(key: string): string {
  if (key === "amount") return "Amount";
  if (key === "time_seconds") return "Time";
  return key.toUpperCase();
}

export default function ShapWaterfallCard({ transaction }: ShapWaterfallCardProps) {
  if (!transaction) {
    return (
      <div className="rounded-xl border border-sentinel-border bg-sentinel-panel p-5 shadow-lg">
        <h2 className="mb-2 text-lg font-semibold text-white">Explainability (XAI)</h2>
        <p className="text-sm text-slate-500">
          Select a transaction from the stream to inspect its fraud explanation.
        </p>
      </div>
    );
  }

  if (transaction.status === "APPROVED" || !transaction.shap_explanation) {
    return (
      <div className="rounded-xl border border-sentinel-border bg-sentinel-panel p-5 shadow-lg">
        <h2 className="mb-2 text-lg font-semibold text-white">Explainability (XAI)</h2>
        <div className="rounded-lg border border-sentinel-approved/30 bg-sentinel-approved/10 px-3 py-4 text-center">
          <p className="text-sm font-medium text-sentinel-approved">Transaction Approved</p>
          <p className="mt-1 text-xs text-slate-400">
            No blocking explanation required &mdash; fraud probability{" "}
            {(transaction.fraud_probability * 100).toFixed(2)}% was below the decision threshold.
          </p>
        </div>
      </div>
    );
  }

  const entries = Object.entries(transaction.shap_explanation).sort(
    (a, b) => Math.abs(b[1]) - Math.abs(a[1])
  );
  const maxAbs = Math.max(...entries.map(([, value]) => Math.abs(value)), 0.0001);

  return (
    <div className="rounded-xl border border-sentinel-border bg-sentinel-panel p-5 shadow-lg">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Explainability (XAI)</h2>
        <span className="rounded-full bg-sentinel-blocked/20 px-2 py-0.5 text-[10px] font-bold uppercase text-sentinel-blocked">
          Blocked
        </span>
      </div>

      <div className="mb-4 rounded-lg border border-sentinel-blocked/30 bg-sentinel-blocked/10 px-3 py-2 text-center">
        <p className="text-2xl font-bold text-sentinel-blocked">
          {(transaction.fraud_probability * 100).toFixed(1)}%
        </p>
        <p className="text-[11px] text-slate-400">estimated fraud probability</p>
      </div>

      <p className="mb-2 text-[11px] uppercase tracking-wide text-slate-500">
        SHAP feature contributions
      </p>
      <ul className="space-y-2">
        {entries.map(([key, value]) => {
          const isPositive = value > 0;
          const widthPct = (Math.abs(value) / maxAbs) * 100;
          return (
            <li key={key}>
              <div className="mb-0.5 flex items-center justify-between text-xs">
                <span className="font-mono text-slate-300">{featureLabel(key)}</span>
                <span className={isPositive ? "text-sentinel-blocked" : "text-sentinel-accent"}>
                  {isPositive ? "+" : ""}
                  {value.toFixed(3)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-sentinel-bg/60">
                <div
                  className={`h-full rounded-full ${
                    isPositive ? "bg-sentinel-blocked" : "bg-sentinel-accent"
                  }`}
                  style={{ width: `${widthPct}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>

      <p className="mt-4 border-t border-sentinel-border pt-3 text-[10px] leading-relaxed text-slate-500">
        Red bars push the score toward fraud, blue bars push toward legitimate. Provided to satisfy
        the DSP2 / GDPR / AI Act right to an explanation for automated rejections.
      </p>
    </div>
  );
}
