import { prisma } from "@/lib/prisma";
import { canRegisterLoss, seesAllUnits } from "@/lib/roles";
import { getSession } from "@/lib/auth";
import { syncLowStockAlert } from "@/lib/stock-alerts";
import { NextRequest } from "next/server";

// Ajuste de saldo: corrige o estoque de um lote numa unidade para a quantidade informada.
// Sem foto e sem motivo obrigatório. Não reescreve nada: lança a diferença como ADJUSTMENT
// (ledger segue íntegro) e registra quem/quando na auditoria.
// Body (JSON): unitId, batchId, newBalance, notes?
export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Não autorizado" }, { status: 401 });
  if (!canRegisterLoss(session.role)) return Response.json({ error: "Sem permissão" }, { status: 403 });

  const data = await request.json().catch(() => null);
  if (!data) return Response.json({ error: "Envio inválido" }, { status: 400 });

  const unitId = String(data.unitId ?? "");
  const batchId = String(data.batchId ?? "");
  const newBalance = Number(data.newBalance);
  const notes = String(data.notes ?? "").trim().slice(0, 300);

  if (!unitId || !batchId) return Response.json({ error: "Informe a unidade e o lote" }, { status: 400 });
  if (!seesAllUnits(session.role) && !session.unitIds.includes(unitId)) {
    return Response.json({ error: "Sem permissão nesta unidade" }, { status: 403 });
  }
  if (!Number.isInteger(newBalance) || newBalance < 0) {
    return Response.json({ error: "Informe a quantidade correta (número inteiro, zero ou mais)" }, { status: 400 });
  }

  const batch = await prisma.cellBatch.findUnique({ where: { id: batchId }, select: { id: true } });
  if (!batch) return Response.json({ error: "Lote não encontrado" }, { status: 404 });

  // Saldo conferido e ajuste gravado na mesma transação
  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.inventoryTransaction.aggregate({ where: { unitId, batchId }, _sum: { quantity: true } });
    const balance = current._sum.quantity || 0;
    const delta = newBalance - balance;
    if (delta === 0) return { noop: true as const };
    const transaction = await tx.inventoryTransaction.create({
      data: {
        unitId, batchId, type: "ADJUSTMENT", quantity: delta, balance: newBalance,
        reason: notes ? `Ajuste de saldo – ${notes}` : "Ajuste de saldo",
        performedBy: session.name,
      },
      select: { id: true, balance: true },
    });
    await tx.auditLog.create({
      data: {
        userId: session.id, action: "ADJUSTMENT", entity: "InventoryTransaction", entityId: transaction.id,
        details: JSON.stringify({ unitId, batchId, previousBalance: balance, newBalance, delta, notes }),
      },
    });
    return { transaction };
  });

  if ("noop" in result) return Response.json({ error: "O saldo já está nesse valor" }, { status: 400 });

  await syncLowStockAlert(unitId);
  return Response.json(result.transaction, { status: 201 });
}
