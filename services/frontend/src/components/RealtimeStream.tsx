import { TransactionRecord } from "../types";

interface RealtimeStreamProps {
  transactions: TransactionRecord[];
  selectedId: string | null;
  onSelect: (transaction: TransactionRecord) => void;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function RealtimeStream({ transactions, selectedId, onSelect }: RealtimeStreamProps) {
  return (
    <div className="rounded-xl border border-sentinel-border bg-sentinel-panel p-5 shadow-lg">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Realtime Stream</h2>
        <span className="rounded-full bg-sentinel-bg/60 px-2 py-0.5 text-xs text-slate-400">
          {transactions.length} scored
        </span>
      </div>

      {transactions.length === 0 ? (
        <p className="rounded-lg border border-dashed border-sentinel-border py-10 text-center text-sm text-slate-500">
          No transactions scored yet. Submit one from the simulator.
        </p>
      ) : (
        <ul className="max-h-[32rem] space-y-2 overflow-y-auto pr-1">
          {transactions.map((tx) => {
            const isSelected = tx.transaction_id === selectedId;
            const isBlocked = tx.status === "BLOCKED";
            return (
              <li key={tx.transaction_id}>
                <button
                  type="button"
                  onClick={() => onSelect(tx)}
                  className={`w-full rounded-lg border px-3 py-2 text-left transition ${
                    isSelected
                      ? "border-sentinel-accent bg-sentinel-accent/10"
                      : "border-sentinel-border bg-sentinel-bg/40 hover:border-sentinel-accent/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="truncate font-mono text-xs text-slate-400">
                      {tx.transaction_id.slice(0, 8)}&hellip;
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        isBlocked
                          ? "bg-sentinel-blocked/20 text-sentinel-blocked"
                          : "bg-sentinel-approved/20 text-sentinel-approved"
                      }`}
                    >
                      {tx.status}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-sm">
                    <span className="font-semibold text-white">${tx.amount.toFixed(2)}</span>
                    <span className="text-slate-400">
                      p={(tx.fraud_probability * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                    <span>{formatTime(tx.receivedAt)}</span>
                    <span>{tx.latency_ms.toFixed(1)} ms</span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
