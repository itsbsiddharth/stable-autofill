# Stable Autofill

A Chrome extension that fills job applications from local facts. One toolbar click opens a floating drawer while the page keeps its full width. Try **Try Stable Autofill.html** with any recent desktop Chromium browser. It uses a fictional applicant and contains no submit button.

If a sourced AI answer misses a length limit, Stable can make one extra request per fill for up to 15 affected answers. It checks the revised text before inserting it and preserves manual edits.

![Stable Autofill on a fictional application](images/practice.png)

## One click for career forms

Open the form and click Stable or use **Alt+Shift+F**. With Quick fill and Auto enabled, Stable uses saved facts first. On recognized career profiles and hackathon registrations it also checks education, public links and short bios. For unfamiliar short fields the assistant can select an available fact by key. Stable resolves the current value locally, checks menu choices and length, and skips edited fields. Writing requests use selected evidence when Selected examples is enabled. Review the result, especially on sites that save immediately.

**Add context** or **View context** opens the role or event details. Paste public responsibilities or event themes, then click **Update and fill blanks**. Use the directions below an individual question to steer a rewrite. Stable leaves team details, event commitments and assessed work for you. It cannot recognize every layout or policy.

### When there is no saved answer

With Auto and a direct writer enabled, Stable can draft a response to an unfamiliar open question on a recognized career form. It reads the prompt, a nearby question heading when the label is generic, the linked help text and relevant job details. It does not capture a screenshot. In Selected examples mode it can choose up to two saved passages for a suggested answer. The private helper can include reviewed interests among those passages. Interest in a technology cannot establish experience with it.

For example, if a registration asks what you hope to learn, Stable can use a related project to suggest what you might explore next. The inline **Suggested answer** notice names the sources. Check the suggestion on the form, edit it directly, or add directions and choose **Improve my draft**. The check for evidence can miss mistakes. An unsupported or sensitive question may stay blank, and a flagged draft may appear under Answers. Filling does not submit the form.

## Pass public context from an agent

With the native helper and agent progress enabled, provide up to 1,800 characters of public role details at launch. Use the real discovery source only when verified. Do not include personal information, private correspondence, links or credentials. Shell history may retain command arguments.

```powershell
& ./tools/workday-agent.ps1 -Url $postingUrl -Open -WaitSeconds 30 -JobContext 'Build reusable Python libraries for portfolio optimization.' -FoundVia 'Company Website'
& ./tools/workday-agent.ps1 -Url $postingUrl -WaitForFresh -WaitSeconds 30 -JobContext 'Build a Python API for invoice validation.'
& ./tools/workday-agent.ps1 -Url $registrationUrl -CareerForm -WaitForFresh -WaitSeconds 30 -JobContext 'Build open source tools for accessibility.'
```

Only the first command opens Workday. For other supported portals or a public registration or profile path, start the command before opening the drawer and activate Stable on the matching page while it waits. Use a clean HTTPS path without a query or fragment for **CareerForm**. The helper uses a temporary Windows memory mapping keyed to the page. It expires when the command finishes. A local process that knows the URL could also read the mapping. A loaded brief stays in the current drawer. Verify the **Agent context** indicator. A status report alone does not confirm receipt or submission. The description informs relevance and cannot supply applicant facts. Workday can use **FoundVia** if a site source is absent.

Run `node tests/advance.mjs --agent` for the Windows integration and `node tests/event-ai.mjs` for a fictional registration using the real configured Codex helper.

## Fill through review

On recognized Workday applications the existing controller advances to Review and pauses there. It now checks for conflicting contact details before continuing. Check the saved name and street address if the employer has prefilled them.

On supported same-document applications on Greenhouse, Lever, Oracle and Ashby, **Fill through review** starts up to eight steps. It checks for a unique non-submit Next or Continue button on one form and stops on changed jobs, incomplete requirements, errors, verification, or ambiguous controls. Advancing can save data on the site. A full navigation may require opening Stable again.

