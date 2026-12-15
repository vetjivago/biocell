import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { NextRequest } from "next/server";
import { parseSearchField, patientSearchWhere } from "@/lib/patient-search";
import { parsePatientFields } from "@/lib/patient-fields";
import { hasRole } from "@/lib/roles";
import { canEditSerial } from "@/lib/service-orders";
import { FIRST_AUTOMATIC_PATIENT_SERIAL_YEAR, lockPatientSerials, nextAnnualPatientSerial, patientDuplicateMessage, patientSerialYear } from "@/lib/patient-serial";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const where = patientSearchWhere(session, searchParams.get("q"), parseSearchField(searchParams.get("campo")));
  const patients = await prisma.patient.findMany({
    where,
    include: { unit: { select: { name: true } }, _count: { select: { medicalRecords: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return Response.json(patients);
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const body = await request.json();
  const unitId = typeof body.unitId === "string" ? body.unitId : "";
  if (!unitId) return Response.json({ error: "Informe a unidade" }, { status: 400 });
  const parsed = parsePatientFields(body);
  if ("error" in parsed) return Response.json({ error: parsed.error }, { status: 400 });

  if (!hasRole(session.role, "ADMIN") && !session.unitIds.includes(unitId)) {
    return Response.json({ error: "Sem permissão para esta unidade" }, { status: 403 });
  }

  const result = await prisma.$transaction(async (tx) => {
    await lockPatientSerials(tx);
    const year = patientSerialYear();
    let serialNumber: string | null = null;
    if (year >= FIRST_AUTOMATIC_PATIENT_SERIAL_YEAR) {
      serialNumber = await nextAnnualPatientSerial(tx, year);
    } else if (canEditSerial(session) && typeof body.serialNumber === "string") {
      serialNumber = body.serialNumber.trim().slice(0, 30) || null;
      if (serialNumber) {
        const others = await tx.patient.findMany({ where: { serialNumber, archivedAt: null }, select: { name: true }, take: 5 });
        if (others.length && body.allowDuplicate !== true) return { duplicate: patientDuplicateMessage(serialNumber, others) };
      }
    }
    const patient = await tx.patient.create({
      data: { ...(parsed.data as { name: string; species: string; ownerName: string }), unitId, ...(serialNumber ? { serialNumber } : {}) },
    });
    await tx.auditLog.create({
      data: { userId: session.id, action: "CREATE", entity: "Patient", entityId: patient.id,
        details: JSON.stringify({ name: patient.name, species: patient.species, serialNumber }) },
    });
    return { patient };
  }, { isolationLevel: "ReadCommitted" });
  if ("duplicate" in result) return Response.json({ error: result.duplicate, duplicate: true }, { status: 409 });
  return Response.json(result.patient, { status: 201 });
}
