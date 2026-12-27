import test from "node:test";
import assert from "node:assert/strict";
import "../extension/rules.js";

const {match, option, restricted, writingPolicy, normalize} = globalThis.SARules;
const profile = {
  first: "Ada", full: "Ada Example", email: "ada@example.invalid", city: "Bengaluru",
  country: "India", phone: "5551234567", dial: "+91", employer: "Current Co",
  indiaAuthorized: "Yes", gpa: "8.0", scale: "10",
  education: [
    {school: "University A", degree: "B.Tech", major: "Computing", startYear: "2021", gradYear: "2025"},
    {school: "University B", degree: "M.Sc.", gradYear: "2027"}
  ],
  jobs: [
    {employer: "Previous Co", title: "Engineer", startMonth: "01"},
    {employer: "Other Co", title: "Intern"}
  ]
};
function field(label, overrides = {}) {
  return {label, hint: "", auto: "", section: "", index: 0, type: "text", options: [], ...overrides};
}

test("matches high-confidence facts from visible labels", () => {
  assert.deepEqual(match(field("Given Name(s)*"), profile), {kind: "fact", key: "first", value: "Ada"});
  assert.equal(match(field("Full name *"), profile).value, "Ada Example");
  assert.equal(match(field("Mobile number", {type: "tel"}), profile).value, "5551234567");
  assert.equal(match(field("GPA scale"), profile).kind, "review");
  assert.equal(match(field("GPA"), profile).kind, "review");
  assert.equal(match(field("", {auto: "section-primary email"}), profile).value, "ada@example.invalid");
  assert.equal(normalize("  Ａda\n Example "), "ada example");
});

test("never substitutes ambiguous or unverified profile facts", () => {
  assert.equal(match(field("Location", {hint: "city"}), profile).kind, "review");
  assert.equal(match(field("Preferred city", {hint: "city"}), profile).kind, "review");
  assert.equal(match(field("Work email"), profile).value, undefined);
  assert.equal(match(field("First Name", {max: 2}), profile).kind, "review");
  assert.equal(match(field("Country", {type: "select", options: ["Indonesia"]}), profile).kind, "review");
  assert.equal(match(field("Country", {type: "select", options: ["IN"]}), profile).value, "India");
  assert.equal(match(field("How many months of startup experience do you have?"), profile).kind, "review");
});

test("uses the measured section index without copying facts into other entries", () => {
  assert.equal(match(field("School or University", {section: "Education", index: 1}), profile).value, "University B");
  assert.equal(match(field("Major", {section: "Education", index: 1}), profile).kind, "review");
  assert.equal(match(field("Company Name", {section: "Work Experience", index: 1}), profile).value, "Other Co");
  assert.equal(match(field("Current company"), profile).value, "Current Co");
  assert.equal(match(field("Year", {section: "Education", hint: "firstYearAttended dateSectionYear-input"}), profile).value, "2021");
  assert.equal(match(field("Year", {section: "Education"}), profile).kind, "unknown");
  assert.equal(match(field("To year", {section: "Education", index: 1}), profile).value, "2027");
  assert.equal(match(field("Start Month", {section: "Employment History", type: "select", options: ["January"]}), profile).value, "01");
});

test("handles explicit aliases and refuses partial or ambiguous matches", () => {
  assert.equal(option(["Canada (+1)", "India (+91)"], "+91", "dial"), 1);
  assert.equal(option(["India (+91)", "Other (+91)"], "+91", "dial"), -1);
  assert.equal(option(["UK +44", "Other +911"], "+91", "dial"), -1);
  assert.equal(option(["India (+91)", "+91"], "+91", "dial"), 1);
  assert.equal(option(["Bachelor of Engineering", "Bachelor of Technology"], "B.Tech.", "degree"), 1);
  assert.equal(option(["Bachelor of Technology"], "Bachelor of Engineering", "degree"), -1);
  assert.equal(option(["Bachelor’s Degree", "Master’s Degree"], "B.Tech.", "degree"), 0);
  assert.equal(option(["Bachelor’s Degree", "Bachelor of Technology"], "B.Tech.", "degree"), 1);
  assert.equal(option(["Bachelor’s Degree", "Bachelors"], "B.Tech.", "degree"), 0);
  assert.equal(option(["Bachelor of Technology"], "Bachelor’s Degree", "degree"), -1);
  assert.equal(option(["No", "No, with restrictions"], "N", "indiaAuthorized"), -1);
  assert.equal(option(["Bangalore"], "Bengaluru", "city"), 0);
  assert.equal(option(["university a institute"], "University A", "school"), -1);
  assert.equal(option(["University of Example, Newton"], "University of Example (Newton)", "school"), 0);
  assert.equal(option(["University of Example"], "University of Example (Newton)", "school"), -1);
});

test("matches Greenhouse phone and explicitly worded country and education controls", () => {
  assert.deepEqual(match(field("Country", {
    type: "combobox", auto: "tel-country-code", options: ["Canada +1", "India +91"]
  }), profile), {kind: "fact", key: "dial", value: "+91"});
  assert.equal(match(field("Country", {type: "combobox", auto: "country-name"}), profile).value, "India");
  assert.equal(match(field("Phone", {type: "tel", auto: "tel-national"}), profile).value, "5551234567");
  assert.equal(match(field("In which country do you currently work?", {
    type: "combobox", options: ["Canada", "India"]
  }), profile).value, "India");
  assert.equal(match(field("In which country would you like to work?", {
    type: "combobox", options: ["Canada", "India"]
  }), profile).kind, "review");
  assert.equal(match(field("School", {
    section: "Education", type: "combobox", options: ["University A", "Other"]
  }), profile).value, "University A");
  assert.equal(match(field("School", {
    section: "Education", type: "combobox", options: ["Other"]
  }), profile).kind, "review");
  assert.equal(match(field("Degree", {
    section: "Education", type: "combobox", options: ["Bachelor’s Degree", "Other"]
  }), profile).value, "B.Tech");
  assert.equal(match(field("Discipline", {
    section: "Education", type: "combobox", options: ["Computing", "Other"]
  }), profile).value, "Computing");
});

