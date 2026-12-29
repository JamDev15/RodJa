// Onboarding tour content (no database).
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { advancedBillingTour, caretakerTour, ownerTour, tenantTour, type Tour } from "../../lib/onboarding/tours";
import { subjectFor, tourKeysFor } from "../../lib/onboarding/state";

const none = new Set<string>();
const ids = (t: Tour) => t.steps.map((s) => s.id);

/** Every step's page must exist in the app (catches renamed routes). */
function pageExists(href: string) {
  const path = href.split("?")[0].replace(/^\//, "");
  const candidates = [`app/${path}/page.tsx`, `app/${path.replace(/^tenant\//, "tenant/(protected)/")}/page.tsx`];
  return candidates.some((c) => existsSync(c));
}

describe("owner tour", () => {
  test("covers every main area for an owner with everything on", () => {
    const t = ownerTour({ role: "LANDLORD", off: none, advancedBilling: true });
    assert.deepEqual(ids(t), ["welcome", "properties", "tenants", "payment-methods", "payments", "collections", "automations", "contracts", "operations", "channels", "listings", "analytics", "team", "settings"]);
  });
  test("the Setup step (caretaker logins) is only for accounts with advanced billing", () => {
    const t = ownerTour({ role: "LANDLORD", off: none, advancedBilling: false });
    assert.ok(!ids(t).includes("team"));
  });
  test("leaves out features switched off in Settings › Features", () => {
    const t = ownerTour({ role: "LANDLORD", off: new Set(["listings", "channels", "contracts", "collections"]), advancedBilling: false });
    for (const id of ["listings", "channels", "contracts", "collections", "team"]) assert.ok(!ids(t).includes(id), id);
  });
  test("statement visibility hides its onboarding steps but retains payments", () => {
    const t = ownerTour({ role: "LANDLORD", off: new Set(["statement-billing"]), advancedBilling: false });
    assert.ok(!ids(t).includes("collections"));
    assert.ok(!ids(t).includes("team"));
    assert.ok(ids(t).includes("payments"));
  });
  test("staff aren't told to add caretakers or manage the plan", () => {
    const t = ownerTour({ role: "STAFF", off: none, advancedBilling: false });
    assert.ok(!ids(t).includes("team"));
    assert.ok(!JSON.stringify(t).includes("Billing & plan"));
  });
  test("every step opens a page that exists and explains how to use it", () => {
    const tours = [
      ownerTour({ role: "LANDLORD", off: none, advancedBilling: true }),
      advancedBillingTour({ role: "LANDLORD" }),
      caretakerTour(),
      tenantTour({ billingEnabled: true, chatEnabled: true }),
      tenantTour({ billingEnabled: false, chatEnabled: false }),
    ];
    for (const t of tours) {
      assert.equal(new Set(ids(t)).size, t.steps.length, `${t.key}: duplicate step id`);
      for (const s of t.steps) {
        assert.ok(s.href && pageExists(s.href), `${t.key}/${s.id}: no page at ${s.href}`);
        assert.ok(s.intro.length > 20 && s.how.length > 0, `${t.key}/${s.id}: needs an intro and how-to`);
      }
    }
  });
});

describe("advanced billing tour", () => {
  test("commission is for the owner only", () => {
    assert.match(JSON.stringify(advancedBillingTour({ role: "LANDLORD" })), /Commission/);
    assert.doesNotMatch(JSON.stringify(advancedBillingTour({ role: "STAFF" })), /Commission/);
  });
});

describe("tenant tour", () => {
  test("Bills for statement buildings, Pay otherwise; chat only when on", () => {
    assert.equal(tenantTour({ billingEnabled: true, chatEnabled: true }).steps[1].href, "/tenant/billing");
    const plain = tenantTour({ billingEnabled: false, chatEnabled: false });
    assert.equal(plain.steps[1].href, "/tenant/pay");
    assert.ok(!ids(plain).includes("chat"));
  });
});

describe("who gets which tour", () => {
  test("subjects are per login", () => {
    assert.equal(subjectFor({ role: "LANDLORD", id: "a1", accountId: "a1" }), "L:a1");
    assert.equal(subjectFor({ role: "STAFF", id: "u1", accountId: "a1" }), "S:u1");
    assert.equal(subjectFor({ role: "CARETAKER", id: "u2", accountId: "a1" }), "C:u2");
    assert.equal(subjectFor({ role: "TENANT", id: "t1", tenantId: "t1", accountId: "a1" }), "T:t1");
    assert.equal(subjectFor({ role: "TENANT", id: "t1", tenantId: "t1", occupantId: "o1", accountId: "a1" }), "O:o1");
    assert.equal(subjectFor({ role: "SUPER_ADMIN", id: "x" }), null);
  });
  test("advanced billing tour only when the account has it", () => {
    assert.deepEqual(tourKeysFor("LANDLORD", false), ["owner"]);
    assert.deepEqual(tourKeysFor("STAFF", true), ["owner", "advanced-billing"]);
    assert.deepEqual(tourKeysFor("CARETAKER", true), ["caretaker"]);
    assert.deepEqual(tourKeysFor("TENANT", true), ["tenant"]);
  });
});

