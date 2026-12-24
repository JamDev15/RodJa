import { test } from "node:test";
import assert from "node:assert/strict";
import { propertyTypeLabel } from "@/lib/property-type";

test("a property type is never shown with underscores", () => {
  assert.equal(propertyTypeLabel("boarding_house"), "Boarding house");
  assert.equal(propertyTypeLabel("stall"), "Commercial stall");
  assert.equal(propertyTypeLabel("town_house"), "Town house");
  assert.equal(propertyTypeLabel(null), "Rental");
});