**Check for submission** is available on selected Greenhouse and Lever forms with a recognized job URL. Review the actual page and verify the account, r?sum?, application history, eligibility and all answers first. A matching email, r?sum? and unique Submit application control are required. The review expires after one minute. **Submit this application once** checks the recognized controls again and reserves the job in the local log as **Verify receipt** before a click. A reservation can remain even if the click is blocked. Check the portal and inbox before changing the log. A click alone never counts as confirmation. This feature cannot inspect an external tracker, detect every page change or establish eligibility.

Run \`node tests/advance.mjs\` for an intercepted fictional form. No employer submission is needed.

## Follow-up questions and evidence

Stable watches for newly visible fields for 30 seconds after filling. It makes up to three follow-up passes and remembers changes that arrive during automatic writing. On a supported form, a Next click also starts a separate check for new controls. Review the result before leaving the step.

For a batch of questions, Stable selects job details separately for each question and shares repeated excerpts. It keeps the same prompt size limit. Each answer still needs supporting applicant evidence. An updated personal build can add reviewed examples once to the matching profile. Existing examples take precedence. The public build includes no applicant examples.

Run `node tests/late-ai.mjs --slow-fixture` to reproduce delayed questions with a simulated writer and no model calls.

## Check contact details

**Check answers against profile** compares recognized name, email, phone, postal address and LinkedIn fields with saved details. It also checks visible required fields, invalid answers and pending uploads. A difference stays on the form for review. Quick fill on supported non-Workday forms rechecks after a short delay and retries a lost contact entry once if Stable wrote it and the applicant did not edit it. These checks cannot verify every answer or confirm submission.

## Fictional browser tests

Run `npm run test:fixtures` with playwright-core available. Set SAF_BROWSER to the path of an extension-capable Chromium executable for cloud testing. Use only the distribution with an empty seed. These fixtures require no applicant credentials, employer access, model calls or native helper. Keep personalized builds local.

## Answers and review

The Answers editor counts whitespace-separated words. Explicit limits such as ?at most 100 words? or ?50-100 words? are checked before automatic insertion. Drafts outside the range stay available for editing. Check the employer?s own counter for differences.

With quick fill and automatic AI insertion enabled, one click fills recognized fields and sends supported remaining questions to the selected assistant. Saved facts answer screening questions locally. AI matches can select existing records by name, and written answers use relevant saved examples. The Answers tab lists fields that need attention first. Click an entry to jump to it. Writing options contains the manual controls.

Job fit reads structured posting data and can retrieve the matching public overview on supported boards. Check the role and work location. With notice preselection enabled, use the yellow links at the bottom to read applicable terms. Check every attachment and answer before submitting yourself. Stable leaves verification codes with Chrome and the job site.

### Gmail verification

In Chrome, open **Settings > Autofill and passwords > Contact info**. If available, enable **Autofill verification codes from Gmail**. Review any Google smart-feature prompts separately. See [Chrome Help](https://support.google.com/chrome/answer/142893) for prerequisites.

On supported application pages, quick fill focuses the first recognized code box once. Select Chrome's suggestion when offered. If none appears, **Find verification email in Gmail** opens a recent search for the profile email, narrowed to Oracle Talent Acquisition on Oracle Careers. Stable has no mailbox permission. The code stays out of its profile, agent reports and AI answers.

On a supported site, Stable detects when the code form is replaced in place. It can resume quick fill when the same application and employer remain active. Open Stable again after a full page load outside Workday. The site controls whether it accepts a suggestion across split boxes and whether it requires a separate Verify click.

With Auto enabled, Stable checks newly added or unhidden questions for up to 30 seconds after starting a fill or writing answers, with up to three follow-up passes. This includes prefilled applications and fields enabled or made visible through CSS. It also checks new fields after Next on supported same-page forms. Only eligible new questions enter the follow-up batch. Existing text is preserved. A changed profile invalidates pending AI answers.

Use the model menu in Application or Answers to select a locally available Codex model, Chrome AI when available, or saved facts alone. Auto controls whether the selected assistant runs during autofill. A model selection applies to future requests. Match with AI retries a supported unanswered question against saved facts.

## Local progress for Windows agents

With the native helper registered and temporary progress enabled in Settings, open Stable on a supported application. From the project directory, run the following with the verified posting URL.

```powershell
& ./tools/workday-agent.ps1 -Url $postingUrl -StatusOnly
```

For up to 100 existing applications, run `& ./tools/agent-status.ps1 -Url $postingUrls`. The JSON array uses zero-based input indexes, with no URLs or answers. Duplicate URLs reuse the same snapshot. Add `-Summary` to group indexes by state and list indexes with missing answers, invalid entries or pending uploads. Use the full rows for counts and verification hints. An unavailable or expired result requires checking the existing tab.

For Oracle, Greenhouse, Ashby or Lever, use `-WaitForFresh -WaitSeconds 10` in place of `-StatusOnly` when expecting a change. This waits locally for a newer report without opening a tab. An unchanged report can time out.

This reads a temporary report for one job without opening or inspecting Chrome. It supports Workday, Oracle Careers, Greenhouse, Ashby and Lever. Reports include the state, age in milliseconds and field counts. Any process with access to the local mapping and the posting URL can read these counts. They expire two minutes after the last change or when the panel disconnects.

`no_report` means no fresh report is available. Check the existing tab before starting anything. At `verification`, complete the challenge on the employer site. Zero missing fields on a verification screen says nothing about later steps. Always check the saved answers at review and use employer confirmation to establish submission.

## Workday

On a Workday job or application, click Stable to begin. The Workday option in Settings enables automatic progress through recognized sections and stops on Review. Check the position, office, documents, answers and terms. If the employer needs information that isn't saved, complete the question and choose Resume. A site may save application data as soon as you enter it.

For automatic starts from direct application links, choose **Enable Workday application links** in Settings and approve Chrome's Workday site prompt. This is optional. Disable it there to return to toolbar-only use. It never starts from browsing a description. A toolbar click on a posting may open Apply and Apply Manually.

On supported Workday social sign-in pages, Stable can start Google sign-in once per run. Selecting a social provider can accept the site's terms. Check the account in Google's own chooser. For a validation error, Stable tries to fill remaining blanks once and stops if Workday still reports errors. Use Fill this field to retry a supported profile match.

Chrome manages passwords. Stable can use a matching saved browser-autofilled pair once on a supported login screen. Choose your saved login or create a new account using Chrome's unique suggested password when needed. Complete verification or security checks yourself. The helper watches for a changed sign-in step for up to 75 seconds. Use Resume after a longer pause. The temporary continuation for full reloads lasts 90 seconds and stays tied to the same job and tab.

### Optional Google chooser

In Settings select **Enable Google account selection** and approve Chrome's site-access prompt. Chrome grants access across accounts.google.com. The chooser code runs for a short-lived Workday sign-in in the same active tab, checks the tenant, callback and scopes, and selects one exact visible profile email. If the account is absent, signed out, ambiguous or needs verification, continue manually. Disable the setting to revoke that site permission.

## Updating an existing installation

Replace the files in the same unpacked folder, keeping your private seed local. Open `chrome://extensions` and click the reload arrow on Stable Autofill. Leave the extension installed to preserve your saved profile. Return to the existing application tab and click the toolbar icon. Keep any unsaved application open.

