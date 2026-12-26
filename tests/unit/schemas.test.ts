import { expect, it } from "vitest";
import { fieldErrors, requestInput } from "@/lib/schemas";
const base = { clientKey: "3b241101-e2bb-4255-8caf-4136c566a962", needs: ["agua"], urgency: "hoy", people: 4, name: "Rosa", phone: "0991234567", cantonId: 1, placeName: "Barrio Nuevo" };
const errors = (patch: object) => { const r = requestInput.safeParse({ ...base, ...patch }); return r.success ? {} : fieldErrors(r.error); };

it("acepta lo mínimo", () => expect(errors({})).toEqual({}));
it.each([
  ["needs", { needs: [] }], ["needs", { needs: ["dinero"] }], ["urgency", { urgency: "" }], ["people", { people: 0 }], ["people", { people: 5001 }], ["phone", { phone: "123" }], ["name", { name: " " }],
  ["placeName", { placeName: "" }], ["details", { needs: ["otra"] }], ["lat", { lat: -2.19, lng: -79.88 }], ["lat", { lat: 0.9 }], ["cantonId", { cantonId: 8 }], ["reference", { reference: "x".repeat(141) }],
])("marca %s", (field, patch) => expect(errors(patch)).toHaveProperty(field));
it("ignora campos que no existen", () => expect(requestInput.parse({ ...base, status: "resuelta", institution_id: "x" })).not.toHaveProperty("status"));
