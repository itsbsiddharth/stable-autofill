# Mock application regression (Linux)

From the repo root with Node 22+ and Chromium system libraries installed:

```sh
npm ci && npx playwright-core install chromium --no-shell && npm run test:mock
```

The install steps download dependencies. The test itself uses a disposable Chromium profile and an unpacked extension copy with access only to the intercepted practice.invalid fixture. It simulates toolbar dispatch via session storage and runs the real panel handlers, not the physical toolbar button.

The first fill checks inputs, native dropdowns, a conditional field and a fake PDF. A second fill must handle a new field without overwriting edits or attaching twice. Undo must clear unchanged text and selects while keeping edits. The test fails on submit attempts or unexpected network requests. No credentials, AI, live sites or upload service are needed.

# Version 1.12.0

- Run node tests/journey.mjs for posting, navigation, sign-in, error handling, reload continuation, review, inline notices and direct-link opt-in. Set SAF_TEST_AI_FILL=1 to include the real native writer on a fictional Workday application.
- Run node tests/workday-public.mjs to check public job context from KLA and Intel against local screening fields. Only the public descriptions are retrieved. The two postings may change or expire.
- Run node tests/workday.mjs for delayed fields, phone codes, résumé uploads, screening, educational history, skills and language prompts.
- The wd-login, wd-route and wd-fields Node tests use synthetic data. They do not prove a live tenant will accept a login or offer the same controls.

# Version 1.11.0

Run from the project folder on the Windows test machine, one browser suite at a time.

- `node tests/ashby-live.mjs` loads the public Snowflake application in a temporary Edge profile. It allows posting reads and location search, blocks form writes and stops the file selection from triggering an upload. The fictional test checks the title, employer, location, description, 14 required fields, two optional fields, selected values, notices and a manual opt-out. It depends on the posting remaining available.
- `node tests/automatic-ai.mjs` exercises the real native helper on a fictional application, using the signed-in Codex account. It checks automatic prose, single and multiple selections and the exclusion of marketing.
- `node --test --test-concurrency=1 tests/*.test.mjs` and `python -B -m unittest discover -s tests` run the offline checks.

# Test notes for version 1.10.0

- `node tests/browser.mjs` counts form engine loads in the temporary extension, including a rescan and a same-URL reload.
- `node --test tests/field-cache.test.mjs` verifies mixed batches, changed sources, incomplete answers, and validated manual imports. The floating drawer suite switches to manual Gemini mode with a changed profile to verify reuse without a new request.

- `node --test tests/contact.test.mjs` covers question phrasing, postal and current address scope, short time ranges, professional skills and prompt privacy.
- `node tests/float.mjs` also verifies ordinary contact forms, payment exclusions, separate postal lines, skill checkboxes and native multi-select, including undo.

## Version 1.9.1

- `node tests/workday.mjs` checks eight numbered screening questions including the long accuracy certification and employment pass option. Changing an answer and running again must preserve the edit.
- `node tests/float.mjs` checks switching to a second application while the first is waiting on a delayed synthetic model reply. Both drawers must use their own tab and share one field classification.
- Set `SAF_TEST_AI_FILL=1` when running `node tests/browser.mjs` to exercise the existing native Codex helper with a fictional example.

## Version 1.8.0

Run `node tests/workday.mjs` from the project root. It opens the actual extension drawer in a disposable browser. Navigation is intercepted and served from local HTML with fictional records. No real application is submitted. The test checks the following behavior.

- My Experience handles duplicate major matches, separate month and year controls, language ratings, skill tags and Add buttons without a form owner. The test repeats the fill to check selections and links stay intact.
- A hidden résumé input is reset during upload. A delayed success message prevents a second attachment.
- Phone Number contains national digits when Country Phone Code is separate. A different existing number is preserved.
- A delayed school search initially returns unrelated campuses. A second Enter search selects the former university name. The no-match case leaves the field open.
- Add and Add Another create rows only inside Websites. Reruns preserve an existing Twitter URL and fill only the missing link.
- Saved UK ethnicity and primary citizenship are handled separately. Additional citizenship and the final declaration stay unchanged.
- With the Next option enabled, a user click changes the step in place. The drawer follows it and fills the new website rows.

These tests reproduce observed behavior. Employer validation, live uploads and other tenant configurations still need checking on the application.

## Previous run on 1.6.0

- Run `node tests/mpg.mjs` for the Max Planck internship application. A disposable Edge profile loads the extension with fictional records. Its requests are intercepted locally. The test covers 44 editable fields, two locked names, four distinct upload slots, reference pairs, the international phone format, birth and postal details, GPA and research CV selection. A second run reproduces the previous duplicate degree and tests correction, manual edits, another application ID and Undo.
- `node --test tests/*.test.mjs` now covers 60 cases, including the location preference, degree checks, reference scope, CV labels and exclusion of academic portal details from full-context prompts. The personal upgrade test also verifies the profile migration and research CV recommendation.
- Test times measure scan, fill and verification. Browser activation, network uploads, employer validation and submission are outside this measurement.

