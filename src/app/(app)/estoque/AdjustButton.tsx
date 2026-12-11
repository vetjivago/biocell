"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, X } from "lucide-react";

const field = "w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary focus:border-primary";

// Ajuste de saldo: corrige o estoque do lote para a quantidade informada, sem foto e sem motivo obrigatório.
// Lança a diferença como ajuste (fica no histórico); usar para acertar divergências de contagem.
export default function AdjustButton({ unitId, unitName, batchId, productName, batchLabel, balance, unitLabel }: {
  unitId: string;
  unitName: string;
  batchId: string;
  productName: string;
  batchLabel: string | null;
  balance: number;
  unitLabel: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(balance));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function reset() {
    setOpen(false);
    setValue(String(balance));
    setNotes("");
    setError("");
  }

  function close() {
    if (!busy) reset();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const raw = value.trim();
    const n = Number(raw);
    if (raw === "" || !Number.isInteger(n) || n < 0) return setError("Informe a quantidade correta (número inteiro, zero ou mais)");
    if (n === balance) return setError("O saldo já está nesse valor");

    setBusy(true);
    const res = await fetch("/api/inventory/adjust", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unitId, batchId, newBalance: n, notes }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      const data = await res?.json().catch(() => ({}));
      return setError(data?.error || "Não foi possível ajustar o saldo. Tente de novo.");
    }
    reset();
    router.refresh();
  }

  const raw = value.trim();
  const n = Number(raw);
  const validNumber = raw !== "" && Number.isInteger(n) && n >= 0;
  const delta = validNumber ? n - balance : 0;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 px-2 py-1 border border-gray-300 text-gray-600 rounded-lg text-xs hover:bg-gray-50">
        <Pencil size={12} /> Ajustar
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={close}>
          <form onSubmit={submit} onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl shadow-xl p-5 max-h-[92vh] overflow-y-auto text-left whitespace-normal">
            <div className="flex items-start justify-between gap-3 mb-1">
              <h3 className="font-semibold text-gray-900">Ajustar saldo</h3>
              <button type="button" onClick={close} aria-label="Fechar" className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
            </div>
            <p className="text-sm text-gray-600">{productName}{batchLabel ? ` · lote ${batchLabel}` : ""}</p>
            <p className="text-xs text-gray-400 mb-4">{unitName} · saldo atual: {balance} {unitLabel}</p>

            <label className="block text-sm font-medium text-gray-700 mb-1">Quantidade correta</label>
            <input type="number" min="0" inputMode="numeric" required value={value}
              onChange={(e) => setValue(e.target.value)} className={field} />
            <p className="text-xs text-gray-500 mt-1 mb-3 min-h-[1rem]">
              {validNumber && delta !== 0
                ? `${delta > 0 ? `Entram ${delta}` : `Saem ${-delta}`} ${unitLabel} — registrado no histórico como ajuste.`
                : ""}
            </p>

            <label className="block text-sm font-medium text-gray-700 mb-1">Observação (opcional)</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={300}
              placeholder="Ex: acerto de contagem física" className={`${field} mb-4`} />

            {error && <p className="text-sm text-red-600 mb-3">{error}</p>}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} disabled={busy} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Cancelar</button>
              <button type="submit" disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50">
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Pencil size={15} />}
                {busy ? "Salvando..." : "Salvar ajuste"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
