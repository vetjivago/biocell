import { Suspense } from "react";
import Link from "next/link";
import { canRegisterLoss, canSupplyStock, seesAllUnits } from "@/lib/roles";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Package, AlertTriangle, Beaker, Droplets, ChevronDown, Building2, Syringe, Search, ChevronLeft, ChevronRight, Camera } from "lucide-react";
import type { Prisma } from "@prisma/client";
import SupplyForm from "./SupplyForm";
import ReverseButton from "./ReverseButton";
import LossButton from "./LossButton";
import AdjustButton from "./AdjustButton";
import AutoSubmitSelect from "./AutoSubmitSelect";
import { CELL_PRODUCTS, NO_LOT, cellLabel, isTraining } from "@/lib/products";
import { canTraceBatches } from "@/lib/batch-trace";

const SPECIES_COLOR: Record<string, string> = { Canino: "#005847", Felino: "#00af6b", Equino: "#b5832a", Treino: "#64748b" };

const DEFAULT_MIN_STRAWS = 15;

// Movimentações por página (a pessoa escolhe; "todas" desliga a paginação)
const PAGE_SIZES = ["10", "20", "50", "todas"];
const DEFAULT_PAGE_SIZE = "20";

const TYPE_LABELS: Record<string, { label: string; cls: string }> = {
  RECEIPT: { label: "Recebimento", cls: "text-green-600" },
  CONSUMPTION: { label: "Consumo", cls: "text-red-600" },
  DISCARD: { label: "Descarte", cls: "text-orange-600" },
  LOSS: { label: "Perda / quebra", cls: "text-orange-600" },
  ADJUSTMENT: { label: "Ajuste", cls: "text-blue-600" },
  TRANSFER_IN: { label: "Transferência (entrada)", cls: "text-green-600" },
  TRANSFER_OUT: { label: "Transferência (saída)", cls: "text-red-600" },
};

type Params = { unidade?: string; busca?: string; tipo?: string; mov_unidade?: string; pagina?: string; por_pagina?: string };