test("leaves consent, candidate declarations, work rights and other people for review", () => {
  for (const label of [
    "Personal pronouns", "I accept the terms and conditions", "Citizenship", "Gender", "Signature",
    "Manager Email", "Will you require sponsorship in the future?", "Expected compensation",
    "Are you eligible to work in this country?", "Where did you hear about us?",
    "Please acknowledge the privacy statement", "What is your final bachelor CGPA out of 10?"
  ]) assert.equal(match(field(label), profile).kind, "review", label);
  assert.equal(match(field("During this application process I agree to use only my own words.", {
    type: "combobox", options: ["Yes", "No"]
  }), profile).kind, "review");
  assert.deepEqual(match(field("Are you legally authorized to work in India?", {
    type: "radio", options: ["Yes", "No"]
  }), profile), {kind: "review", key: "indiaAuthorized", reason: "Requires candidate review"});
  assert.equal(match(field("Email", {type: "email", section: "References"}), profile).kind, "review");
  assert.equal(match(field("First Name", {type: "password"}), profile).kind, "review");
});

test("separates eligible essay prompts and requested documents from other controls", () => {
  assert.equal(match(field("Why are you interested in this role?", {type: "textarea"}), profile).kind, "essay");
  assert.equal(match(field("Please describe your experience with Python.", {type: "textarea"}), profile).kind, "essay");
  assert.equal(match(field("Describe the project in your own words.", {type: "textarea"}), profile).kind, "review");
  assert.equal(match(field("Share a video explaining your experience", {type: "textarea"}), profile).kind, "review");
  assert.equal(match(field("Resume/CV", {type: "file"}), profile).kind, "resume");
  assert.equal(match(field("Cover Letter", {type: "file"}), profile).kind, "letter");
  assert.equal(match(field("Other attachments", {type: "file"}), profile).kind, "review");
});

test("recognizes page restrictions and leaves ordinary recruiting text eligible", () => {
  for (const text of [
    "Do not use generative AI when completing this form.",
    "AI-generated answers are not permitted.",
    "Complete the technical exercise.",
    "Confirm these answers are in your own words.",
    "Respond without any outside assistance.",
    "The use of AI or other generated content will disqualify my application.",
    "During this application process I agree to use only my own words. I understand that plagiarism, the use of AI or other generated content will disqualify my application."
  ]) assert.ok(restricted(text), text);
  assert.equal(restricted("Our AI and data teams are hiring. Applicants should upload a résumé."), "");
});

test("recognizes explicit grammar permissions and keeps authorship restricted", () => {
  for (const text of [
    "You may use AI only for grammar and spelling checks.",
    "AI tools may only be used to proofread your answers.",
    "Do not use AI except for grammar checks.",
    "AI may be used for proofreading, but not to draft responses.",
    "Your responses must be your own work. Candidates may use AI for spelling checks.",
    "Do not use AI to write your application. You may use ChatGPT for grammar checks.",
    "AI-generated answers are not permitted. AI tools are permitted for grammar checks."
  ]) {
    const policy = writingPolicy(text);
    assert.equal(policy.mode, "grammar", text);
    assert.match(policy.excerpt, /grammar|spelling|proofread/i);
    assert.equal(restricted(text), policy.reason);
  }
});

test("gives strict instructions, declarations, and assessments precedence", () => {
  for (const text of [
    "During this application process I agree to use only my own words. I understand that plagiarism, the use of AI or other generated content will disqualify my application.",
    "Do not use A.I. when completing this form.",
    "Please write your response on your own.",
    "Complete the technical exercise. You may use AI for grammar checks.",
    "Do not use AI at all. AI may be used for grammar checks only.",
    "Do not use AI for grammar checks except for brainstorming.",
    "Confirm these answers are in your own words. You may use AI only for grammar checks.",
    "Do not use AI to generate responses. Use your own words."
  ]) {
    const policy = writingPolicy(text);
    assert.equal(policy.mode, "blocked", text);
    assert.ok(policy.reason && policy.excerpt);
    assert.ok(text.includes(policy.excerpt), policy.excerpt);
    assert.equal(restricted(text), policy.reason);
  }
});

test("keeps general permission and normal AI role language open", () => {
  for (const text of [
    "You may use AI in your application.",
    "You may use AI for grammar checks or drafting responses.",
    "We are hiring engineers to evaluate AI-generated content and compare large language models.",
    "You will build AI assistance and conduct risk assessments.",
    "Do not deploy experimental models to production. AI inference is part of the platform."
  ]) {
    assert.deepEqual(writingPolicy(text), {mode: "open", reason: "", excerpt: ""}, text);
    assert.equal(restricted(text), "");
  }
});

test("returns a bounded excerpt from the instruction rather than the surrounding page", () => {
  const text = "Join our technical team.\nDo not use AI when completing this form " + "or drafting new responses ".repeat(15);
  const policy = writingPolicy(text);
  assert.equal(policy.mode, "blocked");
  assert.match(policy.excerpt, /^Do not use AI when completing this form/);
  assert.ok(policy.excerpt.length <= 220);
});
