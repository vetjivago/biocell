import type { Prisma } from "@prisma/client";
import { nextSerial } from "./service-order-types";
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

export const FIRST_AUTOMATIC_PATIENT_SERIAL_YEAR = 2027;
const brazilYear = new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "America/Sao_Paulo" });
const yearSuffix = (year: number) => String(year % 100).padStart(2, "0");

export function patientSerialYear(now = new Date()) {
  return Number(brazilYear.format(now));
}

export function formatPatientSerial(year: number, sequence: number) {
  return `02.${String(sequence).padStart(3, "0")}.${yearSuffix(year)}`;
}

export function isAutomaticPatientSerial(value: string | null | undefined) {
  const m = /^02\.\d{3,}\.(\d{2})$/.exec(value || "");
  return !!m && Number(m[1]) >= FIRST_AUTOMATIC_PATIENT_SERIAL_YEAR % 100;
}

// Shared by patient creation, first OS and manual correction. Keep the lock until commit.
export async function lockPatientSerials(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(20270102, 1)`;
}

export async function nextAnnualPatientSequence(tx: Prisma.TransactionClient, year: number) {
  const counter = await tx.patientSerialCounter.findUnique({ where: { year } });
  let previous = counter?.lastNumber ?? 0;
  if (!counter) {
    // A future-year number may have been entered manually before the new series was introduced.
    const where = { serialNumber: { startsWith: "02.", endsWith: `.${yearSuffix(year)}` } };
    const [patients, orders] = await Promise.all([
      tx.patient.findMany({ where, select: { serialNumber: true } }),
      tx.serviceOrder.findMany({ where, select: { serialNumber: true } }),
    ]);
    for (const { serialNumber } of [...patients, ...orders]) {
      const match = /^02\.(\d{3,})\.\d{2}$/.exec(serialNumber || "");
      const n = match ? Number(match[1]) : 0;
      if (Number.isSafeInteger(n) && n <= 2_147_483_646) previous = Math.max(previous, n);
    }
  }
  return previous + 1;
}

export async function nextAnnualPatientSerial(tx: Prisma.TransactionClient, year: number) {
  const number = await nextAnnualPatientSequence(tx, year);
  await tx.patientSerialCounter.upsert({
    where: { year }, create: { year, lastNumber: number }, update: { lastNumber: number },
  });
  return formatPatientSerial(year, number);
}

export async function assignMissingPatientSerial(tx: Prisma.TransactionClient, patientId: string) {
  await lockPatientSerials(tx);
  // Do not allocate a second number if another request just assigned one.
  const patient = await tx.patient.findUniqueOrThrow({ where: { id: patientId }, select: { serialNumber: true } });
  if (patient.serialNumber?.trim()) return patient.serialNumber.trim();
  // Old records without a patient serial can still have a historic OS number.
  const old = await tx.serviceOrder.findFirst({
    where: { patientId, serialNumber: { not: "" } }, orderBy: { createdAt: "asc" }, select: { serialNumber: true },
  });
  const now = new Date();
  const year = patientSerialYear(now);
  let serial = old?.serialNumber.trim();
  if (!serial) {
    if (year >= FIRST_AUTOMATIC_PATIENT_SERIAL_YEAR) {
      serial = await nextAnnualPatientSerial(tx, year);
    } else {
      const rows = await tx.patient.findMany({ where: { serialNumber: { not: null } }, select: { serialNumber: true } });
      serial = nextSerial(rows.map((row) => row.serialNumber || ""), now);
    }
  }
  await tx.patient.update({ where: { id: patientId }, data: { serialNumber: serial } });
  return serial;
}