## Setup

1. Extract the clean package into a permanent folder. In Chrome open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and select the **extension** subfolder. Pin Stable Autofill from the puzzle menu. [Chrome setup instructions](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world)
2. Check Settings. The clean distribution starts blank. Add your contact details, education, roles, PDF résumés and short, true first-person examples. Paste the text of each PDF for comparison. The first education entry supplies the general education fields. Save changes. A private build may already contain these details.
3. For the fastest workflow, enable quick fill and optionally résumé attachments. Leave automatic drafting off to avoid spending model usage on routine forms. Choose fields to skip in Settings.
4. **Optional ChatGPT setup on Windows** requires Python 3 and a recent Codex CLI. In PowerShell, check `codex login status`. If necessary, use `codex login` and sign in with ChatGPT. Run `.\native\register.ps1` once, then click **Check Windows connection** in settings. The helper looks for a Windows codex.exe or the installed desktop package. It has no API-key fallback. Re-register if you move the helper or change Python. Run `.\native\uninstall.ps1` before deleting the helper. [Authentication](https://developers.openai.com/codex/auth/) · [Noninteractive use](https://developers.openai.com/codex/noninteractive/) · [Native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)
5. **Google AI Pro** uses the Gemini website with one manual round trip. In Answers, select Gemini Pro. **Copy to Gemini** puts the batch on the clipboard and opens Gemini. Paste, send, copy the JSON response, return to the original job tab, paste into the import box and click **Read answers**. Any other chat service can use the same workflow. No web selectors or session extraction are needed. The retired consumer [Gemini CLI sign-in](https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals) is not used.
6. **Local examples** reuse relevant saved passages with no model. **Chrome on-device AI** works only when the [Prompt API](https://developer.chrome.com/docs/ai/prompt-api) already reports an available model. The extension never initiates a model download.

## Saving model usage

Start a fill on each chosen application tab. Common fields and previously matched questions use the latest saved values. In a mixed batch, a repeat of the same writing request in the same panel can reuse its draft while sending just the new field labels and candidate keys. A different prompt, provider or job URL starts a fresh writing request. Closing the panel ends the draft cache. Verified profile matches from manual chat imports are also reusable across applications. Check the highlighted selections before submitting.

## Profile forms and job applications

- Invoke Stable on a general contact form to fill names, email, telephone and explicitly requested professional links. Quick fill requires a single matching form and skips checkout and sign-in forms. This mode skips AI, attached files and the job log.
- Settings has separate local address fields for applications. The first two address lines are combined for a single street field when they fit. Clear them to opt out. The address fields are excluded from writing prompts.
- Saved skills also work with skill checkboxes and multiple-selection menus. Existing selections stay intact. Expertise, minimum years and other extra conditions require review. A saved immediate start can match zero notice days. Experience matches only a unique range.

- Open Stable on a Workday job posting to reuse its description on the application. Stable checks the exact posting path, employer site and job title. It keeps up to 12 postings in extension session memory and ignores them after two hours. Opening the form directly still works without the posting.
- A short text field asking for technical skills uses the same saved skill list as Workday. Stable orders the skills by relevance and fits whole entries into the character limit. Disable the skills field in Settings to opt out.

- Use the toolbar on the candidate profile itself. A recognized profile can fill even when the site has no job description. If the role is missing, enter its title and description in **Job fit** and choose **Update match**. Confirm the PDF before continuing.
- On HTTPS pages, click the green edge handle to collapse or reopen the drawer. The badge shows remaining required fields. The toolbar icon toggles the drawer too. Use **⇄** to switch sides, **−** to hide, and **×** to close and discard unsaved drafts. If embedding fails, the edge button offers Chrome’s native panel. Settings reuses one tab.
- **Run autofill again** picks up empty fields, including cleared contact details. **Restore** replaces one changed contact value with your saved value. **Undo** is available for ordinary text and select changes. International phone masks use the saved calling code once. A separate country-code picker keeps the national number separate.
- **Selected roles** shows the full list on a bundled Shaw application. Sponsorship fills only when every selected location maps to the same saved response. Check the internship enrollment requirement separately. The **Base salary guide** shows verified Shaw posting snapshots and the form currency. Enter a range explicitly or confirm the suggested amount on a supported single-role USD application. Mixed-role defaults keep optional pay open. There is no live salary feed or currency conversion.
- Check education and work history once in Settings. Supported forms can add missing rows for complete saved records. Cumulative GPA, major GPA and academic honors are separate. On D. E. Shaw, **Use saved university** corrects a flagged mismatch. **Remove empty record** requires an extra empty education row.
- Sponsorship uses your saved answers and explicit work locations. Check the role and any conditions before relying on it. Optional overseas pay ranges stay open. Use the inline controls for notices that require personal confirmation.
- Eligible AI requests can ask the model to identify an unusual label for a known public link or technical skill. The extension checks the returned key and uses a local value. Low-confidence matches remain open.

## Daily workflow

- **Check the employer, application history, and account first.** Pages can send or autosave data when you type or attach a document. Click the toolbar icon or press **Alt + Shift + F**. Resolve shortcut conflicts in `chrome://extensions/shortcuts`. No page-wide access at rest is required. The shortcut grants temporary [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) access.
- **Application** fills recognized blank fields, verifies values and surfaces unresolved items. Jump to a field using its label. The timing shows the in-page fill and verification pass. It excludes opening the panel, scanning for the first time, model calls, server responses and upload completion. On unrecognized pages, review the page before choosing Fill. Use Rescan after a slow widget or résumé parser changes a form. For an embedded application, open the indicated employer frame directly. Read its domain first.
- **Other sites.** Enable the Next option for one same-document application. It checks new fields for up to 12 seconds after your Next or Continue click. This option alone never clicks Next. New pages, changed titles, tabs or origins require the toolbar action again. No automatic submission, sign-in, assessment completion, acceptance of combined terms or CAPTCHA handling. The optional privacy preference covers only plain required privacy agreements with exact labels. Check flagged choices before submitting. A site may save them immediately. Confirmations that you have read a notice require your own action.
- **Review the filename on the employer site.** Some pages upload as soon as a PDF is selected. Changing the selector alone does not remove an existing upload. Undo restores ordinary text and standard selects that still match what the extension wrote. It cannot retract an upload, undo server-side autosave or revert every custom widget.
- **Fill all with AI** uses Codex or an available Chrome on-device model. **Generate with AI** targets a single question. The controls appear on eligible fields in Application. The extension rechecks the form and inserts cited answers that pass its automated checks. Verify every answer before submitting. Flagged answers stay in Answers. Protected forms and declarations remain manual.
- **Inline guidance** shows the relevant records and writing instructions under the question. Hide an individual card with ×. The control in Settings disables all inline guidance. With a direct provider, **Draft with AI** fills an empty supported answer, and **Improve my draft** previews a revision. Type rough wording in the employer's answer box. Put optional directions such as "focus on the debugging steps" in Stable's separate box under that question. Directions apply to Draft with AI and Improve my draft only. They help choose relevant saved examples and job details and are never cited as evidence. Keep secrets out of both boxes. Changing directions dismisses the old preview. Review the wording and sources before submitting. **Check grammar** accepts only a limited set of verifiable spelling, agreement and punctuation corrections. Review the preview and select **Use edit** or **Keep my text**. A later change to the field invalidates the edit.
- **Automatic writing** uses the selected direct provider's quota when enabled and eligible questions remain. Stable sends a compact batch of questions, job text and selected evidence by default. Proofreading sends just the draft and field ID and length limit. Missing evidence leaves a question open for your input. Automatic detection can miss employer instructions. Check the rules before starting.
- **Two-field names** can append the middle name to the first when there is no separate middle-name control. **Project interests** checks matching options on a recognized, untouched list. Review the choices and their reasons on the form. Conditional fields are rechecked for a short time. Rescan for a late update.
- **My facts** replaces the writing tools when an employer requires original answers. Pick a question to see locally stored bullet points and jump to the corresponding field. Write your answer directly on the site. Add or update your records in Settings under **My facts and dates**. Those notes stay out of model prompts. On permitted pages **Tidy text** offers reversible local edits for spacing, duplicate words and common capitalization issues in a draft.
- **Academic results** supports an optional saved GPA and matching grading scale. School rankings and the count of companies worked for use explicit saved choices. A test score never sets a subject ranking. For a matching request for evidence, saved exam results can fill as a record. Add your own rationale. On the recognized Canonical privacy question, the inline button selects the acknowledgement only when you click it after reading both notices.
- **Several applications** can run side by side in floating drawers. Click the extension once on each tab you choose. Each drawer stays attached to its own document. Model requests run one at a time. The native Chrome panel follows the active tab.
- **Application screening** in Settings stores explicit answers locally. Employee status is separate from research experience. Confirm the work country, accuracy statement and any other disclosures before you continue. The Intel accuracy choice applies to its matching Workday statement only.
- **Reusing matches** saves up to 256 mappings from a field fingerprint to a profile key on this device. Each fill looks up the current value and checks the field and its options. Clear the mappings in Settings. Automatic matching sends field labels and candidate keys. Drafting uses the separate evidence settings. Gemini supports manual batch import, and the Codex connection uses your existing ChatGPT login.
- **Workday** uses the job location in the posting when available. Fill this page handles the résumé step, education and work dates, school and major lookup, and website rows. In Settings, turn on English fluency and save your skills under Workday experience. The extension ranks up to ten saved skills using the role, job description when available, and selected résumé. It searches for each missing skill and checks the selected tags. Review unmatched options on the form. Save a portfolio and X URL in Settings to use both. A separate country phone code keeps the number in national format. Check that Workday shows the intended file and school. For a step that opens without leaving the page, enable **Fill new fields after I click Next** in More options. Use Fill this page for attachments or to retry missed questions.
- **Self-identification** uses saved choices only. Enter the precise UK ethnicity option in Settings if a dropdown requires more detail. Citizenship is a separate answer. Fill these separately or enable their inclusion in Settings. Greenhouse school lookup has an optional Other fallback when the menu explicitly reports no matches.
- **Answers** groups up to 15 eligible prompts per batch. Draft all sends unanswered questions only. Check sources, numbers, details and employer rules. Edit the text, click Insert, or tick each reviewed answer and insert them together. A pasted response must match the requested JSON IDs. Use the custom question control for a missed prompt, a cover letter or private outreach. Custom drafts are copy-only. Candidate restrictions are heuristic. If a posting limits drafting, follow its policy even if the detector misses it.
- **Teach** stores an explicitly typed answer for an exact question and employer. Only eligible non-essay facts are reused automatically. **Remember** offers saved prose as an editable draft. Delete it in settings. Private answers are never harvested from page inputs.
- **Job fit** lets you correct the company, title and description before writing. Update match clears prior drafts. Compare résumé terms, search for relevant people on LinkedIn or open the document workspace. Scores are a local ranking based on title, role family and terms. They do not estimate interview odds. Save a version before switching modes. Suggestions for selected lines, whole drafts and feedback are available with Codex or compatible on-device AI. Plain-text editing reflows the document. Print, inspect the PDF and add it in Settings to attach an edited version. Original PDFs remain intact.
- **Application log** is local. Import public links, open the next role, edit records, search, filter and export CSV. Successful fills record Filled. Mark Submitted only after verifying receipt. The log compares normalized public URLs, which can miss mirrors or merge links distinguished by stripped query parameters. It does not read or synchronize an external tracker.

## Privacy and scope

Chrome allows HTTPS pages to load the drawer shell and logo. The drawer only starts after a one-use ticket from a toolbar-activated isolated script in the same tab. A page embedding the shell by itself gets no profile. The drawer runs on the extension origin inside a closed shadow root. The employer may see anything inserted in the actual application. Hide the drawer to keep your place. Navigation or closing it discards temporary drafts.

Local storage holds your profile, examples, PDFs, up to 250 remembered answers, up to 30 saved document versions, latest editor context and application log. This is local browser storage, not an encrypted vault. The extension requests no permanent website access and no analytics. The Windows helper is restricted to this extension ID and uses a short-lived process. Profile matching runs locally. Automatic drafting with Codex calls the helper when a supported question remains.

When using a subscription, its normal usage limits and data handling apply. Selected mode sends a short job excerpt, eligible questions and deduplicated matching examples. The side panel caches up to 12 successful identical requests in memory until it closes. Full application context can include contact information, profile, all saved examples and selected résumé text. Long inputs are shortened to fit the 22,000-character prompt budget. The editor also includes the passage being edited. The extension excludes raw PDF bytes, other browser tabs and unrelated files from the prompt. Copied prompts can persist in clipboard history. Never share a personalized extension folder or generated host configuration.

See [feature comparison](coverage.md), [Simplify research and sources](simplify.md) and [test notes](testing.md). This is an independent implementation. It has no affiliation with Simplify.