## Previous run on 1.5.0

- `node tests/float.mjs` tests the floating extension frame on an intercepted page in a disposable Edge profile. It checks reopening without another fill, a cleared field, side switching, closing, late rendering, rejection of a page-created frame and fallback after a simulated frame failure. Only the test copy uses a fixed fixture permission and open shadow root. The native sidebar call is simulated.
- `node tests/shaw.mjs` now models the observed Shaw markup where the current-employer radio sits outside the wrapper around names and dates. Tests include a stale Ranchi selection, empty dropdown wrappers, the actual Dhanbad label, a duplicated country prefix, a new blank field after editing, a four-role New York and London bundle, an optional pay preview, a manual range and inline actions. A representative run took 655 ms from drawer activation to a settled four-role simulation with a dummy PDF. Real application load time, upload completion and any AI request are separate.
- `node --test tests/*.test.mjs` and `python -B -m unittest discover -s tests` cover 55 JavaScript and 7 Python cases. The clean package includes an empty profile. The local, private upgrade test verifies the previous awards migration, preserving custom edits and résumé choices.

## Previous run on 1.4.0

All application tests use fictional data and stop before submission. Times describe the tested field operations, excluding activation, initial page load and AI.

- `node tests/shaw.mjs` exercises a local representation of the inspected application, including virtualized choices, degree-dependent dates, two positions, a dummy PDF, a mismatched university, an empty extra record and a second fill after a manual edit. The run filled 40 of 47 in 394 ms. Seven intentional gaps cover major GPA and its scale, honors, an award picker, two optional salary bounds and a personal acknowledgment. The isolated live application returned an invalid link. This fixture cannot verify the employer’s server or production JavaScript.
- `node tests/inline.mjs` includes a candidate profile with no job description, two education records and a manual match update. `node tests/dock.mjs` tests minimize, restore and Settings reuse with a simulated side-panel API.
- `node tests/portals.mjs` accepts public application URLs. A Chrome run checked selected fields in live forms with writes blocked. Flow Traders passed 13 checks in 316 ms, Mistral AI passed 9 in 119 ms and Redwood Research passed 3 in 58 ms. These are selected checks, not completion rates. No files were uploaded.
- `node tests/browser.mjs` covers the local fixtures. Setting SAF_TEST_AI_FILL=1 adds an optional Codex subscription request with fictional evidence. It exercises matching an unusual GitHub field and drafting in one request.
- For personal builds, verify migration from an existing profile, preservation of preferences, all four PDF choices and the role-specific selection. Keep the personal test script and PDFs outside this package.

## Previous run on 1.3.0

The integrated Canonical check uses fictional contact details and an intercepted upload. No application is submitted. It recorded 25 of 31 answers, 13 of 18 required and 12 of 13 optional. The test verifies the phone prefix, two-field name, four project choices, academic record, travel answer, company count and dependent self-identification dropdowns. The writing questions, declarations and two subject rankings remain blank. The total includes the high school record, which needs an applicant-written explanation. A separate click on the privacy confirmation in the intercepted fixture selected the expected option and left the authorship dropdown blank. The standalone Chrome smoke test checks the underlying form controls. The full panel test runs the extension in an isolated Chromium-based Edge profile.

![Example of a writing guide and checkbox preferences with fictional records](images/inline.png)

Run `node tests/reliability.mjs` for delayed controls, embedded forms, major selection, nested prompts and one bounded length correction with a simulated writer.

Run `node tests/inline.mjs` to exercise the inline controls. It uses an intercepted fictional form, deterministic model responses and open shadow roots in a temporary test copy. It checks a delayed field, proofreading, preview, Undo, a stale edit, missing evidence, inline drafting, revision, a candidate-only page automatic drafting, required plain privacy agreements and manual deselection. Production cards use closed shadow roots. Changes to the employer's markup or text can require new mappings.

## Previous run on 1.2.0

The new integrated check uses a fictional profile with explicit voluntary choices. The first pass and its bounded follow-up filled 21 of 31 fields, 9 of 18 required. A No choice for Hispanic or Latino reveals a separate race question. The follow-up handled it without another toolbar click. The test checks committed values for both gender questions, both race questions, nationality, veteran status, disability status and the exact degree result. It verifies that writing tools are hidden, that the typed response fields and declarations remain untouched and that My facts focuses the programming question. The screenshot below shows fictional data.

![My facts panel](images/my-facts.png)

Set `SAF_PANEL=1` to run the full panel test. Add `SAF_LIMITED=1` to verify two unanswered demographic questions remain untouched. The extension uses only choices explicitly stored in settings.

## Version 1.1 baseline

## Greenhouse regression

