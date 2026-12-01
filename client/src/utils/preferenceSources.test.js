import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// Source-level guard: onboarding and Edit profile must share one option source
// and onboarding must send both preference fields. (Both pages are too large to
// render in a unit test, so this reads the source.)
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), "utf8");
const onboarding = read("../pages/onboarding/JobSeekerOnboarding.jsx");
const editProfile = read("../pages/EditProfile.jsx");
const constants = read("../constants/jobTypes.js");

test("the work setup list is defined once, in the shared constants", () => {
  assert.match(constants, /export const WORK_NATURE_OPTIONS = \["Onsite", "Remote", "Hybrid"\]/);
  for (const [name, src] of [["onboarding", onboarding], ["edit profile", editProfile]]) {
    assert.match(src, /WORK_NATURE_OPTIONS[^;]*from "(\.\.\/)+constants\/jobTypes"/s, name);
    assert.doesNotMatch(src, /const WORK_NATURE_OPTIONS\s*=/, `${name} must not redefine the list`);
  }
});

test("both pages render the shared PreferencePills for both fields", () => {
  for (const [name, src] of [["onboarding", onboarding], ["edit profile", editProfile]]) {
    assert.match(src, /import PreferencePills from/, name);
    assert.equal((src.match(/<PreferencePills/g) || []).length, 2, name);
    assert.match(src, /jobPrefs\.jobType/, name);
    assert.match(src, /jobPrefs\.workSetup/, name);
  }
});

test("onboarding is optional for both fields and sends them", () => {
  assert.match(onboarding, /preferredJobTypes: \[\]/);
  assert.match(onboarding, /preferredWorkNature: \[\]/);
  assert.match(onboarding, /data\.append\("preferredJobTypes", JSON\.stringify\(form\.preferredJobTypes\)\)/);
  assert.match(onboarding, /data\.append\("preferredWorkNature", JSON\.stringify\(form\.preferredWorkNature\)\)/);
  // Not part of the required-field check for the step.
  assert.doesNotMatch(onboarding, /4: \[[^\]]*preferredJobTypes/);
  assert.doesNotMatch(onboarding, /4: \[[^\]]*preferredWorkNature/);
});

test("saved values pre-fill: onboarding draft and Edit profile both read both fields", () => {
  assert.match(onboarding, /preferredJobTypes: Array\.isArray\(formData\?\.preferredJobTypes\)/);
  assert.match(editProfile, /preferredJobTypes: Array\.isArray\(data\?\.preferredJobTypes\)/);
  assert.match(editProfile, /preferredWorkNature: Array\.isArray\(data\?\.preferredWorkNature\)/);
});
