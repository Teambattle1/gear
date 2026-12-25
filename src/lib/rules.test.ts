import { beforeEach, describe, expect, it } from "vitest";
import { isSetGear, type Gear } from "./gearApi";
import { getSsoToken } from "./sso";
import { parseGearQr } from "./gearQr";

describe("parseGearQr", () => {
  it("læser label-link, MY-link, sti og indtastet kode", () => {
    for (const t of ["HTTPS://GEAR.EVENTDAY.DK/Q/G7K3PA", "https://my.eventday.dk/?gqr=G7K3PA", "/q/g7k3pa/", " g7k3pa "])
      expect(parseGearQr(t)).toBe("G7K3PA");
  });
  it("afviser alt andet", () => {
    for (const t of ["", null, "https://teambattle.dk", "X7K3PA", "G7K3P0", "/aktivitet/A2", "/q/G7K3PAA"])
      expect(parseGearQr(t)).toBeNull();
  });
});

const gear = (name: string, type = "") =>
  ({ name, geartype: type ? { id: "t", name: type } : null }) as Gear;

describe("isSetGear", () => {
  it("genkender sæt på navn og type", () => {
    expect(isSetGear(gear("SÆT 1"), "A1")).toBe(true);
    expect(isSetGear(gear("Saet 2"), "A1")).toBe(true);
    expect(isSetGear(gear("Set 3"), "A2")).toBe(true);
    expect(isSetGear(gear("Display 4", "TeamLazer"), "A2")).toBe(true);
  });
  it("tæller ikke almindeligt gear", () => {
    expect(isSetGear(gear("Display 4", "Display"), "A1")).toBe(false);
    expect(isSetGear(gear("Settings-kabel"), "A1")).toBe(false);
  });
  it("TeamRobin (A3) bruger kun typen", () => {
    expect(isSetGear(gear("Buesæt 1", "Sæt"), "A3")).toBe(true);
    expect(isSetGear(gear("SÆT 1", "Bue"), "A3")).toBe(false);
  });
});

describe("getSsoToken", () => {
  const store = new Map<string, string>();
  const token = (payload: object) =>
    btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") + ".sig";
  const inAnHour = Math.floor(Date.now() / 1000) + 3600;

  beforeEach(() => {
    store.clear();
    Object.assign(globalThis, {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
      document: { cookie: "" },
    });
  });

  const save = (t: string, expiresAt = Date.now() + 60_000) =>
    store.set("gear_sso_session", JSON.stringify({ token: t, expiresAt }));

  it("bruger et gyldigt medarbejder-token", () => {
    const t = token({ role: "crew", exp: inAnHour });
    save(t);
    expect(getSsoToken()).toBe(t);
  });
  it("afviser udløbne tokens og udløbne sessioner", () => {
    save(token({ role: "crew", exp: Math.floor(Date.now() / 1000) - 10 }));
    expect(getSsoToken()).toBe("");
    save(token({ role: "crew", exp: inAnHour }), Date.now() - 1);
    expect(getSsoToken()).toBe("");
  });
  it("afviser roller uden staff-adgang", () => {
    save(token({ role: "venue", exp: inAnHour }));
    expect(getSsoToken()).toBe("");
  });
});
