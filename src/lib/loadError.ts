import { toast } from "sonner";

// Én fælles besked når en hentning fejler, så fejl aldrig ligner en tom liste.
export function showLoadError(err: unknown) {
  console.error(err);
  toast.error("Kunne ikke hente data – tjek nettet og prøv igen", { id: "load-error" });
}
