import { prisma } from "./prisma";

// Nº de série é do paciente (tipo SimplesVet): um por animal. A OS apenas segue o número do paciente.
// Repetir é permitido durante a correção da numeração do ano, mas sempre com aviso.
export async function patientsWithSerial(serialNumber: string, exceptId?: string) {
  return prisma.patient.findMany({
    where: { serialNumber, archivedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true, name: true },
    take: 5,
  });
}

export function patientDuplicateMessage(serialNumber: string, others: { name: string }[]) {
  return `O nº de série ${serialNumber} já está em uso (${others.map((o) => o.name).join(", ")}). Salvar repetido mesmo assim?`;
}
