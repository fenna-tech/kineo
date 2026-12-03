import { useLocalSearchParams } from "expo-router";
import { PatientNote } from "@/screens/patient/note";

export default function PatientNoteRoute() {
  const { patientId, visit } = useLocalSearchParams<{ patientId: string; visit?: string }>();
  return <PatientNote patientId={patientId} visitId={visit} />;
}
