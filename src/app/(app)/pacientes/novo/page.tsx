import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import PatientForm, { EMPTY_PATIENT } from "../PatientForm";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { nextSerial } from "@/lib/service-order-types";
import { FIRST_AUTOMATIC_PATIENT_SERIAL_YEAR, patientSerialYear } from "@/lib/patient-serial";
import { canEditSerial } from "@/lib/service-orders";

export default async function NovoPacientePage() {
  const session = await getSession();
  const automaticSerial = patientSerialYear() >= FIRST_AUTOMATIC_PATIENT_SERIAL_YEAR;
  const canSerial = !automaticSerial && session ? canEditSerial(session) : false;

  // Sugere o próximo nº de série da sequência (a numeração é do paciente)
  const serials = canSerial
    ? await prisma.patient.findMany({ where: { serialNumber: { not: null } }, select: { serialNumber: true } })
    : [];
  const suggested = canSerial ? nextSerial(serials.map((p) => p.serialNumber!).filter(Boolean)) : "";

  return (
    <div className="max-w-2xl">
      <Link href="/pacientes" className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-4">
        <ArrowLeft size={16} /> Voltar
      </Link>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Novo Paciente</h1>
      <PatientForm initial={{ ...EMPTY_PATIENT, serialNumber: suggested }} canEditSerial={canSerial} automaticSerial={automaticSerial} />
    </div>
  );
}
