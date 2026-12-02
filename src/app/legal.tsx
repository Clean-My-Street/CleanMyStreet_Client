import { useLocalSearchParams } from "expo-router";
import Legal from "../screens/Legal";

export default function LegalRoute() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  return <Legal documentId={doc === "terms" ? "terms" : "privacy"} />;
}
