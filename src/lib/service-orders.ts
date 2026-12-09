import { prisma } from "./prisma";
import type { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";
import { hasRole } from "./roles";

export * from "./service-order-types";

// Unidades do usuário que usam ordem de serviço (para menu e permissões)
export async function serviceOrderUnitIds(session: SessionUser) {
  const units = await prisma.unit.findMany({
    where: { serviceOrderEnabled: true, ...(hasRole(session.role, "ADMIN") ? {} : { id: { in: session.unitIds } }) },
    select: { id: true },
  });
  return units.map((u) => u.id);
}

export async function getAccessibleOrder(session: SessionUser, orderId: string) {
  const order = await prisma.serviceOrder.findUnique({
    where: { id: orderId },
    include: { unit: { select: { serviceOrderEnabled: true } } },
  });
  if (!order) return { error: "Ordem de serviço não encontrada", status: 404 } as const;
  if (!hasRole(session.role, "ADMIN") && !session.unitIds.includes(order.unitId)) {
    return { error: "Sem permissão", status: 403 } as const;
  }
  if (!order.unit.serviceOrderEnabled) return { error: "Ordem de serviço não habilitada para esta unidade", status: 403 } as const;
  return { order } as const;
}

// Corrigir o nº de série: matriz, gestor da unidade e veterinário clínico (quem reorganiza a numeração do ano)
export function canEditSerial(session: SessionUser) {
  return hasRole(session.role, "ADMIN", "UNIT_MANAGER", "PROFESSIONAL");
}

// Outras OS com o mesmo nº de série (repetir é permitido durante a correção da numeração, mas sempre com aviso)
export async function ordersWithSerial(serialNumber: string, exceptId?: string) {
  return prisma.serviceOrder.findMany({
    where: { serialNumber, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true, patient: { select: { name: true } } },
    take: 5,
  });
}

export function duplicateMessage(serialNumber: string, others: { patient: { name: string } }[]) {
  return `O nº de série ${serialNumber} já está em uso (${others.map((o) => o.patient.name).join(", ")}). Salvar repetido mesmo assim?`;
}

// Texto opcional: string aparada ou null
export function optText(v: unknown, max = 2000) {
  const s = typeof v === "string" ? v.trim().slice(0, max) : "";
  return s || null;
}

export function optDate(v: unknown): Date | null | "invalid" {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? "invalid" : d;
}

// Quem pode apagar uma OS ainda sem prontuário: quem abriu, o gestor da unidade ou a matriz
export function canDeleteOrder(session: SessionUser, order: { createdById: string }) {
  return order.createdById === session.id || hasRole(session.role, "ADMIN", "UNIT_MANAGER");
}

// Veterinário clínico conclui o pedido da OS e avisa o laboratório; quem prepara preenche o prontuário
export function canSendToLab(role: string) {
  return hasRole(role, "ADMIN", "UNIT_MANAGER", "PROFESSIONAL");
}

export function canFillOrderRecord(role: string) {
  return hasRole(role, "ADMIN", "UNIT_MANAGER", "LAB");
}

// Laboratório começou o preparo ou preencheu o prontuário: o alerta "OS aberta" sai da lista
export async function resolveOrderAlerts(tx: Prisma.TransactionClient, serviceOrderId: string) {
  await tx.alert.updateMany({ where: { serviceOrderId, type: "SERVICE_ORDER", resolved: false }, data: { resolved: true } });
}
