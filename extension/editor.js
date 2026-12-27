(() => {
  "use strict";

  const parameters = new URLSearchParams(location.search);
  const mode = parameters.get("mode") === "letter" ? "letter" : "resume";
  const letterMode = mode === "letter";
  const $ = id => document.getElementById(id);
  const textarea = $("draft");
  const maxVersions = 30;
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  let job = {};
  let resume;
  let stories = [];
  let versions = [];
  let cleanText = "";
  let restricted = false;
  let saving = false;
  let keywordTimer;
  let sourceUrl;

  function text(value) {
    return typeof value === "string" ? value : "";
  }

  function normalized(value) {
    return text(value).trim().toLowerCase();
  }

  function list(values) {
    return Array.isArray(values) ? values : [];
  }

  function element(tag, label) {
    const node = document.createElement(tag);
    node.textContent = label;
    return node;
  }

  function forCurrentDocument(version) {
    return version?.mode === mode && (letterMode || version.resumeId === resume?.id)
      && normalized(version.job?.title) === normalized(job.title)
      && normalized(version.job?.company) === normalized(job.company);
  }

  function formatModeLink(targetMode) {
    const search = new URLSearchParams({ mode: targetMode });
    if (resume?.id) search.set("id", resume.id);
    return `editor.html?${search}`;
  }

  function renderVersionList() {
    const current = versions.filter(forCurrentDocument);
    $("versions-note").textContent = current.length ? "" : "Versions saved for this job appear here.";
    const nodes = current.map(version => {
      const timestamp = new Date(version.savedAt);
      const label = Number.isNaN(timestamp.valueOf()) ? "Load version" : dateFormat.format(timestamp);
      const item = document.createElement("li");
      const button = element("button", label);
      button.addEventListener("click", () => {
        if (textarea.value !== cleanText && !confirm("Replace the unsaved edits with this version?")) return;
        setDocument(text(version.text), `Loaded ${label}.`);
        textarea.focus();
      });
      item.append(button);
      return item;
    });
    $("versions").replaceChildren(...nodes);
  }

  function renderKeywordList() {
    const source = { id: resume?.id ?? mode, text: textarea.value };
    const { keywords, scores } = globalThis.SAStudio.analyze(job, [source], []);
    $("keyword-groups").hidden = !keywords.length;
    $("keyword-note").textContent = keywords.length
      ? `${scores[0].matched.length} of ${keywords.length} recognized keywords appear in the draft.`
      : "Add a job description in the side panel for keyword comparison.";
    for (const group of ["matched", "missing"]) {
      const items = scores[0][group];
      $(group).replaceChildren(...(items.length ? items : ["None"]).map(item => element("li", item)));
    }
  }

  function renderEvidence() {
    const { evidence } = globalThis.SAStudio.analyze(job, [], stories);
    const ranked = [
      ...evidence.map(id => stories.find(story => story?.id === id)),
      ...stories.filter(story => !evidence.includes(story?.id)),
    ].filter(story => text(story?.text).trim());
    $("evidence-note").textContent = ranked.length
      ? evidence.length ? "Examples related to the job appear first." : "Browse your saved examples."
      : "Add approved examples in settings.";
    $("evidence").replaceChildren(...ranked.map(story => {
      const item = document.createElement("li");
      const details = document.createElement("details");
      details.append(element("summary", story.title || "Approved example"), element("p", story.text));
      if (!restricted) {
        const insert = element("button", "Insert text");
        insert.addEventListener("click", () => insertEvidence(story.text));
        details.append(insert);
      }
      item.append(details);
      return item;
    }));
  }

  function change(message) {
    const draft = textarea.value;
    $("count").textContent = `${draft.length.toLocaleString()} characters`;
    $("save").disabled = saving || !draft.trim();
    $("print").disabled = !draft.trim();
    $("status").textContent = message || (draft !== cleanText ? "Unsaved edits" : "");
    clearTimeout(keywordTimer);
    keywordTimer = setTimeout(renderKeywordList, 140);
  }

  function setDocument(value, status) {
    textarea.value = value;
    cleanText = textarea.value;
    change(status);
  }

  function insertEvidence(value) {
    showOriginal(false);
    const { selectionStart, selectionEnd } = textarea;
    const previous = textarea.value.slice(0, selectionStart);
    const following = textarea.value.slice(selectionEnd);
    const before = previous.trim() ? previous.endsWith("\n\n") ? "" : previous.endsWith("\n") ? "\n" : "\n\n" : "";
    const after = following.trim() ? following.startsWith("\n\n") ? "" : following.startsWith("\n") ? "\n" : "\n\n" : "";
    textarea.setRangeText(`${before}${value.trim()}${after}`, selectionStart, selectionEnd, "end");
    textarea.focus();
    change();
  }

  function moveLines(offset) {
    const { value, selectionStart, selectionEnd } = textarea;
    const start = selectionStart > 0 ? value.lastIndexOf("\n", selectionStart - 1) + 1 : 0;
    const lastSelected = Math.max(selectionStart, selectionEnd - 1);
    const breakAfter = value.indexOf("\n", lastSelected);
    const end = breakAfter === -1 ? value.length : breakAfter;
    const block = value.slice(start, end);
    if (offset < 0 && start > 0) {
      const previousStart = start > 1 ? value.lastIndexOf("\n", start - 2) + 1 : 0;
      const previous = value.slice(previousStart, start - 1);
      textarea.setRangeText(`${block}\n${previous}`, previousStart, end);
      textarea.setSelectionRange(previousStart, previousStart + block.length);
    } else if (offset > 0 && end < value.length) {
      const nextBreak = value.indexOf("\n", end + 1);
      const nextEnd = nextBreak === -1 ? value.length : nextBreak;
      const next = value.slice(end + 1, nextEnd);
      textarea.setRangeText(`${next}\n${block}`, start, nextEnd);
      const newStart = start + next.length + 1;
      textarea.setSelectionRange(newStart, newStart + block.length);
    } else {
      $("status").textContent = "Selection is already at that edge.";
      textarea.focus();
      return;
    }
    textarea.focus();
    change();
  }

  function showOriginal(active) {
    if (active && !sourceUrl) {
      try {
        const binary = atob(resume.data);
        const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
        if (!binary.startsWith("%PDF-")) throw new Error("Invalid PDF");
        sourceUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        $("source-frame").src = sourceUrl;
        $("open-original").href = sourceUrl;
      } catch {
        $("status").textContent = "The original PDF could not be opened. Check the upload in settings.";
        return;
      }
    }
    $("draft-view").hidden = active;
    $("original").hidden = !active;
    $("edit-view").setAttribute("aria-pressed", String(!active));
    $("original-view").setAttribute("aria-pressed", String(active));
  }

  async function save() {
    if (saving || !textarea.value.trim()) return;
    const value = textarea.value;
    saving = true;
    change("Saving locally…");
    try {
      const commit = async () => {
        const current = list((await chrome.storage.local.get("versions")).versions);
        const existing = current.find(forCurrentDocument);
        const version = {
          id: crypto.randomUUID(),
          mode,
          resumeId: letterMode ? "" : resume?.id,
          job: { title: text(job.title), company: text(job.company) },
          text: value,
          savedAt: new Date().toISOString(),
        };
        const saved = existing?.text === value ? current : [version, ...current].slice(0, maxVersions);
        const updates = { versions: saved };
        if (letterMode) { updates.letter = value; updates.letterJob = version.job; }
        await chrome.storage.local.set(updates);
        return saved;
      };
      versions = navigator.locks ? await navigator.locks.request("stable-autofill-versions", commit) : await commit();
      cleanText = value;
      renderVersionList();
      change(textarea.value === cleanText ? "Saved locally." : "Earlier version saved. New edits are unsaved.");
    } catch (error) {
      change(`Could not save locally. ${text(error?.message)}`);
    } finally {
      saving = false;
      $("save").disabled = !textarea.value.trim();
    }
  }

  function preparePrint() {
    $("print-document").textContent = textarea.value;
  }

  async function initialize() {
    const saved = await chrome.storage.local.get(["stories", "resumes", "editorJob", "letter", "versions","prefs","profile"]);
    const resumes = list(saved.resumes);
    resume = resumes.find(item => item?.id === parameters.get("id")) ?? resumes[0];
    job = saved.editorJob ?? {};
    stories = list(saved.stories);
    versions = list(saved.versions);
    const starter = letterMode ? globalThis.SAStudio.draft("", job, stories, "letter") : null;
    restricted = Boolean(job.restricted) || (starter?.notes ?? []).some(note => note.includes("verified answer"));

    $(`${mode}-mode`).setAttribute("aria-current", "page");
    $("resume-mode").href = formatModeLink("resume");
    $("letter-mode").href = formatModeLink("letter");
    $("workspace-title").textContent = letterMode ? "Tailor a cover letter" : "Tailor a résumé";
    $("job-context").textContent = [job.title, job.company].filter(Boolean).join(" · ") || "No job selected";
    $("document-title").textContent = letterMode ? "Letter draft" : resume?.label || "Résumé draft";
    $("document-hint").textContent = letterMode ? "Save a version to use its text in the side panel."
      : "Editable plain-text reflow. The original PDF stays intact.";
    $("resume-tools").hidden = letterMode;
    $("letter-tools").hidden = !letterMode;
    $("views").hidden = letterMode || !text(resume?.data);
    if (restricted || (!letterMode && !text(resume?.text))) {
      $("notice").hidden = false;
      $("notice").textContent = restricted
        ? "This application limits drafting assistance. Enter your own text and follow the employer’s instructions."
        : "No source text was saved with this résumé. Paste your own text to start editing.";
    }
    if (letterMode) {
      $("starter").disabled = restricted || !starter.text;
      $("starter-note").textContent = restricted ? "Candidate-written text only." : starter.notes.join(" ");
      $("starter").addEventListener("click", () => {
        if (textarea.value.trim() && !confirm("Replace the current letter with the starting draft?")) return;
        textarea.value = starter.text;
        change();
        textarea.focus();
      });
    }

    if(!restricted&&['codex','nano'].includes(saved.prefs?.provider)){
      $('assist').hidden=false;
      if(letterMode)$('task').value='whole';
      $('assist-help').textContent='Use '+(saved.prefs.provider==='codex'?'Codex':'on-device AI')+' with the chosen text, job details and evidence. Check the proposal before applying.';
      let prior, start, end;
      $('suggest').onclick=async()=>{
        const task=$('task').value;
        prior=textarea.value;
        start=task==='line'?textarea.selectionStart:0;
        end=task==='line'?textarea.selectionEnd:prior.length;
        if(start===end&&task==='line'){
          start=prior.lastIndexOf('\n',Math.max(0,start-1))+1;
          end=prior.indexOf('\n',end);
          if(end===-1)end=prior.length;
        }
        const selected=prior.slice(start,end).trim();
        if(!selected&&!(task==='whole'&&letterMode)){$('assist-status').textContent='Select a passage in the draft first.';return;}
        if(!job.title&&!job.description){$('assist-status').textContent='Open this workspace from Job fit on a posting first.';return;}
        $('suggest').disabled=true;$('proposal').hidden=true;$('assist-status').textContent='Preparing a proposal…';
        try{
          const action=task==='review'?'Give three concrete, concise improvements to the supplied document based on the role. Provide feedback only.':
            task==='line'?'Rewrite only this passage to emphasize relevant evidence. Preserve its meaning, format and all qualifications. Keep the same length or shorter.':
            letterMode?'Write a concise cover letter tailored to this opening.':'Return a complete plain-text résumé tailored to the role. Preserve contact and education lines exactly, dates, scope, verified figures and qualifications. Reorder and tighten existing evidence only. Never add technologies or responsibilities.';
          const f={id:'edit',label:action,mode:letterMode?'letter':'answer',max:task==='line'?Math.max(180,selected.length+40):6000};
          const req=SAWrite.batch([f],job,{...saved,stories},null,$('direction').value,{document:selected});
          const result=(await SAWrite.generate(req,saved.prefs.provider,saved.prefs.codexModel)).get('edit');
          if(!result?.text)throw Error('No supported changes returned.');
          $('replacement').value=result.text;
          $('insert').hidden=task==='review';$('proposal').hidden=false;
          $('assist-status').textContent=result.notes.join(' ')||'Check wording and claims before use.';
        }catch(e){$('assist-status').textContent=e.message;}finally{$('suggest').disabled=false;}
      };
      $('dismiss').onclick=()=>{$('proposal').hidden=true;$('assist-status').textContent='';};
      $('insert').onclick=()=>{
        if(textarea.value!==prior){$('assist-status').textContent='Your draft changed. Generate a new suggestion to avoid losing edits.';return;}
        showOriginal(false);textarea.setRangeText($('replacement').value,start,end,'select');change('Edit applied. Save a new version when ready.');
        $('dismiss').click();textarea.focus();
      };
    }
    const latest = versions.find(forCurrentDocument);
    const hasJob = Boolean(text(job.title).trim() || text(job.company).trim());
    setDocument(latest ? text(latest.text) : letterMode ? (hasJob ? "" : text(saved.letter)) : text(resume?.text));
    textarea.disabled = false;
    renderKeywordList();
    renderEvidence();
    renderVersionList();
  }

  textarea.addEventListener("input", () => change());
  $("move-up").addEventListener("click", () => moveLines(-1));
  $("move-down").addEventListener("click", () => moveLines(1));
  $("edit-view").addEventListener("click", () => showOriginal(false));
  $("original-view").addEventListener("click", () => showOriginal(true));
  $("save").addEventListener("click", save);
  $("print").addEventListener("click", () => {
    preparePrint();
    window.print();
  });
  window.addEventListener("beforeprint", preparePrint);
  window.addEventListener("beforeunload", event => {
    if (textarea.value === cleanText) return;
    event.preventDefault();
    event.returnValue = true;
  });
  window.addEventListener("pagehide", event => {
    if (sourceUrl && !event.persisted) URL.revokeObjectURL(sourceUrl);
  });

  initialize().catch(error => {
    $("job-context").textContent = "Local workspace could not be loaded.";
    $("status").textContent = text(error?.message);
  });
})();