On the [Canonical Junior Ubuntu Software Engineer form](https://job-boards.greenhouse.io/canonical/jobs/6707669), Simplify in ordinary Chrome reported 7/18 required and 10/11 optional after its run. The free workflow and visible selections were observed. There was no inspection of private traffic or paid generation.

Stable's integrated panel in a disposable Edge profile filled 12/30 fields (5/18 required) in 3.17 seconds. A separate opt-in step for saved voluntary answers brought that to 17/30 (8/18 required). Stable counts each education field separately. The totals across tools do not represent identical field groupings. The employer's own-words policy disabled generated writing. No application was submitted.

The isolated Chrome engine test used Greenhouse’s current HTML, JavaScript, phone menu and education catalog. Contact details and PDF were fictional. The browser test intercepted the storage POST, simulated upload progress and blocked application writes. The form rendered the selected PDF filename. Repeating the plan made zero new writes. A trial with a listed school took 1.83 seconds and a missing-school fallback took 3.14 seconds. Timing includes widget waits and excludes page startup.

Run `node tests/canonical.mjs` to repeat with the current public listing and practice data. Set `SAF_PANEL=1` to test extension dispatch on Edge. The opt-in integration manifest grants access only to this job board in the temporary profile. These tests depend on the listing remaining open. The shipping manifest still uses activeTab.

The fictional one-click Codex insertion check passed with `SAF_TEST_AI_FILL=1` on `node tests/browser.mjs`. The test exercises the real native host and consumes subscription quota. The same suite verifies the panel can fill again after the tab reloads at the same URL.

## Baseline from 1.0

24 December 2026 on Windows. These are development measurements, not guarantees for live employers.

## What passed

- 19 Node tests for exact matching, exclusions, options, experience history, job fit, evidence ranking, prompts, unsupported claims and reply validation.
- 7 Python tests for the native protocol, authentication guard, restricted arguments, environment, failures and timeouts.
- Isolated browser run using Chromium-based Microsoft Edge 159 and the existing Playwright Core. The integrated practice page, offline demo, initial profile loading, settings, résumé editing, saved versions, log updates, guided answer insertion, undo, repeated activation, conditional fields, remembered answers, cross-employer isolation and opt-in continuation passed.
- Separate extension checks covered same-origin frames, open shadow roots, hidden, disabled and prefilled inputs, absence of password and OTP fields, other people's reference fields, job-alert forms, protected declarations, page-side rollbacks and no programmatic submits. Test forms are synthetic. Seven fixtures came from the earlier project under its [MIT license](../tests/fixtures/LICENSE).
- An opt-in fictional prompt passed through the extension's native messaging connection, Python helper, signed-in ChatGPT Codex CLI and output schema. One observed response took 6.509 seconds. A separate smoke test exercised the launcher's framed protocol. No applicant data was used in these external tests.

## Measured examples

Times below are in-page scan, fill and read-back, including a short verification wait. They exclude browser startup, the physical toolbar click, navigation, network uploads and model calls. Counts are from the fictional profile. Some fields had to remain blank for review.

| Test | Observation |
| --- | --- |
| Small controlled form, five trials | 46, 43, 45, 46 and 45 ms. Median 45 ms. |
| Greenhouse-style basic form | 6 of 9 filled in 54 ms. Eligibility, gender and relocation left to the applicant. |
| Greenhouse-style delayed combo | Selected India in 202 ms. Consent untouched. |
| Lever-style form | 8 of 9 filled in 71 ms, including PDF selection. |
| Workday-style form | 12 of 17 filled in 889 ms, including two simulated 300 ms search delays. |
| Practice page | 9 of 12 answered after one click. Draft, authorization and attestation left to review. |
| Ashby-style form | Refused a GPA with a decimal when the number input accepted only whole numbers. No rounding. |

## Limits

The automated toolbar-dispatch harness adds only the intercepted https://practice.invalid/ origin to a disposable test manifest. It simulates the toolbar event via the same session message, which does not exercise the physical Chrome toolbar button, panel opening or shortcut registration. The shipping manifest has no persistent site access. The private build was also loaded as shipped in a separate disposable profile for a local check of setup, four embedded PDFs, recommendation, ten examples, compact prompt construction and helper availability. No personal Chrome profile was modified during testing.

Employer-specific autosave, upload completion, embedded third-party widgets, on-device AI availability, Gemini chat transfer, long-form AI editing, print layout, and interactions with other installed extensions still need confirmation in ordinary use. The Simplify public demo and documentation were reviewed. Its installed paid product was not benchmarked.

## Reproduce from the source directory

Use Node 22 or newer and Python 3. On Windows run `npm test`. For browser tests use the development dependency in package.json and an extension-capable Chromium or Edge executable. Set `SAF_BROWSER` to override the default Edge path. Run `npm run demo` first if changing the panel and then `npm run test:browser`. To run the optional live fictional subscription smoke test set `SAF_TEST_CHATGPT=1` for the test process only. That option uses account quota. The default suite does not request model output. Run `python tools/package.py` to generate the clean ZIP.

