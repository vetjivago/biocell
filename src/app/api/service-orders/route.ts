import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { NextRequest } from "next/server";
import { assignMissingPatientSerial, FIRST_AUTOMATIC_PATIENT_SERIAL_YEAR, formatPatientSerial, nextAnnualPatientSequence, patientSerialYear } from "@/lib/patient-serial";
import { nextSerial, optDate, optText, prepMissing } from "@/lib/service-orders";
import { hasRole } from "@/lib/roles";

// Sugestão do próximo nº de série
export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ error: "Não autorizado" }, { status: 401 });
  const now = new Date();
  const year = patientSerialYear(now);
  if (year >= FIRST_AUTOMATIC_PATIENT_SERIAL_YEAR) {
    return Response.json({ nextSerial: formatPatientSerial(year, await nextAnnualPatientSequence(prisma, year)), automaticSerial: true });
  }
  const last = await prisma.patient.findMany({ where: { serialNumber: { not: null } }, select: { serialNumber: true } });
  return Response.json({ nextSerial: nextSerial(last.map((p) => p.serialNumber || ""), now) });
}

// Abre a OS com a aplicação selecionada
export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const body = await request.json();
  if (!body.patientId) {
    return Response.json({ error: "Informe o paciente" }, { status: 400 });
  }

  const patient = await prisma.patient.findUnique({
    where: { id: body.patientId },
    include: { unit: { select: { serviceOrderEnabled: true } } },
  });
  if (!patient) return Response.json({ error: "Paciente não encontrado" }, { status: 404 });
  if (!hasRole(session.role, "ADMIN") && !session.unitIds.includes(patient.unitId)) {
    return Response.json({ error: "Sem permissão" }, { status: 403 });
  }
  if (!patient.unit.serviceOrderEnabled) {
    return Response.json({ error: "Ordem de serviço não habilitada para esta unidade" }, { status: 403 });
  }

  const disease = optText(body.disease, 300);
  if (!disease) return Response.json({ error: "Informe a doença desta OS" }, { status: 400 });
  const app = body.application || {};
  // Formulários antigos não enviavam o número e abriam a OS na 1ª aplicação.
  const number = app.number === undefined ? 1 : app.number;
  if (number !== 1 && number !== 2 && number !== 3) {
    return Response.json({ error: "Selecione a 1ª, 2ª ou 3ª aplicação" }, { status: 400 });
  }
  const missing = prepMissing(app);
  if (missing) return Response.json({ error: missing }, { status: 400 });
  const date = optDate(app.date);
  if (date === "invalid") return Response.json({ error: "Data da aplicação inválida" }, { status: 400 });

  const order = await prisma.$transaction(async (tx) => {
    const serialNumber = await assignMissingPatientSerial(tx, patient.id);
    const created = await tx.serviceOrder.create({
      data: {
        serialNumber,
        patientId: patient.id,
        unitId: patient.unitId,
        createdById: session.id,
        clinic: optText(body.clinic, 200),
        city: optText(body.city, 200),
        disease,
        diagnosisTime: optText(body.diagnosisTime, 200),
        applications: {
          create: {
            number,
            date,
            veterinarian: optText(app.veterinarian, 200),
            financial: optText(app.financial, 500),
            technicalNotes: optText(app.technicalNotes),
            applicationRoute: optText(app.applicationRoute, 200),
            cellQuantity: optText(app.cellQuantity, 100),
            preparation: optText(app.preparation),
          },
        },
      },
    });
    await tx.auditLog.create({
      data: { userId: session.id, action: "CREATE", entity: "ServiceOrder", entityId: created.id, details: JSON.stringify({ serialNumber, patientId: patient.id, applicationNumber: number }) },
    });
    return created;
  }, { isolationLevel: "ReadCommitted" });

  return Response.json(order, { status: 201 });
}
