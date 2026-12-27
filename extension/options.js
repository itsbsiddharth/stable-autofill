(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const text = value => String(value ?? "");
  const array = value => Array.isArray(value) ? value : [];
  const defaults = { provider: "local", attach: false, quick: true, autoDraft: false, disabled: [], context: "selected", log: true };
  const groups = {
    "Name and contact": [["first", "First name"], ["middle", "Middle name"], ["last", "Last name"], ["full", "Full name"], ["email", "Email", "email"], ["phone", "Phone number", "tel"], ["dial", "Dialing code", "tel"]],
    "Location": [["city", "City"], ["state", "State or region"], ["country", "Country"], ["location", "Full location"], ["bangaloreRoles","Use Bangalore for Bangalore roles","yesno"]],
    "Job applications · Postal address (local only)": [["postalStreet","Street address"],["postalStreet2","Address line 2"],["postalCode","Postal code"]],
    "Max Planck · Postal address and birth details (local only)": [["mpiBirthday","Date of birth","date"],["mpiBirthCity","City of birth"],["mpiBirthCountry","Country of birth"],["mpiCitizenship","Citizenship"],["mpiStreet","Address line 1"],["mpiStreet2","Address line 2"],["mpiCity","Postal city"],["mpiState","Postal state"],["mpiPostal","Postal code"]],
    "Max Planck · One application (local only)": [["mpiApplication","Application path (e.g. /applications/123/edit)"],["mpiResearch","Area of research"],["mpiAvailability","Available periods (MM/YY - MM/YY)"],["mpiSource","How you found the program"],["mpiDetails","Source details"],["mpiRefName","Approved referee name"],["mpiRefEmail","Approved referee email","email"]],
    "Workday experience": [["workdayEnglish","Fill English as fluent","yesno"],["workdaySkills","Skills to match to the role (comma separated)","textarea"]],
    "Links": [["linkedin", "LinkedIn", "url"], ["github", "GitHub", "url"], ["portfolio", "Portfolio", "url"], ["leetcode", "LeetCode", "url"], ["scholar", "Google Scholar", "url"], ["codeforces", "Codeforces", "url"], ["x", "X", "url"]],
    "Application screening · local only": [
      ["screenOtherWork","Company work, contracts or internships outside the saved experience list","yesno"],
      ["screenPwC","Previously worked or currently working at PwC","yesno"],
      ["screenUSPerson","U.S. person under the applicant export question","yesno"],
      ["screenUSOther","Citizen of a different country than Cuba, Iran, North Korea or Syria","yesno"],
      ["screenRelocation","Open to relocation with a viable work route","yesno"],
      ["screenNotice","Preselect required privacy notices and Snowflake interview terms for review","yesno"],
      ["screenEmployee","Ever been a company employee, excluding non-employee fellowships","yesno"],
      ["screenFamily","Family employed by a company or a partner at a firm","yesno"],
      ["screenRestrictions","Signed or bound by a non-compete or non-solicit","yesno"],
      ["screenIP","Own, control or have an economic interest in intellectual property","yesno"],
      ["screenOutside","Plan to keep secondary employment or business activities if hired","yesno"],
      ["screenOfficial","Government official","yesno"],
      ["screenGovTies","Close relationship with a government official","yesno"],
      ["screenVisa","Noncitizen needing a pass or visa for unauthorized overseas roles","yesno"],
      ["screenIntelAccuracy","Preselect the Intel Workday accuracy certification for review","yesno"]
    ],
    "Work abroad": [["indiaSponsor","Need sponsorship in India","yesno"],["foreignSponsor","Need sponsorship outside India and the US","yesno"],["foreignAuthorized","Already authorized outside India and the US","yesno"]],
    "India compensation": [["currentCTC","Current CTC"],["expectedCTC","Expected annual CTC"],["quantCTC","Quant firm expectation"]],
    "Achievements": [["awards","Awards and accomplishments","textarea"]],
    "D. E. Shaw": [["shawEmployed","Previously employed","yesno"],["shawRecording","Interview recording consent","yesno"],["shawNonCompete","Bound by a non-compete","yesno"],["sponsorExplanation","UK sponsorship explanation","textarea"]],
    "Work and eligibility": [["notice", "Notice period"], ["experience", "Years of experience"], ["employer", "Current employer"], ["usAuthorized", "Authorized to work in the US", "yesno"], ["usSponsor", "Requires US sponsorship", "yesno"], ["indiaAuthorized", "Authorized to work in India", "yesno"]],
  };
  const educationFields = [["school", "School"], ["degree", "Degree"], ["degreeStatus", "Degree status"], ["honors", "Academic honors"], ["majorGpa", "Major GPA"], ["majorScale", "Major GPA scale"], ["major", "Field of study"], ["startMonth", "Start month"], ["startYear", "Start year"], ["gradMonth", "Graduation month"], ["completionDate","Documented programme completion","date"], ["gradYear", "Graduation year"], ["gpa", "GPA"], ["scale", "GPA scale"]];
  const jobFields = [["employer", "Employer"], ["title", "Title"], ["startMonth", "Start month"], ["startYear", "Start year"], ["endMonth", "End month"], ["endYear", "End year"], ["location", "Location"], ["description", "Description", "textarea"]];
  const categories = { software: "Software", ai: "AI", research: "Research", quant: "Quant" };
  const state = {};
  const dirty = new Map();
  let revision = 0;
  let saving = false;
  let uploading = 0;
  const previews = new Map();

  function element(tag, value = "", className = "") {
    const node = document.createElement(tag);
    node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function action(label, invoke) {
    const node = element("button", label);
    node.type = "button";
    node.addEventListener("click", invoke);
    return node;
  }

  function status(message, error = false) {
    $("status").textContent = message;
    $("status").dataset.error = String(error);
  }

  function readiness(){
    const count=state.resumes?.filter(r=>r.data)?.length||0;
    $('readiness').textContent=[state.profile?.email?'Contact details saved':'Add your contact details',count+' résumé PDFs',(state.stories||[]).length+' examples'].join('  ·  ');
  }
  function controls() {
    $("save").disabled = saving || uploading > 0 || !dirty.size;
  }

  function modified(key) {
    dirty.set(key, ++revision);
    controls();
    status("Unsaved changes.");
  }

  function selectControl(choices, value, update) {
    const control = element("select");
    control.replaceChildren(...Object.entries(choices).map(([id, label]) => {
      const option = element("option", label);
      option.value = id;
      return option;
    }));
    control.value = value;
    control.addEventListener("change", () => update(control.value));
    return control;
  }

  function field(label, value, type, update) {
    const container = element("label", label, "control");
    const control = type === "yesno"
      ? selectControl({ "": "Choose if known", Yes: "Yes", No: "No" }, /^yes$/i.test(value) ? "Yes" : /^no$/i.test(value) ? "No" : "", update)
      : element(type === "textarea" ? "textarea" : "input");
    if (type !== "yesno") {
      if (type === "textarea") container.classList.add("wide");
      else control.type = type || "text";
      control.value = text(value);
      control.addEventListener("input", () => update(control.value));
    }
    container.append(control);
    return container;
  }

  function grid(fields, record, key) {
    const container = element("div", "", "grid");
    container.append(...fields.map(([property, label, type]) => field(label, record[property], type, value => {
      record[property] = value;
      modified(key);
    })));
    return container;
  }

  function entry(label, remove, removeLabel = "Remove") {
    const card = element("div", "", "entry");
    const top = element("div", "", "entry-head");
    top.append(element("strong", label), action(removeLabel, remove));
    card.append(top);
    return card;
  }

  function empty(label) {
    return element("p", label, "hint");
  }

  function renderHistory(kind, fields, singular) {
    const entries = state.profile[kind].map((record, index) => {
      const name = kind === "education" ? text(record.school) : text(record.employer);
      const card = entry(name || `${singular} ${index + 1}`, () => {
        state.profile[kind].splice(index, 1);
        modified("profile");
        renderHistory(kind, fields, singular);
      });
      card.append(grid(fields, record, "profile"));
      return card;
    });
    $(kind).replaceChildren(...(entries.length ? entries : [empty(`No ${singular.toLowerCase()} entries yet.`)]));
  }

  function renderProfile() {
    $("profile-fields").replaceChildren(...Object.entries(groups).map(([heading, fields]) => {
      const section = element("div", "", "group");
      section.append(element("h3", heading), grid(fields, state.profile, "profile"));
      return section;
    }));
    renderHistory("education", educationFields, "Education");
    renderHistory("jobs", jobFields, "Job");
  }

  function renderStories() {
    const entries = state.stories.map((story, index) => {
      const card = entry(story.title || `Example ${index + 1}`, () => {
        state.stories.splice(index, 1);
        modified("stories");
        renderStories();
      });
      const controls = element("div", "", "grid");
      controls.append(
        field("Title", story.title, "text", value => { story.title = value; modified("stories"); }),
        field("Tags, separated by commas", array(story.tags).join(", "), "text", value => {
          story.tags = [...new Set(value.split(",").map(tag => tag.trim()).filter(Boolean))];
          modified("stories");
        }),
        field("Approved example", story.text, "textarea", value => { story.text = value; modified("stories"); }),
      );
      card.append(controls);
      return card;
    });
    $("stories").replaceChildren(...(entries.length ? entries : [empty("No examples added yet.")]));
  }

  async function readPdf(file) {
    if (!file) return;
    if(file.size>5*1024*1024)throw Error('Use a PDF smaller than 5 MB.');
    const header = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer());
    if (header !== "%PDF-") throw new Error("Choose a valid PDF file.");
    const asUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("The PDF could not be read."));
      reader.readAsDataURL(file);
    });
    return { name: file.name, data: text(asUrl).split(",")[1] };
  }

  function releasePreview(id) {
    if (previews.has(id)) URL.revokeObjectURL(previews.get(id));
    previews.delete(id);
  }

  function pdfControl(id, file, setFile) {
    const container = element("div", "", "document-tools");
    const filename = element("p", file?.name || "No PDF uploaded.", "hint");
    const uploadLabel = element("label", file?.data ? "Replace PDF" : "Upload PDF", "control");
    const upload = element("input");
    upload.type = "file";
    upload.accept = "application/pdf,.pdf";
    upload.addEventListener("change", async () => {
      if (!upload.files?.length) return;
      uploading++;
      controls();
      try {
        const replacement = await readPdf(upload.files[0]);
        releasePreview(id);
        setFile(replacement);
      } catch (error) {
        status(error.message, true);
      } finally {
        upload.value = "";
        uploading--;
        controls();
      }
    });
    uploadLabel.append(upload);
    container.append(filename, uploadLabel);
    if (file?.data) {
      const links = element("div", "", "inline document-tools");
      const preview = element("iframe");
      preview.title = file.name || "Original PDF";
      preview.hidden = true;
      const open = element("a", "Open in tab ↗");
      open.target = "_blank";
      open.rel = "noopener";
      open.hidden = true;
      const toggle = action("Preview PDF", () => {
        if (!preview.hidden) {
          preview.hidden = true;
          open.hidden = true;
          toggle.textContent = "Preview PDF";
          return;
        }
        try {
          if (!previews.has(id)) {
            const binary = atob(file.data);
            const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
            previews.set(id, URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })));
          }
          open.href = previews.get(id);
          preview.src = open.href;
          preview.hidden = false;
          open.hidden = false;
          toggle.textContent = "Hide preview";
        } catch {
          status("The PDF could not be opened. Upload the original again.", true);
        }
      });
      links.append(toggle, open);
      container.append(links, preview);
    }
    return container;
  }

  function renderResumes() {
    const entries = state.resumes.map((resume, index) => {
      const card = entry(resume.label || "Résumé", () => {
        state.resumes.splice(index, 1);
        releasePreview(resume.id);
        modified("resumes");
        renderResumes();
      });
      const link = element("a", "Open tailoring workspace ↗");
      link.href = `editor.html?${new URLSearchParams({ id: resume.id, mode: "resume" })}`;
      card.append(
        grid([["label", "Résumé label"], ["text", "Résumé text for keyword matching", "textarea"]], resume, "resumes"),
        pdfControl(resume.id, resume, file => { Object.assign(resume, file); modified("resumes"); renderResumes(); }),
        link,
      );
      return card;
    });
    $("resumes").replaceChildren(...(entries.length ? entries : [empty("No résumés added yet.")]));
  }

  function renderLetterFile() {
    const content = [pdfControl("letter-file", state.letterFile, file => {
      state.letterFile = file;
      modified("letterFile");
      renderLetterFile();
    })];
    if (state.letterFile?.data) content.push(action("Remove cover letter PDF", () => {
      state.letterFile = null;
      releasePreview("letter-file");
      modified("letterFile");
      renderLetterFile();
    }));
    $("letter-file").replaceChildren(...content);
  }

  function checkbox(label, checked, update) {
    const wrap = element("label", "", "check");
    const control = element("input");
    control.type = "checkbox";
    control.checked = checked;
    control.addEventListener("change", () => update(control.checked));
    wrap.append(control, element("span", label));
    return wrap;
  }

  const providerDescriptions = {
    local: ["Drafts use your approved evidence and run inside the extension."],
    codex: ["Uses the Codex CLI with your existing ChatGPT login. No API key is needed.", "Open ChatGPT", "https://chatgpt.com/"],
    agy: ["Copy one batch of questions as JSON, paste it into Gemini with your Google AI Pro account, then paste the returned JSON into the panel. Automatic Antigravity drafts are unavailable.", "Open Gemini", "https://gemini.google.com/app"],
    manual: ["Copy one batch as JSON, paste it into any chat app, then paste the returned JSON into the panel."],
    nano: ["Uses the on-device Chrome model when it is installed and available."],
  };

  function renderPreferences() {
    const { prefs } = state;
    const region = $("preferences");
    const gridNode = element("div", "", "grid");
    const providerNote = empty("");
    const autoNote = empty("Automatic drafting uses Codex or Chrome on-device. If both options are off, start a draft on the form or in the panel.");
    const autoDraft = checkbox("Draft automatically for review in Answers", !!prefs.autoDraft&&!prefs.aiOnFill, checked => {
      prefs.autoDraft = checked;
      if(checked){prefs.aiOnFill=false;insertControl.checked=false;}
      modified("prefs");
    });
    const insertDraft = checkbox("Generate and insert supported answers during autofill where permitted",!!prefs.aiOnFill,checked=>{
      prefs.aiOnFill=checked;
      if(checked){prefs.autoDraft=false;autoControl.checked=false;}
      modified("prefs");
    });
    const insertControl=insertDraft.querySelector("input");
    const autoControl = autoDraft.querySelector("input");
    const showProvider = () => {
      const [description, label, href] = providerDescriptions[prefs.provider];
      providerNote.textContent = description;
      if (href) {
        const link = element("a", label);
        link.href = href;
        link.rel = "noopener";
        link.target = "_blank";
        providerNote.append(" ", link);
      }
      insertControl.disabled = autoControl.disabled = !["codex", "nano"].includes(prefs.provider);
      if (autoControl.disabled) {
        insertControl.checked = autoControl.checked = false;
        prefs.aiOnFill = prefs.autoDraft = false;
      }
    };
    const provider = element("label", "Drafting method", "control");
    provider.append(selectControl({ local: "Local evidence drafts", codex: "Codex · ChatGPT login", agy: "Gemini Pro · copy batch", manual: "Any chat app · copy batch", nano: "Chrome on-device model" }, prefs.provider, value => {
      prefs.provider = value;
      showProvider();
      modified("prefs");
    }));
    const context = element("label", "Context for model drafts", "control");
    context.append(selectControl({ selected: "Relevant evidence only", all: "Full application context" }, prefs.context, value => {
      prefs.context = value;
      modified("prefs");
    }));
    gridNode.append(provider, context);
    prefs.selfID??={};
    prefs.factNotes??={};
    prefs.schoolAnswers??={};
    const interests=field("Project interests · exact option names, separated by commas",(prefs.interests||[]).join(", "),"text",v=>{
      prefs.interests=[...new Set(v.split(",").map(x=>x.trim()).filter(Boolean))];modified("prefs");
    });
    const notes=element("details","","disabled-details");
    notes.append(element("summary","My facts and dates"),empty("One fact per line. These notes appear in the panel and in enabled inline guides. They stay out of model prompts and answer fields."),
      grid([["languages","Programming languages","textarea"],["linux","Linux and open source","textarea"],["projects","Projects","textarea"],["school","School and test results","textarea"],["degree","Degree notes","textarea"],["work","Work history notes","textarea"]],prefs.factNotes,"prefs"));
    region.replaceChildren(gridNode, providerNote,
      empty("Full context includes all approved examples, the profile, and selected résumé text. It excludes PDFs and other stored data. Review context before copying a batch."),
      checkbox("Quick fill recognized fields", prefs.quick, checked => { prefs.quick = checked; modified("prefs"); }),
      checkbox("Attach the selected résumé during fill", prefs.attach, checked => { prefs.attach = checked; modified("prefs"); }),
      checkbox("Select Other when Greenhouse returns no school matches", !!prefs.schoolFallback, value=>{prefs.schoolFallback=value;modified("prefs");}),
      checkbox("Include my middle name with first name on two-field forms",!!prefs.joinMiddle,v=>{prefs.joinMiddle=v;modified("prefs");}),
      checkbox("Let local agents read temporary progress counts for supported jobs on Windows",!!prefs.agentProgress,v=>{prefs.agentProgress=v;modified("prefs");}),
      checkbox("Workday · Use saved sign-in and continue completed steps to Review",!!prefs.workdayRun,v=>{prefs.workdayRun=v;modified("prefs");}),
      checkbox("Workday · Preselect required application terms and accuracy notices with reminders",!!prefs.workdayTerms,v=>{prefs.workdayTerms=v;modified("prefs");}),
      checkbox("Preselect simple required privacy agreements and flag them for review",!!prefs.preselectPrivacy,v=>{prefs.preselectPrivacy=v;modified("prefs");}),
      empty("Simple privacy notices, selected Workday terms and employer-specific agreements have separate controls. Read the yellow reminders. A site can save your choices before you submit."),
      checkbox("Show notes, policy and editing controls directly on forms",prefs.inline!==false,v=>{prefs.inline=v;modified("prefs");}),
      insertDraft,
      empty("For unfamiliar fields, the model can choose a saved field name from the question. Up to 256 matching rules stay on this device. Values are read from your current profile."),
      action("Clear saved field matches", async () => {
        await navigator.locks.request("stable-autofill-model",()=>chrome.storage.local.remove("fieldMeanings"));
        status("Cleared saved field matches. Your profile and drafts are unchanged.");
      }),
      empty("Uses the selected direct writer and its quota. Existing answers stay untouched. Check the employer’s policy and every inserted answer."),
      autoDraft, autoNote,
      interests,
      checkbox("Check matching project interests on an unanswered list",!!prefs.fillInterests,v=>{prefs.fillInterests=v;modified("prefs");}),
      element("h3","Education and history"),
      checkbox("Fill my saved GPA and grading scale when they match the question",!!prefs.fillGrades,value=>{prefs.fillGrades=value;modified("prefs");}),
      empty("Enter an exact dropdown answer for each question you can verify. Use your subject ranking at high school. Leave an uncertain choice blank."),
      grid([["mathematics","Mathematics ranking"],["nativeLanguage","Native-language ranking"],["employers","Companies since undergraduate graduation, past 10 years"],["travel","2–4 company events each year, 1–2 weeks each, including international travel","yesno"],["schoolEvidence","Recorded exam results for the high school evidence prompt","textarea"]],prefs.schoolAnswers,"prefs"),
      notes,
      element("h3","Voluntary self-identification"),
      empty("Use the exact dropdown wording. Blank answers are skipped. Saved choices stay out of AI prompts. When enabled below, they fill on the first pass, including voluntary questions."),
      grid([["gender","Gender"],["race","Race or ethnicity"],["ukEthnicity","UK ethnicity (exact option)"],["nationality","Nationality"],["hispanic","Hispanic or Latino"],["veteran","Veteran status"],["disability","Disability status"]],prefs.selfID,"prefs"),
      checkbox("Include my saved self-identification choices in autofill", !!prefs.fillSelfID, value=>{prefs.fillSelfID=value;modified("prefs");}),
      checkbox("Keep a local application log", prefs.log, checked => { prefs.log = checked; modified("prefs"); }),
    );
    showProvider();
    const fields = new Map([...Object.values(groups).flat(), ...educationFields, ...jobFields,
      ["resume", "Résumé"], ["letter", "Cover letter"], ["essay", "Written responses"],["schoolAnswers","School, work history and travel answers"],["identity","Self-identification"],
    ]);
    $("disabled-fields").replaceChildren(...Array.from(fields, ([key, label]) => checkbox(label, prefs.disabled.includes(key), checked => {
      prefs.disabled = checked ? [...new Set([...prefs.disabled, key])] : prefs.disabled.filter(item => item !== key);
      modified("prefs");
    })));
  }

  function sameMemory(left, right) {
    return ["key", "host", "label", "value"].every(key => left?.[key] === right?.[key]);
  }

  function renderMemory() {
    const entries = state.memory.map(memory => {
      const card = entry(memory.label || memory.key || "Saved answer", async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          const { memory: fresh } = await chrome.storage.local.get("memory");
          state.memory = array(fresh).filter(item => !sameMemory(item, memory));
          await chrome.storage.local.set({ memory: state.memory });
          renderMemory();
          status(dirty.size ? "Answer deleted. Other changes are unsaved." : "Remembered answer deleted.");
        } catch (error) {
          button.disabled = false;
          status(`Could not delete the answer. ${error.message}`, true);
        }
      }, "Delete answer");
      const detail = element("details");
      detail.append(element("summary", memory.host || "View answer"), element("p", text(memory.value)));
      card.append(detail);
      return card;
    });
    $("memories").replaceChildren(...(entries.length ? entries : [empty("No answers saved.")]));
  }

  async function save() {
    if (saving || uploading || !dirty.size) return;
    saving = true;
    controls();
    status("Saving locally…");
    const snapshot = new Map(dirty);
    try {
      const values = Object.fromEntries(Array.from(snapshot.keys(), key => [key, structuredClone(state[key])]));
      if (Object.hasOwn(values,'letter')) values.letterJob=null;
      if (values.profile) {
        const first = values.profile.education[0] ?? {};
        for (const [key] of educationFields) values.profile[key] = text(first[key]);
      }
      await chrome.storage.local.set(values);
      readiness();
      for (const [key, version] of snapshot) {
        if (dirty.get(key) === version) dirty.delete(key);
      }
      status(dirty.size ? "Saved. Newer changes are unsaved." : "Settings saved locally.");
    } catch (error) {
      status(`Could not save locally. ${error.message}`, true);
    } finally {
      saving = false;
      controls();
    }
  }

  async function checkConnection() {
    const button = $("native-status");
    const result = $("connection-result");
    button.disabled = true;
    result.textContent = "Checking the Windows helper…";
    try {
      const response = await chrome.runtime.sendNativeMessage("com.stableautofill.writer", { op: "status" });
      if (!response?.ok) throw new Error("The helper did not report ready.");
      result.textContent = response.codex ? "Windows helper connected. Codex CLI found." : "Windows helper connected. Codex CLI unavailable.";
      if (response.agy) result.textContent += " Antigravity CLI found. Gemini uses copy and paste.";
    } catch {
      result.textContent = "Windows helper unavailable. Run native/register.ps1 after installing the extension and Codex CLI, then check again.";
    } finally {
      button.disabled = false;
    }
  }

  async function initialize() {
    await globalThis.SA.ready();
    const saved = await chrome.storage.local.get(["profile", "stories", "resumes", "prefs", "memory", "letter", "letterFile"]);
    state.profile = { ...saved.profile };
    state.profile.jobs = array(state.profile.jobs);
    state.profile.education = array(state.profile.education);
    const flatEducation = Object.fromEntries(educationFields.map(([key]) => [key, text(state.profile[key])]));
    if (state.profile.education.length) state.profile.education[0] = { ...flatEducation, ...state.profile.education[0] };
    else if (Object.values(flatEducation).some(Boolean)) state.profile.education.push(flatEducation);
    for (const key of ["stories", "resumes", "memory"]) state[key] = array(saved[key]);
    state.prefs = { ...defaults, ...saved.prefs, disabled: array(saved.prefs?.disabled) };
    if (!Object.hasOwn(providerDescriptions, state.prefs.provider)) state.prefs.provider = defaults.provider;
    if (state.prefs.context !== "all") state.prefs.context = defaults.context;
    state.letter = text(saved.letter);
    state.letterFile = saved.letterFile ?? null;
    renderProfile();
    renderStories();
    renderResumes();
    renderLetterFile();
    renderPreferences();
    renderMemory();
    $("letter-text").append(field("Cover letter text", state.letter, "textarea", value => { state.letter = value; modified("letter"); }));

    for (const [button, kind, fields, singular] of [["add-job", "jobs", jobFields, "Job"], ["add-education", "education", educationFields, "Education"]]) {
      $(button).addEventListener("click", () => {
        state.profile[kind].push({});
        modified("profile");
        renderHistory(kind, fields, singular);
        $(kind).lastElementChild.querySelector("input")?.focus();
      });
    }
    $("add-story").addEventListener("click", () => {
      state.stories.push({ id: crypto.randomUUID(), title: "", tags: [], text: "" });
      modified("stories");
      renderStories();
      $("stories").lastElementChild.querySelector("input")?.focus();
    });
    $("add-resume").addEventListener("click", () => {
      const kind = $("resume-kind").value;
      if (kind !== "custom" && state.resumes.some(resume => resume.id === kind)) {
        status(`${categories[kind]} is already in your résumés. Use its Replace PDF field to update it.`, true);
        return;
      }
      state.resumes.push({ id: kind === "custom" ? crypto.randomUUID() : kind, label: categories[kind] ?? "Custom résumé", text: "", name: "", data: "" });
      modified("resumes");
      renderResumes();
      $("resumes").lastElementChild.querySelector('input[type="file"]')?.focus();
    });
    $("reload").addEventListener("click",()=>{
      if(dirty.size||saving||uploading)return status("Save changes before reloading.",true);
      chrome.runtime.reload();
    });
    const workdayOrigins={origins:["https://*.myworkdayjobs.com/*"]};
    const linkButton=$("wdLinks");
    const updateLinkButton=async()=>{
      const active=!!(await chrome.storage.local.get("wdLinks")).wdLinks&&await chrome.permissions.contains(workdayOrigins);
      linkButton.textContent=active?"Disable Workday application links":"Enable Workday application links";
      linkButton.dataset.active=String(active);
    };
    await updateLinkButton();
    linkButton.onclick=async()=>{
      try{
        if(linkButton.dataset.active==="true"){
          await chrome.storage.local.set({wdLinks:false});
          await chrome.permissions.remove(workdayOrigins);
        }else{
          const granted=await chrome.permissions.request(workdayOrigins);
          await chrome.storage.local.set({wdLinks:granted});
          if(!granted)status("Workday links stay manual. Use the toolbar when ready.");
        }
        await updateLinkButton();
      }catch{status("Check Workday site access in Chrome. The toolbar still works.");}
    };
    const googleOrigins={origins:["https://accounts.google.com/*"]};
    const googleButton=$("wdGoogle");
    async function showGoogleSetting(){
      const on=!!(await chrome.storage.local.get("wdGoogle")).wdGoogle&&await chrome.permissions.contains(googleOrigins);
      googleButton.dataset.active=String(on);
      googleButton.textContent=(on?"Disable":"Enable")+" Google account selection";
    }
    await showGoogleSetting();
    googleButton.onclick=async()=>{
      try{
        if(googleButton.dataset.active==="true"){
          await chrome.storage.local.set({wdGoogle:false});
          await chrome.permissions.remove(googleOrigins);
        }else{
          const granted=await chrome.permissions.request(googleOrigins);
          await chrome.storage.local.set({wdGoogle:granted});
          status(granted?"Enabled for the next Workday sign-in.":"Choose your Google account manually.");
        }
        await showGoogleSetting();
      }catch{status("Check Chrome site access for Google account selection.",true);}
    };
    $("native-status").addEventListener("click", checkConnection);
    $("save").addEventListener("click", save);
    readiness();
    status("");
  }

  window.addEventListener("beforeunload", event => {
    if (!dirty.size) return;
    event.preventDefault();
    event.returnValue = true;
  });
  window.addEventListener("pagehide", event => {
    if (!event.persisted) for (const id of previews.keys()) releasePreview(id);
  });
  initialize().catch(error => status(`Could not load settings. ${error.message}`, true));
})();
