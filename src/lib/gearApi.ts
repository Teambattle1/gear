import { supabase } from "./supabase";
import type { GearQrItem } from "./gearQr";

export type Gear = {
  id: string;
  name: string;
  activity_slug: string;
  geartype_id: string | null;
  geartype?: { id: string; name: string } | null;
  location: string | null;
  serial_numbers: string | null;
  color_code: string | null;
  description: string | null;
  image_url: string | null;
  pdf_url: string | null;
  out_of_service: boolean;
  out_of_service_reason: string | null;
  frequency: string | null;
  battery_change_date: string | null;
  battery_model: string | null;
  emei_number: string | null;
  system_id: string | null;
  set_length: string | null;
  category_id: string | null;
  // Virkende geværer (0–5, kun TeamLazer-anlæg) og note til instruktøren (vises i MY).
  // Deles med EventDay's gearvælger.
  working_guns?: number | null;
  crew_note?: string | null;
  /** Unik QR-kode (laves og låses af databasen). */
  qr_code?: string;
  // Vedligehold — findes på den delte gear-tabel (ejes/redigeres primært i CREW),
  // her kun læst til oversigten. Hentes allerede med via select("*").
  maintenance_date?: string | null;
  maintenance_note?: string | null;
  next_checkup?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type Geartype = { id: string; name: string };

// Afgør om et gear er et "sæt" for en given aktivitet — samme logik som
// TeamLazerSets bruger. Bruges til at skjule sæt i den almindelige gear-liste
// (sæt er hovedkategorien i sæt-panelet) og til sæt-tal på forsiden.
export function isSetGear(g: Gear, activityId: string): boolean {
  const name = (g.name || "").toLowerCase();
  const type = (g.geartype?.name || "").toLowerCase();
  if (activityId === "A3") {
    return type === "sæt" || type === "saet";
  }
  return (
    name.includes("sæt") ||
    name.includes("saet") ||
    /\bset\b/.test(name) ||
    type.includes("teamlazer") ||
    name.includes("teamlazer")
  );
}

export type GearCategory = {
  id: string;
  activity_slug: string;
  name: string;
  sort_order: number;
};

export type GearBox = {
  id: string;
  gear_id: string | null;
  name: string;
  box_number: number | null;
  out_of_service: boolean;
  out_of_service_reason: string | null;
};

export type GearIssue = {
  id: string;
  gear_id: string;
  title: string | null;
  description: string | null;
  assigned_to: string | null;
  priority: string | null;
  status: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  created_at: string;
};

export async function listAllGear(): Promise<Gear[]> {
  const { data, error } = await supabase
    .from("gear")
    .select("*, geartype:geartypes(id,name)")
    .order("name");
  if (error) throw error;
  return (data || []) as Gear[];
}

// Forsiden skal kun tælle: hent kun de kolonner tællingen bruger.
export async function listGearSummary(): Promise<Gear[]> {
  const { data, error } = await supabase
    .from("gear")
    .select("id, name, activity_slug, out_of_service, geartype:geartypes(id,name)");
  if (error) throw error;
  return (data || []) as unknown as Gear[];
}

export async function getGearByActivity(activitySlug: string): Promise<Gear[]> {
  const { data, error } = await supabase
    .from("gear")
    .select("*, geartype:geartypes(id,name)")
    .eq("activity_slug", activitySlug)
    .order("name");
  if (error) throw error;
  return (data || []) as Gear[];
}

export async function createGear(payload: Partial<Gear>) {
  const { data, error } = await supabase.from("gear").insert(payload).select().single();
  if (error) throw error;
  return data as Gear;
}

export async function updateGear(id: string, updates: Partial<Gear>) {
  const { data, error } = await supabase
    .from("gear")
    .update(updates)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as Gear;
}

export async function deleteGear(id: string) {
  const { error } = await supabase.from("gear").delete().eq("id", id);
  if (error) throw error;
  return true;
}

export async function getGeartypes(): Promise<Geartype[]> {
  const { data, error } = await supabase.from("geartypes").select("*").order("name");
  if (error) throw error;
  return (data || []) as Geartype[];
}

export async function createGeartype(payload: { name: string }): Promise<Geartype> {
  const { data, error } = await supabase.from("geartypes").insert(payload).select().single();
  if (error) throw error;
  return data as Geartype;
}

// ---- Gear-kategorier (per-aktivitet sektioner) -----------------------------
export async function listGearCategories(activitySlug: string): Promise<GearCategory[]> {
  const { data, error } = await supabase
    .from("gear_categories")
    .select("*")
    .eq("activity_slug", activitySlug)
    .order("sort_order")
    .order("name");
  if (error) throw error;
  return (data || []) as GearCategory[];
}

export async function createGearCategory(
  activitySlug: string,
  name: string,
): Promise<GearCategory> {
  const { data, error } = await supabase
    .from("gear_categories")
    .insert({ activity_slug: activitySlug, name })
    .select()
    .single();
  if (error) throw error;
  return data as GearCategory;
}

export async function renameGearCategory(id: string, name: string) {
  const { error } = await supabase.from("gear_categories").update({ name }).eq("id", id);
  if (error) throw error;
}

export async function deleteGearCategory(id: string) {
  // FK on delete set null: gear i kategorien bliver "Ukategoriseret", ikke slettet
  const { error } = await supabase.from("gear_categories").delete().eq("id", id);
  if (error) throw error;
}

export async function setGearCategory(gearId: string, categoryId: string | null) {
  return updateGear(gearId, { category_id: categoryId });
}

// ---- Service-note (per-aktivitet: hvor serviceres gearet) -------------------
export async function getServiceNote(activitySlug: string): Promise<string> {
  const { data, error } = await supabase
    .from("gear_service_notes")
    .select("note")
    .eq("activity_slug", activitySlug)
    .maybeSingle();
  if (error) throw error;
  return data?.note || "";
}

export async function upsertServiceNote(activitySlug: string, note: string) {
  const { error } = await supabase
    .from("gear_service_notes")
    .upsert(
      { activity_slug: activitySlug, note, updated_at: new Date().toISOString() },
      { onConflict: "activity_slug" },
    );
  if (error) throw error;
}

// ---- Indkøbsnote (per-aktivitet: hvad skal købes ind / reparatør-info) ------
export async function getShoppingNote(activitySlug: string): Promise<string> {
  const { data, error } = await supabase
    .from("gear_shopping_notes")
    .select("note")
    .eq("activity_slug", activitySlug)
    .maybeSingle();
  if (error) throw error;
  return data?.note || "";
}

export async function upsertShoppingNote(activitySlug: string, note: string) {
  const { error } = await supabase
    .from("gear_shopping_notes")
    .upsert(
      { activity_slug: activitySlug, note, updated_at: new Date().toISOString() },
      { onConflict: "activity_slug" },
    );
  if (error) throw error;
}

// ---- Gear-parring (Display ↔ Kaster, brugt til lokations-sync) --------------
export type GearLink = {
  id: string;
  display_id: string;
  kaster_id: string;
};

export async function listGearLinks(): Promise<GearLink[]> {
  const { data, error } = await supabase
    .from("gear_links")
    .select("id, display_id, kaster_id");
  if (error) throw error;
  return (data || []) as GearLink[];
}

export async function createGearLink(displayId: string, kasterId: string) {
  const { data, error } = await supabase
    .from("gear_links")
    .insert({ display_id: displayId, kaster_id: kasterId })
    .select()
    .single();
  if (error) throw error;
  return data as GearLink;
}

export async function deleteGearLink(id: string) {
  const { error } = await supabase.from("gear_links").delete().eq("id", id);
  if (error) throw error;
}

export async function listGearSetAssignments(setIds: string[]) {
  const { data, error } = await supabase
    .from("gear_set_assignments")
    .select("*")
    .in("set_gear_id", setIds);
  if (error) throw error;
  return data || [];
}

export async function upsertGearSetAssignment(assignment: {
  set_gear_id: string;
  role: string;
  assigned_text?: string | null;
  assigned_gear_id?: string | null;
}) {
  const { data, error } = await supabase
    .from("gear_set_assignments")
    .upsert(assignment, { onConflict: "set_gear_id,role" })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function listGearBoxesForGear(gearId: string): Promise<GearBox[]> {
  const { data, error } = await supabase
    .from("gear_boxes")
    .select("*")
    .eq("gear_id", gearId)
    .order("box_number");
  if (error) throw error;
  return (data || []) as GearBox[];
}

export async function ensureGearBoxesForGear(gearId: string): Promise<GearBox[]> {
  // Kaster ved læsefejl, så vi aldrig opretter 9 nye bokse oven i nogle vi ikke kunne se.
  const existing = await listGearBoxesForGear(gearId);
  if (existing.length > 0) return existing;
  const defaults = Array.from({ length: 9 }, (_, i) => ({
    gear_id: gearId,
    box_number: i + 1,
    name: `Boks ${i + 1}`,
    out_of_service: false,
  }));
  const { data, error } = await supabase.from("gear_boxes").insert(defaults).select();
  if (error) throw error;
  return (data || []) as GearBox[];
}

export async function updateGearBox(boxId: string, updates: Partial<GearBox>) {
  const { data, error } = await supabase
    .from("gear_boxes")
    .update(updates)
    .eq("id", boxId)
    .select()
    .single();
  if (error) throw error;
  return data as GearBox;
}

export async function uploadGearImage(file: File, activitySlug: string): Promise<string> {
  const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9_.-]+/g, "_")}`;
  const buckets = ["assets", "images", "public", "media", "vehicle-docs", "course-assets"];
  let lastErr: unknown = null;
  for (const bucket of buckets) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(`gear/${activitySlug}/${safeName}`, file, {
        upsert: false,
        contentType: file.type || "image/jpeg",
      });
    if (error) {
      // Kun en manglende mappe må sende os videre til næste; alt andet er en rigtig fejl.
      const msg = String(error.message || "").toLowerCase();
      if (msg.includes("bucket") && msg.includes("not found")) {
        lastErr = error;
        continue;
      }
      throw new Error(`Kunne ikke uploade billede: ${error.message}`);
    }
    return supabase.storage.from(bucket).getPublicUrl(data.path).data.publicUrl;
  }
  throw new Error(`Kunne ikke uploade billede: ${String(lastErr)}`);
}

export async function listGearIssues(gearIds?: string[]): Promise<GearIssue[]> {
  let query = supabase.from("gear_issues").select("*");
  if (gearIds) query = query.in("gear_id", gearIds);
  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []) as GearIssue[];
}

export async function createGearIssue(payload: Partial<GearIssue>) {
  const { data, error } = await supabase
    .from("gear_issues")
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data as GearIssue;
}

export async function updateGearIssue(id: string, updates: Partial<GearIssue>) {
  const { data, error } = await supabase
    .from("gear_issues")
    .update(updates)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as GearIssue;
}

export type Activity = {
  id: string;
  slug: string;
  name: string;
  color: string;
};

export async function listActivities(): Promise<Activity[]> {
  const { data, error } = await supabase
    .from("activities")
    .select("id,name,color")
    .order("created_at");
  if (error) throw error;
  return (data || []).map((a: { id: string; name: string; color: string | null }) => ({
    id: a.id,
    slug: slugify(a.id, a.name),
    name: a.name,
    color: a.color || "#ff6600",
  }));
}

function slugify(id: string, name: string): string {
  if (id && /^[a-z0-9-]+$/i.test(id)) return id;
  if (name) {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
  }
  return id;
}

export async function listEmployees(): Promise<Array<{ id: string; navn: string }>> {
  const { data, error } = await supabase
    .from("employees")
    .select("id,navn")
    .order("navn");
  if (error) throw error;
  return data || [];
}

// ---- QR-labels --------------------------------------------------------------
const QR_PAGE = 1000; // databasen giver højst 1000 rækker pr. kald

export async function listGearQr(): Promise<GearQrItem[]> {
  const out: GearQrItem[] = [];
  for (let from = 0; ; from += QR_PAGE) {
    const { data, error } = await supabase
      .from("gear_qr_v")
      .select("*")
      .order("qr_code")
      .range(from, from + QR_PAGE - 1);
    if (error) throw error;
    out.push(...(data as GearQrItem[]));
    if (data.length < QR_PAGE) return out;
  }
}

// ───── Fejl-log, brug og mærkning (migration 20261225100000_gear_qr.sql) ─────

export interface FaultMedia { url: string; type: string }
export interface GearLogData {
  faults: { id: string; text: string; at: string; by: string | null; status: string; put_aside: boolean; resolved_at: string | null; note: string | null; event_id: number | null; media: FaultMedia[] }[];
  uses: { job_id: string; event_id: number | null; date: string; city: string | null; customer: string | null; out_at: string | null; out_by: string | null; home_at: string | null; home_by: string | null; faulty: boolean }[];
}
export async function fetchGearLog(code: string): Promise<GearLogData | null> {
  const { data, error } = await supabase.rpc("gear_log", { p_code: code });
  if (error) throw error;
  return data as GearLogData | null;
}

export interface OpenFault { id: string; qr_code: string; title: string; description: string | null; reporter_name: string | null; reported_at: string; put_aside: boolean; gear_issue_attachments: { url: string; name: string | null }[] }
/** Alle åbne fejl fra scanninger, også på tablets, bokse og paller. Lagt fra først. */
export async function listOpenFaults(): Promise<OpenFault[]> {
  const { data, error } = await supabase
    .from("gear_issues")
    .select("id, qr_code, title, description, reporter_name, reported_at, put_aside, gear_issue_attachments(url, name)")
    .not("qr_code", "is", null)
    .neq("status", "resolved")
    .order("put_aside", { ascending: false })
    .order("reported_at", { ascending: true });
  if (error) throw error;
  return data as OpenFault[];
}
/** Lavet: databasen sætter gearet i drift og lukker opgaven i TODO og «Fejl & mangler». */
export async function resolveFault(id: string, note: string) {
  const { error } = await supabase
    .from("gear_issues")
    .update({ status: "resolved", resolved_at: new Date().toISOString(), resolution_note: note.trim() || null })
    .eq("id", id);
  if (error) throw error;
}

/** Punkterne på en pakkeliste i CHECK som enheder, der kan få QR eller NFC (koderne laves første gang). */
export async function listItemsToTag(listId: string): Promise<GearQrItem[]> {
  const { data, error } = await supabase.rpc("check_list_tags", { p_list: listId });
  if (error) throw error;
  const rows = data as { code: string; label: string; activity: string }[];
  return rows
    .filter((r, i) => rows.findIndex((x) => x.code === r.code) === i) // samme ting to gange på listen = ét tag
    .map((r) => ({
      qr_code: r.code, kind: "item", item_id: r.code, gear_id: null, label: r.label, type_name: "Punkt", activity_id: null,
      activity_name: `Pakkeliste ${r.activity.replace(/^team(.)/, (_, c: string) => `Team${c.toUpperCase()}`)}`, location: null, color_code: null, image_url: null,
      out_of_service: false, out_of_service_reason: null, note: null, parts: 0, fault: null,
    }));
}

export interface GearTag { code: string; qr_at: string | null; nfc_at: string | null }
export async function listGearTags(): Promise<GearTag[]> {
  const { data, error } = await supabase.from("gear_tags").select("code, qr_at, nfc_at").limit(5000);
  if (error) throw error;
  return data as GearTag[];
}
export async function saveGearTag(code: string, kind: "qr" | "nfc", by: string | null) {
  const { error } = await supabase.from("gear_tags").upsert({ code, [`${kind}_at`]: new Date().toISOString(), [`${kind}_by`]: by });
  if (error) throw error;
}