export default async function EstoquePage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await getSession();
  if (!session) return null;
  const params = await searchParams;
  const { unidade } = params;

  const isAdmin = seesAllUnits(session.role);
  const unitFilter = isAdmin ? {} : { unitId: { in: session.unitIds } };

  // Movimentações: busca por produto, lote ou unidade, filtro por tipo/unidade e paginação
  const busca = (params.busca ?? "").trim().slice(0, 80);
  const tipo = params.tipo && params.tipo in TYPE_LABELS ? params.tipo : "";
  const movUnit = params.mov_unidade ?? "";
  const contains = { contains: busca, mode: "insensitive" as const };
  const movWhere: Prisma.InventoryTransactionWhereInput = {
    AND: [
      unitFilter,
      ...(tipo ? [{ type: tipo }] : []),
      ...(movUnit ? [{ unitId: movUnit }] : []),
      ...(busca ? [{ OR: [
        { batch: { batchNumber: contains } },
        { batch: { product: { name: contains } } },
        { unit: { name: contains } },
      ] }] : []),
    ],
  };
  const movTotal = await prisma.inventoryTransaction.count({ where: movWhere });
  const perPage = PAGE_SIZES.includes(params.por_pagina ?? "") ? params.por_pagina! : DEFAULT_PAGE_SIZE;
  const pageSize = perPage === "todas" ? undefined : Number(perPage);
  const pages = pageSize ? Math.max(1, Math.ceil(movTotal / pageSize)) : 1;
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.pagina ?? "1", 10) || 1));
  const pageHref = (n: number) => {
    const q = new URLSearchParams();
    if (unidade) q.set("unidade", unidade);
    if (busca) q.set("busca", busca);
    if (tipo) q.set("tipo", tipo);
    if (movUnit) q.set("mov_unidade", movUnit);
    if (perPage !== DEFAULT_PAGE_SIZE) q.set("por_pagina", perPage);
    if (n > 1) q.set("pagina", String(n));
    return `/estoque?${q}#movimentacoes`;
  };

  const grouped = await prisma.inventoryTransaction.groupBy({
    by: ["unitId", "batchId"],
    _sum: { quantity: true },
    where: unitFilter,
  });

  const batchIds = [...new Set(grouped.map((g) => g.batchId))];
  const unitIds = [...new Set(grouped.map((g) => g.unitId))];

  const [batches, units, thresholds, activeAlerts, recentTransactions] = await Promise.all([
    prisma.cellBatch.findMany({
      where: { id: { in: batchIds } },
      include: { product: { select: { name: true, code: true, species: true, category: true } } },
    }),
    prisma.unit.findMany({ where: { id: { in: unitIds } }, select: { id: true, name: true, city: true, state: true } }),
    prisma.stockThreshold.findMany({ where: { unitId: { in: unitIds } }, select: { unitId: true, minimumStraws: true } }),
    prisma.alert.count({ where: { ...unitFilter, resolved: false, type: "LOW_STOCK" } }),
    prisma.inventoryTransaction.findMany({
      where: movWhere,
      include: {
        batch: { include: { product: { select: { name: true } } } },
        unit: { select: { name: true } },
        lossPhotos: { select: { id: true }, orderBy: { createdAt: "asc" } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...(pageSize ? { skip: (page - 1) * pageSize, take: pageSize } : {}),
    }),
  ]);

  // Recebimentos já estornados não mostram o botão de novo
  const canSupply = canSupplyStock(session.role);
  // Baixa por perda (palheta estourada/quebrada, com foto): quem não é da matriz só vê as suas unidades
  const canLoss = canRegisterLoss(session.role);
  const canTrace = canTraceBatches(session.role);
  const reversedIds = new Set(
    canSupply
      ? (await prisma.auditLog.findMany({
          where: { action: "REVERSAL", entity: "InventoryTransaction", entityId: { in: recentTransactions.map((t) => t.id) } },
          select: { entityId: true },
        })).map((a) => a.entityId)
      : [],
  );

  const batchMap = Object.fromEntries(batches.map((b) => [b.id, b]));
  const unitMap = Object.fromEntries(units.map((u) => [u.id, u.name]));
  const minStraws = Object.fromEntries(thresholds.map((t) => [t.unitId, t.minimumStraws]));

  const stock = grouped
    .map((g) => {
      const batch = batchMap[g.batchId];
      return {
        unitId: g.unitId,
        unitName: unitMap[g.unitId] || "",
        batchId: g.batchId,
        productId: batch?.productId || "",
        batchNumber: batch?.batchNumber || "",
        productName: batch?.product.name || "",
        category: batch?.product.category || "CELULAS",
        species: batch?.product.species || "",
        expirationDate: batch?.expirationDate,
        balance: g._sum.quantity || 0,
      };
    })
    .filter((s) => s.balance > 0)
    .sort((a, b) => a.unitName.localeCompare(b.unitName));

  // Um bloco por unidade: totais de cada produto e, ao abrir, os lotes
  const CATEGORY_ORDER: Record<string, number> = { CELULAS: 0, MEIO: 1, SORO: 2, MATERIAL: 3 };
  const SPECIES_ORDER: Record<string, number> = { Canino: 0, Felino: 1, Equino: 2 };
  const total = (items: typeof stock, f: (s: (typeof stock)[number]) => boolean) => items.filter(f).reduce((t, s) => t + s.balance, 0);
  const unitBlocks = units
    .map((u) => {
      const items = stock
        .filter((s) => s.unitId === u.id)
        .sort((a, b) =>
          (CATEGORY_ORDER[a.category] ?? 9) - (CATEGORY_ORDER[b.category] ?? 9)
          || (SPECIES_ORDER[a.species ?? ""] ?? 9) - (SPECIES_ORDER[b.species ?? ""] ?? 9)
          || a.productName.localeCompare(b.productName)
          || (a.expirationDate?.getTime() ?? Infinity) - (b.expirationDate?.getTime() ?? Infinity));
      // Total e alerta só com células comerciais; o treino aparece à parte
      const cells = total(items, (s) => s.category === "CELULAS" && !isTraining(s.productId));
      const training = total(items, (s) => isTraining(s.productId));
      const min = minStraws[u.id] ?? DEFAULT_MIN_STRAWS;
      return {
        ...u,
        items,
        cells,
        training,
        min,
        low: cells <= min,
        bySpecies: CELL_PRODUCTS.filter((p) => !isTraining(p.id)).map((p) => ({ name: cellLabel(p), value: total(items, (s) => s.productId === p.id) })),
        meio: total(items, (s) => s.category === "MEIO"),
        soro: total(items, (s) => s.category === "SORO"),
        material: total(items, (s) => s.category === "MATERIAL"),
      };
    })
    .filter((u) => u.items.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  const today = new Date();

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Estoque</h1>
          <p className="text-sm text-gray-500 mt-1">
            {isAdmin ? "Visão consolidada de todas as unidades" : "Estoque da sua unidade"}
          </p>
        </div>
        {canSupply && <Suspense><SupplyForm /></Suspense>}
      </div>

      {/* Resumo: palhetas por espécie + insumos */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-8 gap-4 mb-6">
        {[
          ...CELL_PRODUCTS.map((p) => ({
            key: p.id, label: p.name, unit: p.unit, icon: Package, color: SPECIES_COLOR[cellLabel(p)],
            value: stock.filter((s) => s.productId === p.id).reduce((sum, i) => sum + i.balance, 0),
          })),
          { key: "meio", label: "MEIO", unit: "unidades", icon: Beaker, color: "#2563eb", value: stock.filter((s) => s.category === "MEIO").reduce((sum, i) => sum + i.balance, 0) },
          { key: "soro", label: "SORO", unit: "unidades", icon: Droplets, color: "#7c3aed", value: stock.filter((s) => s.category === "SORO").reduce((sum, i) => sum + i.balance, 0) },
          { key: "material", label: "MATERIAIS", unit: "unidades", icon: Syringe, color: "#64748b", value: stock.filter((s) => s.category === "MATERIAL").reduce((sum, i) => sum + i.balance, 0) },
          { key: "alertas", label: "Alertas ativos", unit: "", icon: AlertTriangle, color: "#f59e0b", value: activeAlerts },
        ].map((c) => (
          <div key={c.key} className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
            <div className="flex items-center gap-3">
              <c.icon size={24} style={{ color: c.color }} />
              <div>
                <p className="text-sm text-gray-500">{c.label}</p>
                <p className="text-2xl font-bold">{c.value}</p>
                {c.unit && <p className="text-xs text-gray-400">{c.unit}</p>}
              </div>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-400 -mt-4 mb-6">
        Total de células-tronco: {stock.filter((s) => s.category === "CELULAS" && !isTraining(s.productId)).reduce((sum, i) => sum + i.balance, 0)} palhetas
        {" "}(palhetas de treino não entram no total)
      </p>

      {/* Estoque por unidade: um bloco por unidade; clicando abre os lotes */}
      <div className="mb-6">
        <h2 className="font-semibold text-gray-900">Saldo por unidade</h2>
        <p className="text-xs text-gray-400 mb-3">Clique na unidade para ver os lotes.</p>
        {unitBlocks.length === 0 && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 px-4 py-12 text-center text-sm text-gray-400">Nenhum estoque registrado</div>
        )}
        <div className="space-y-3">
          {unitBlocks.map((u) => (
            <details key={u.id} id={u.id} open={unitBlocks.length === 1 || unidade === u.id}
              className="group bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden scroll-mt-4">
              <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer p-4 sm:p-5 hover:bg-gray-50">
                <div className="flex items-center gap-2 mb-3">
                  <Building2 size={18} className="text-primary shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-gray-900 truncate">{u.name}</p>
                    <p className="text-xs text-gray-400">{u.city}/{u.state}</p>
                  </div>
                  {u.low && (
                    <span className="flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-red-50 text-red-600 shrink-0">
                      <AlertTriangle size={12} /> Estoque baixo
                    </span>
                  )}
                  <ChevronDown size={18} className="text-gray-400 shrink-0 transition-transform group-open:rotate-180" />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
                  <div className={`rounded-lg p-3 ${u.low ? "bg-red-50" : "bg-green-50"}`}>
                    <p className="text-xs text-gray-600 flex items-center gap-1"><Package size={13} /> Palhetas comerciais</p>
                    <p className={`text-2xl sm:text-3xl font-bold ${u.low ? "text-red-600" : "text-gray-900"}`}>{u.cells}</p>
                    <div className="flex flex-wrap gap-x-2 gap-y-0.5 mt-1">
                      {u.bySpecies.filter((sp) => sp.value > 0).map((sp) => (
                        <span key={sp.name} className="text-xs font-medium" style={{ color: SPECIES_COLOR[sp.name] }}>{sp.name} {sp.value}</span>
                      ))}
                    </div>
                    {u.training > 0 && (
                      <p className="text-xs mt-1 pt-1 border-t border-black/5" style={{ color: SPECIES_COLOR.Treino }} title="Palhetas de treino não entram no total nem no alerta de estoque baixo">
                        + Treino {u.training} <span className="text-gray-400">(fora do total)</span>
                      </p>
                    )}
                  </div>
                  <div className="rounded-lg p-3 bg-blue-50">
                    <p className="text-xs text-gray-600 flex items-center gap-1"><Beaker size={13} /> Meio</p>
                    <p className="text-2xl sm:text-3xl font-bold text-gray-900">{u.meio}</p>
                    <p className="text-xs text-gray-400 mt-1">unidades</p>
                  </div>
                  <div className="rounded-lg p-3 bg-purple-50">
                    <p className="text-xs text-gray-600 flex items-center gap-1"><Droplets size={13} /> Soro</p>
                    <p className="text-2xl sm:text-3xl font-bold text-gray-900">{u.soro}</p>
                    <p className="text-xs text-gray-400 mt-1">unidades</p>
                  </div>
                  <div className="rounded-lg p-3 bg-slate-50">
                    <p className="text-xs text-gray-600 flex items-center gap-1"><Syringe size={13} /> Materiais</p>
                    <p className="text-2xl sm:text-3xl font-bold text-gray-900">{u.material}</p>
                    <p className="text-xs text-gray-400 mt-1">unidades</p>
                  </div>
                </div>
              </summary>
              <div className="border-t border-gray-100 overflow-x-auto">
                <table className="w-full min-w-[520px] [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      <th className="text-left text-xs font-medium text-gray-500 px-4 py-2">Produto</th>
                      <th className="text-left text-xs font-medium text-gray-500 px-4 py-2">Lote</th>
                      <th className="text-left text-xs font-medium text-gray-500 px-4 py-2">Validade</th>
                      <th className="text-right text-xs font-medium text-gray-500 px-4 py-2">Saldo</th>
                      {canLoss && <th className="px-4 py-2" />}
                    </tr>
                  </thead>
                  <tbody>
                    {u.items.map((s) => {
                      const expired = !!s.expirationDate && s.expirationDate < today;
                      return (
                        <tr key={`${s.productName}-${s.batchNumber}`} className="border-b border-gray-50 last:border-0">
                          <td className="px-4 py-2.5 text-sm">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                              s.category === "CELULAS" ? "bg-green-100 text-green-700" :
                              s.category === "MEIO" ? "bg-blue-100 text-blue-700" :
                              s.category === "SORO" ? "bg-purple-100 text-purple-700" :
                              "bg-slate-100 text-slate-700"
                            }`}>
                              {s.productName}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-sm font-mono text-gray-600">
                            {s.batchNumber === NO_LOT ? "–" : canTrace
                              ? <Link href={`/rastreabilidade/${s.batchId}?de=estoque&unidade=${encodeURIComponent(u.id)}`} className="hover:text-primary hover:underline" title="Rastrear lote">{s.batchNumber}</Link>
                              : s.batchNumber}
                          </td>
                          <td className={`px-4 py-2.5 text-sm ${expired ? "text-red-600 font-medium" : "text-gray-600"}`}>
                            {s.expirationDate ? new Date(s.expirationDate).toLocaleDateString("pt-BR") : "–"}{expired ? " (vencido)" : ""}
                          </td>
                          <td className="px-4 py-2.5 text-sm font-bold text-right text-gray-900">
                            {s.balance} <span className="text-xs font-normal text-gray-400">{s.category === "CELULAS" ? "palhetas" : "un."}</span>
                          </td>
                          {canLoss && (
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <AdjustButton unitId={u.id} unitName={u.name} batchId={s.batchId} productName={s.productName}
                                  batchLabel={s.batchNumber === NO_LOT ? null : s.batchNumber} balance={s.balance}
                                  unitLabel={s.category === "CELULAS" ? "palhetas" : "un."} />
                                <LossButton unitId={u.id} unitName={u.name} batchId={s.batchId} productName={s.productName}
                                  batchLabel={s.batchNumber === NO_LOT ? null : s.batchNumber} balance={s.balance}
                                  category={s.category}
                                  unitLabel={s.category === "CELULAS" ? "palhetas" : "un."} />
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {canLoss && <p className="px-4 py-2 text-xs text-gray-400">Saldo não bateu? Use Ajustar para acertar a quantidade (sem foto). Perda de palheta/insumo? Use Dar baixa — foto só é obrigatória para palheta.</p>}
                {u.low && <p className="px-4 py-2 text-xs text-red-600 bg-red-50">Abaixo do mínimo da unidade ({u.min} palhetas).</p>}
              </div>
            </details>
          ))}
        </div>
      </div>

      {/* Movimentações Recentes */}
      <div id="movimentacoes" className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden scroll-mt-4">
        <div className="px-4 sm:px-6 py-4 border-b border-gray-100 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold text-gray-900">Movimentações</h2>
            <p className="text-xs text-gray-400">
              {movTotal} movimentaç{movTotal === 1 ? "ão" : "ões"}{busca || tipo || movUnit ? " encontrada" + (movTotal === 1 ? "" : "s") : ""}
            </p>
          </div>
          <form action="/estoque#movimentacoes" className="flex flex-wrap gap-2">
            {unidade && <input type="hidden" name="unidade" value={unidade} />}
            <div className="relative flex-1 min-w-48">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input name="busca" defaultValue={busca} placeholder="Buscar produto, lote ou unidade" className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm" />
            </div>
            <select name="tipo" defaultValue={tipo} className="px-3 py-2 border border-gray-300 rounded-lg text-sm">
              <option value="">Todos os tipos</option>
              {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            {units.length > 1 && (
              <select name="mov_unidade" defaultValue={movUnit} className="px-3 py-2 border border-gray-300 rounded-lg text-sm max-w-56">
                <option value="">Todas as unidades</option>
                {[...units].sort((a, b) => a.name.localeCompare(b.name)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            )}
            <label className="flex items-center gap-1.5 text-sm text-gray-500">
              Mostrar
              <AutoSubmitSelect name="por_pagina" defaultValue={perPage} className="px-2 py-2 border border-gray-300 rounded-lg text-sm text-gray-900">
                {PAGE_SIZES.map((s) => <option key={s} value={s}>{s === "todas" ? "Todas" : s}</option>)}
              </AutoSubmitSelect>
            </label>
            <button type="submit" className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium">Filtrar</button>
            {(busca || tipo || movUnit) && (
              <Link href={unidade ? `/estoque?unidade=${unidade}#movimentacoes` : "/estoque#movimentacoes"} className="px-3 py-2 text-sm text-gray-500 hover:text-gray-700">Limpar</Link>
            )}
          </form>
        </div>
        <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-100">
              <th className="text-left text-xs font-medium text-gray-500 px-4 py-3">Data</th>
              <th className="text-left text-xs font-medium text-gray-500 px-4 py-3">Tipo</th>
              <th className="text-left text-xs font-medium text-gray-500 px-4 py-3">Unidade</th>
              <th className="text-left text-xs font-medium text-gray-500 px-4 py-3">Produto / Lote</th>
              <th className="text-right text-xs font-medium text-gray-500 px-4 py-3">Qtd</th>
              <th className="text-right text-xs font-medium text-gray-500 px-4 py-3">Saldo</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {recentTransactions.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-gray-400">Nenhuma movimentação encontrada</td></tr>
            )}
            {recentTransactions.map((t) => {
              const tl = TYPE_LABELS[t.type] || { label: t.type, cls: "text-gray-600" };
              return (
                <tr key={t.id} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm text-gray-500">{new Date(t.createdAt).toLocaleDateString("pt-BR")}</td>
                  <td className={`px-4 py-3 text-sm font-medium ${tl.cls}`}>{tl.label}</td>
                  <td className="px-4 py-3 text-sm text-gray-600">{t.unit.name}</td>
                  <td className="px-4 py-3 text-sm text-gray-600">
                    {t.batch.product.name} {t.batch.batchNumber !== NO_LOT && <span className="text-gray-400 font-mono">{t.batch.batchNumber}</span>}
                    {t.type === "LOSS" && (
                      <p className="text-xs text-gray-400 max-w-80 truncate" title={t.reason ?? ""}>{t.reason}{t.performedBy ? ` · ${t.performedBy}` : ""}</p>
                    )}
                  </td>
                  <td className={`px-4 py-3 text-sm font-bold text-right ${t.quantity > 0 ? "text-green-600" : "text-red-600"}`}>
                    {t.quantity > 0 ? `+${t.quantity}` : t.quantity}
                  </td>
                  <td className="px-4 py-3 text-sm text-right text-gray-600">{t.balance}</td>
                  <td className="px-4 py-3 text-right">
                      {t.lossPhotos.map((ph, i) => (
                        <a key={ph.id} href={`/api/inventory/loss-photos/${ph.id}`} target="_blank" rel="noopener"
                          className="inline-flex items-center gap-1 ml-1 px-2 py-1 border border-gray-200 text-gray-600 rounded-lg text-xs hover:bg-gray-50">
                          <Camera size={12} /> Foto{t.lossPhotos.length > 1 ? ` ${i + 1}` : ""}
                        </a>
                      ))}
                      {canSupply && t.type === "RECEIPT" && t.quantity > 0 && (reversedIds.has(t.id)
                        ? <span className="text-xs text-gray-400">Estornado</span>
                        : <ReverseButton transactionId={t.id}
                            label={`${t.unit.name} · ${t.batch.product.name}${t.batch.batchNumber !== NO_LOT ? ` lote ${t.batch.batchNumber}` : " (sem lote)"} · +${t.quantity}`} />)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-3 border-t border-gray-100 text-sm">
            {page > 1
              ? <Link href={pageHref(page - 1)} className="flex items-center gap-1 px-3 py-1.5 border border-gray-300 rounded-lg hover:bg-gray-50"><ChevronLeft size={15} /> Anteriores</Link>
              : <span />}
            <span className="text-gray-500">Página {page} de {pages}</span>
            {page < pages
              ? <Link href={pageHref(page + 1)} className="flex items-center gap-1 px-3 py-1.5 border border-gray-300 rounded-lg hover:bg-gray-50">Próximas <ChevronRight size={15} /></Link>
              : <span />}
          </div>
        )}
      </div>
    </div>
  );
}
