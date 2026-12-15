"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PATHOLOGIES } from "@/lib/pathologies";
import { ROUTE_OPTIONS } from "@/lib/service-order-types";

const input = "w-full px-3 py-2 border border-gray-300 rounded-lg text-sm";
const label = "block text-sm font-medium text-gray-700 mb-1";

export default function NewOrderForm({
  patientId, patientSerial, previousDisease, previousOrderId, defaults,
}: {
  patientId: string;
  patientSerial: string;
  previousDisease: string;
  previousOrderId?: string;
  defaults: { veterinarian: string; clinic: string; city: string };
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    clinic: defaults.clinic,
    city: defaults.city,
    disease: "",
    diagnosisTime: "",
    date: "",
    veterinarian: defaults.veterinarian,
    financial: "",
    technicalNotes: "",
    applicationRoute: "",
    cellQuantity: "",
    preparation: "",
  });
  const [diseaseChoice, setDiseaseChoice] = useState<"" | "same" | "other">(previousDisease ? "" : "other");
  const [applicationNumber, setApplicationNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!applicationNumber) {
      setError("Selecione o número da aplicação");
      return;
    }
    const disease = (diseaseChoice === "same" ? previousDisease : diseaseChoice === "other" ? form.disease : "").trim();
    if (!disease) {
      setError(previousDisease && !diseaseChoice ? "Escolha se é a mesma doença ou outra" : "Informe a doença desta OS");
      return;
    }
    setSaving(true);
    setError("");
    const res = await fetch("/api/service-orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patientId,
        clinic: form.clinic, city: form.city, disease, diagnosisTime: form.diagnosisTime,
        application: {
          number: Number(applicationNumber),
          date: form.date || null, veterinarian: form.veterinarian, financial: form.financial, technicalNotes: form.technicalNotes,
          applicationRoute: form.applicationRoute, cellQuantity: form.cellQuantity, preparation: form.preparation,
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Erro ao abrir a ordem de serviço");
      setSaving(false);
      return;
    }
    router.push(`/ordens-servico/${data.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
        <div className="sm:w-1/2">
          <label className={label}>Nº de série</label>
          <p className="px-3 py-2 border border-gray-200 bg-gray-50 rounded-lg text-sm font-mono text-gray-700">
            {patientSerial || "— será gerado ao abrir —"}
          </p>
          <p className="text-xs text-gray-400 mt-1">Vem do cadastro do paciente. Para alterar, edite o cadastro.</p>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
        <h2 className="font-semibold text-blue-700">Dados da aplicação</h2>
        <div className="sm:w-1/2">
          <label htmlFor="application-number" className={label}>Número da aplicação *</label>
          <select id="application-number" className={input} required aria-describedby="application-number-help"
            value={applicationNumber} onChange={(e) => setApplicationNumber(e.target.value)}>
            <option value="">Selecione a aplicação</option>
            <option value="1">1ª aplicação</option>
            <option value="2">2ª aplicação</option>
            <option value="3">3ª aplicação</option>
          </select>
        </div>
        <p id="application-number-help" className="text-sm text-gray-600">
          Selecione o número da aplicação que esta OS vai registrar. Se for a continuação do mesmo tratamento, use “Adicionar aplicação” na OS existente. Para outra doença, abra uma nova OS.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={label}>Data</label>
            <input type="date" value={form.date} onChange={set("date")} className={input} />
          </div>
          <div>
            <label className={label}>Veterinário responsável</label>
            <input value={form.veterinarian} onChange={set("veterinarian")} className={input} />
          </div>
          <div>
            <label className={label}>Clínica</label>
            <input value={form.clinic} onChange={set("clinic")} className={input} />
          </div>
          <div>
            <label className={label}>Cidade</label>
            <input value={form.city} onChange={set("city")} className={input} />
          </div>
          <fieldset className="sm:col-span-2 space-y-2">
            <legend className={label}>Doença desta OS *</legend>
            {previousDisease && (
              <div className="space-y-2">
                <label className="flex items-start gap-2 text-sm">
                  <input type="radio" name="disease-choice" required checked={diseaseChoice === "same"}
                    onChange={() => setDiseaseChoice("same")} className="mt-1" />
                  <span>Mesma doença: {previousDisease}{previousOrderId ? " (última OS com doença informada)" : " (último prontuário com doença informada)"}</span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input type="radio" name="disease-choice" required checked={diseaseChoice === "other"}
                    onChange={() => setDiseaseChoice("other")} className="mt-1" />
                  <span>Outra doença</span>
                </label>
              </div>
            )}
            {diseaseChoice === "other" && (
              <>
                <label htmlFor="os-disease" className={label}>Informe a doença</label>
                <input id="os-disease" required list="os-pathologies" value={form.disease} onChange={set("disease")}
                  maxLength={300} className={input} placeholder="Escolha da lista ou digite o nome" />
                <datalist id="os-pathologies">
                  {PATHOLOGIES.map((p) => <option key={p} value={p} />)}
                </datalist>
              </>
            )}
            <p className="text-xs text-gray-500">A doença é salva nesta OS. O histórico do paciente e as outras ordens não mudam.</p>
          </fieldset>
          <div>
            <label className={label}>Tempo de diagnóstico</label>
            <input value={form.diagnosisTime} onChange={set("diagnosisTime")} className={input} placeholder="Ex: 2 anos" />
          </div>
          <div className="sm:col-span-2 bg-amber-50 border border-amber-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <p className="sm:col-span-2 text-sm font-semibold text-amber-900">Para quem prepara as células</p>
            <div>
              <label className={label}>Via de aplicação *</label>
              <input required list="os-routes" value={form.applicationRoute} onChange={set("applicationRoute")} className={input} placeholder="Ex: Intravenosa (IV)" />
              <datalist id="os-routes">{ROUTE_OPTIONS.map((r) => <option key={r} value={r} />)}</datalist>
            </div>
            <div>
              <label className={label}>Quantidade de células *</label>
              <input required value={form.cellQuantity} onChange={set("cellQuantity")} className={input} placeholder="Ex: 2 palhetas (10 milhões)" />
            </div>
            <div className="sm:col-span-2">
              <label className={label}>Forma de preparo</label>
              <textarea value={form.preparation} onChange={set("preparation")} rows={3} className={input}
                placeholder="Ex: diluir em 10 mL de soro autólogo, seringa de 20 mL, aplicar em até 1 h" />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className={label}>Financeiro</label>
            <input value={form.financial} onChange={set("financial")} className={input} placeholder="Ex: Pago – PIX R$ 2.250,00" />
          </div>
          <div className="sm:col-span-2">
            <label className={label}>Observações técnicas</label>
            <textarea value={form.technicalNotes} onChange={set("technicalNotes")} rows={4} className={input} />
          </div>
        </div>
        <p className="text-xs text-gray-400">O checklist de termos fica disponível na OS depois de aberta.</p>
      </div>

      {error && <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>}
      <button type="submit" disabled={saving}
        className="w-full bg-primary hover:bg-primary-light text-white font-medium py-3 rounded-lg transition-colors disabled:opacity-50">
        {saving ? "Abrindo..." : "Abrir ordem de serviço"}
      </button>
    </form>
  );
}
