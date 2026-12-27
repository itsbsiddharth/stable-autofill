import test from "node:test";
import assert from "node:assert/strict";
import "../extension/rules.js";

const label = "I agree with the terms and conditions";
function notice(overrides = {}) {
  return globalThis.SARules.requiredNotice(
    { type: "checkbox", required: true, label, ...overrides },
    "careers.example.invalid", "Example"
  );
}

test("recognizes a required standalone terms and conditions checkbox", () => {
  assert.match(notice(), /terms and conditions/i);
});

for (const [reason, overrides] of [
  ["already touched", { touched: true }],
  ["optional", { required: false }],
  ["bundled marketing", { label: label + " and agree to receive marketing emails" }],
  ["marketing in guidance", { guidance: "Subscribe to marketing emails." }],
  ["application fee", { guidance: "I agree to pay an application fee." }],
  ["attestation", { question: "I certify that all answers are accurate." }]
]) {
  test(`leaves terms unchecked when ${reason}`, () => {
    assert.equal(notice(overrides), "");
  });
}
