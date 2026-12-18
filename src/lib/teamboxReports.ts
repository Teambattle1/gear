import { supabase } from "@/lib/supabase";

export interface TeamboxReportInput {
  activityName: string;
  date: string; // YYYY-MM-DD
  gear: string;
  description: string;
}

/**
 * Gemmer en TeamBox-fejlrapport i `fejlsogning_reports`.
 *
 * /teambox bruges uden login, så rapporten går gennem SECURITY DEFINER-RPC'en
 * `gear_submit_teambox_report` (kører på MAIN). Funktionens egen fejl vises direkte.
 */
export async function submitTeamboxReport(input: TeamboxReportInput): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc("gear_submit_teambox_report", {
    p_activity_name: input.activityName,
    p_date: input.date,
    p_gear: input.gear,
    p_description: input.description,
  });
  return { error: error ? error.message || "Fejl ved indsendelse" : null };
}
