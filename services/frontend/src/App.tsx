import { useCallback, useState } from "react";
import RealtimeStream from "./components/RealtimeStream";
import ShapWaterfallCard from "./components/ShapWaterfallCard";
import TransactionSimulator from "./components/TransactionSimulator";
import { TransactionApiResponse, TransactionPayload, TransactionRecord } from "./types";

const MAX_HISTORY = 50;

export default function App() {
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const handleResult = useCallback(
    (payload: TransactionPayload, response: TransactionApiResponse) => {
      const record: TransactionRecord = {
        ...response,
        amount: payload.amount,
        receivedAt: new Date().toISOString(),
      };

      setTransactions((prev) => [record, ...prev].slice(0, MAX_HISTORY));
      if (record.status === "BLOCKED") {
        setSelectedId(record.transaction_id);
      }
    },
    []
  );

  const handleSelect = useCallback((record: TransactionRecord) => {
    setSelectedId(record.transaction_id);
  }, []);

  const selectedTransaction = transactions.find((tx) => tx.transaction_id === selectedId) ?? null;

  const totalScored = transactions.length;
  const totalBlocked = transactions.filter((tx) => tx.status === "BLOCKED").length;
  const avgLatency =
    totalScored > 0
      ? transactions.reduce((sum, tx) => sum + tx.latency_ms, 0) / totalScored
      : 0;

  return (
    <div className="min-h-screen bg-sentinel-bg">
      <header className="border-b border-sentinel-border bg-sentinel-panel/60 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              SentinelPay <span className="text-sentinel-accent">AI</span>
            </h1>
            <p className="text-xs text-slate-400">
              Real-time credit card fraud detection &mdash; SLA &lt; 50ms
            </p>
          </div>
          <div className="flex gap-6 text-right text-sm">
            <div>
              <p className="text-slate-400">Scored</p>
              <p className="font-semibold text-white">{totalScored}</p>
            </div>
            <div>
              <p className="text-slate-400">Blocked</p>
              <p className="font-semibold text-sentinel-blocked">{totalBlocked}</p>
            </div>
            <div>
              <p className="text-slate-400">Avg latency</p>
              <p className="font-semibold text-sentinel-accent">{avgLatency.toFixed(1)} ms</p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-12">
        <section className="lg:col-span-5">
          <TransactionSimulator onResult={handleResult} />
        </section>

        <section className="flex flex-col gap-6 lg:col-span-4">
          <RealtimeStream
            transactions={transactions}
            selectedId={selectedId}
            onSelect={handleSelect}
          />
        </section>

        <section className="lg:col-span-3">
          <div className="sticky top-6">
            <ShapWaterfallCard transaction={selectedTransaction} />
          </div>
        </section>
      </main>
    </div>
  );
}
