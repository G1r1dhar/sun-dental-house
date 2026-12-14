import assert from "node:assert/strict";
import test from "node:test";
import { caseCategories, treatmentGroups } from "./seedCatalog.js";

test("default treatment catalog seeds all 61 existing public treatments", () => {
  const treatments = treatmentGroups.flatMap((category) => category.services);
  assert.equal(treatmentGroups.length, 7);
  assert.equal(treatments.length, 61);
  assert.equal(new Set(treatments).size, 61);
  assert.equal(caseCategories.length, 5);
});
