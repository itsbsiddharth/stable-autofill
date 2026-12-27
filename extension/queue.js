"use strict";

const stages = ["Saved", "Filled", "Verify receipt", "Submitted", "Interview", "Offer", "Closed"];
const needsEvidence = new Set(["Submitted", "Interview", "Offer"]);
const jobParameters = new Set(["gh_jid", "jobid", "job_id", "job", "postingid", "requisitionid", "reqid", "career_job_req_id"]);
const byId = (id) => document.getElementById(id);
const storage = chrome.storage.local;
const jobDialog = byId("job-dialog");
const importDialog = byId("import-dialog");
const removeDialog = byId("remove-dialog");
const jobForm = byId("job-form");
const importForm = byId("import-form");
const removeForm = byId("remove-form");
let queue = [];
let editingId = null;
let removingId = null;

function cleanUrl(value) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password) return "";
    for (const [key, parameter] of [...url.searchParams]) {
      if(url.hostname==='apply.deshaw.com'&&(key==='jobs'&&/^\d+(?:,\d+)*$/.test(parameter)||key==='entity'&&/^[A-Z]+$/.test(parameter)))continue;
      if (!jobParameters.has(key.toLowerCase()) || !/^[a-z0-9_-]{1,80}$/i.test(parameter)) {
        url.searchParams.delete(key);
      }
    }
    url.searchParams.sort();
    url.hash = "";
    return url.href;
  } catch {
    return "";
  }
}

function urlKey(value) {
  const safe = cleanUrl(value || "");
  if (!safe) return "";
  const url = new URL(safe);
  return url.origin + url.pathname.replace(/\/+$/, "") + url.search;
}

function element(tag, value = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function control(label, action, description = "") {
  const button = element("button", label);
  button.type = "button";
  if (description) button.setAttribute("aria-label", description);
  button.addEventListener("click", action);
  return button;
}

function valueOf(form, name) {
  return form.elements.namedItem(name);
}

function showStatus(message) {
  byId("status").textContent = message;
}

function showFormError(form, message) {
  form.querySelector(".error").textContent = message;
}

async function readQueue() {
  const { queue: saved } = await storage.get("queue");
  return Array.isArray(saved) ? saved.filter((job) => job && typeof job.id === "string") : [];
}

async function updateQueue(change) {
  const update = async () => {
    const current = await readQueue();
    const next = change(current);
    await storage.set({ queue: next });
    queue = next;
    render();
  };
  if (navigator.locks) {
    await navigator.locks.request("stable-autofill-queue", update);
  } else {
    await update();
  }
}

function titleOf(job) {
  return job.title || "Untitled role";
}

function companyOf(job) {
  return job.company || "Company unknown";
}

function render() {
  const search = byId("search").value.trim().toLowerCase();
  const stage = byId("filter").value;
  const visible = queue
    .filter((job) => !stage || job.stage === stage)
    .filter((job) => [job.title, job.company, job.url, job.resume, job.notes]
      .some((field) => String(field || "").toLowerCase().includes(search)))
    .sort((first, second) => (second.updated || 0) - (first.updated || 0));
  const saved = queue.filter((job) => job.stage === "Saved");
  const counts = [
    ["Saved", saved.length],
    ["Filled · awaiting confirmation", queue.filter((job) => job.stage === "Filled").length],
    ["Submitted · confirmed", queue.filter((job) => job.stage === "Submitted").length],
    ["Interview or offer", queue.filter((job) => job.stage === "Interview" || job.stage === "Offer").length],
  ];
  byId("stats").replaceChildren(...counts.map(([label, count]) => {
    const stat = element("div", "", "stat");
    stat.append(element("dt", label), element("dd", count));
    return stat;
  }));
  byId("result-count").textContent = visible.length + " of " + queue.length + " jobs";
  byId("next").disabled = !saved.some((job) => cleanUrl(job.url || ""));
  byId("export").disabled = queue.length === 0;
  byId("jobs").replaceChildren(...visible.map(makeRow));
  if (!visible.length) {
    byId("jobs").append(element("p", queue.length ? "No jobs match these filters." : "Add a job or import links to get started."));
  }
}

function makeRow(job) {
  const row = element("article", "", "job");
  const information = element("div");
  const title = element("h3", titleOf(job));
  const url = cleanUrl(job.url || "");
  if (url) {
    const link = element("a", titleOf(job));
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    title.replaceChildren(link);
  }
  const details = element("p");
  const badge = element("span", stages.includes(job.stage) ? job.stage : "Unknown", "stage");
  badge.dataset.stage = job.stage || "";
  const metadata = [companyOf(job)];
  if (job.resume) metadata.push(job.resume);
  if (Number.isFinite(job.updated) && !Number.isNaN(new Date(job.updated).getTime())) {
    metadata.push(new Date(job.updated).toLocaleDateString());
  }
  details.append(badge, document.createTextNode(metadata.join(" · ")));
  information.append(title, details);
  if (job.notes) information.append(element("p", job.notes, "notes"));
  const actions = element("div", "", "job-actions");
  actions.append(
    control("Edit", () => openEditor(job), "Edit " + titleOf(job)),
    control("Remove", () => openRemoval(job), "Remove " + titleOf(job)),
  );
  row.append(information, actions);
  return row;
}

function syncConfirmation() {
  const oldStage = queue.find((job) => job.id === editingId)?.stage;
  const newStage = valueOf(jobForm, "stage").value;
  const needsConfirmation = needsEvidence.has(newStage) && !needsEvidence.has(oldStage);
  byId("confirmation").hidden = !needsConfirmation;
  valueOf(jobForm, "confirmed").required = needsConfirmation;
  if (!needsConfirmation) valueOf(jobForm, "confirmed").checked = false;
}

function openEditor(job) {
  editingId = job?.id || null;
  jobForm.reset();
  byId("job-heading").textContent = job ? "Edit job" : "Add job";
  showFormError(jobForm, "");
  for (const field of ["url", "title", "company", "resume", "notes"]) {
    valueOf(jobForm, field).value = job?.[field] || "";
  }
  valueOf(jobForm, "stage").value = stages.includes(job?.stage) ? job.stage : "Saved";
  syncConfirmation();
  jobDialog.showModal();
}

function openRemoval(job) {
  removingId = job.id;
  byId("remove-name").textContent = titleOf(job) + " · " + companyOf(job);
  showFormError(removeForm, "");
  removeDialog.showModal();
}

function onSubmit(form, action) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    showFormError(form, "");
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      await action();
    } catch (error) {
      showFormError(form, error.message || "The change could not be saved.");
    } finally {
      submit.disabled = false;
    }
  });
}

onSubmit(jobForm, async () => {
  const url = cleanUrl(valueOf(jobForm, "url").value);
  const stage = valueOf(jobForm, "stage").value;
  if (!url) throw new Error("Enter a public HTTPS application URL.");
  if (!stages.includes(stage)) throw new Error("Choose a valid stage.");
  await updateQueue((current) => {
    const previous = current.find((job) => job.id === editingId);
    if (editingId && !previous) throw new Error("This job was removed in another window.");
    if (current.some((job) => job.id !== editingId && urlKey(job.url) === urlKey(url))) {
      throw new Error("That application link is already in the queue.");
    }
    if (needsEvidence.has(stage) && !needsEvidence.has(previous?.stage) && !valueOf(jobForm, "confirmed").checked) {
      throw new Error("Verify employer receipt before using this stage.");
    }
    const job = {
      id: previous?.id || crypto.randomUUID(),
      title: valueOf(jobForm, "title").value.trim(),
      company: valueOf(jobForm, "company").value.trim(),
      url,
      stage,
      resume: valueOf(jobForm, "resume").value.trim(),
      updated: Date.now(),
      notes: valueOf(jobForm, "notes").value.trim(),
      count: previous?.count ?? 0,
    };
    return previous ? current.map((row) => row.id === editingId ? job : row) : [...current, job];
  });
  showStatus(editingId ? "Job updated." : "Job added.");
  jobDialog.close();
});

onSubmit(importForm, async () => {
  const links = valueOf(importForm, "links").value.trim().split(/\s+/).filter(Boolean);
  const urls = links.map(cleanUrl);
  let added = 0;
  let duplicates = 0;
  const invalid = urls.filter((url) => !url).length;
  await updateQueue((current) => {
    const known = new Set(current.map((job) => urlKey(job.url)));
    const additions = [];
    for (const url of urls) {
      if (!url) continue;
      const key = urlKey(url);
      if (known.has(key)) {
        duplicates += 1;
        continue;
      }
      known.add(key);
      additions.push({
        id: crypto.randomUUID(), title: "", company: "", url, stage: "Saved",
        resume: "", updated: Date.now(), notes: "", count: 0,
      });
    }
    added = additions.length;
    return [...current, ...additions];
  });
  showStatus("Imported " + added + " · " + duplicates + " duplicate · " + invalid + " invalid");
  importDialog.close();
});

onSubmit(removeForm, async () => {
  await updateQueue((current) => current.filter((job) => job.id !== removingId));
  showStatus("Job removed.");
  removeDialog.close();
});

function csvCell(value) {
  let result = String(value ?? "");
  if (/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(result)) result = "'" + result;
  return '"' + result.replaceAll('"', '""') + '"';
}

function exportCsv() {
  const columns = ["id", "title", "company", "url", "stage", "resume", "updated", "notes", "count"];
  const content = [columns, ...queue.map((job) => columns.map((key) =>
    key === "url" ? cleanUrl(job.url || "") : job[key],
  ))].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" }));
  const link = element("a");
  link.href = url;
  link.download = "stable-autofill-queue.csv";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showStatus("CSV export started for " + queue.length + " jobs.");
}

function openNext() {
  const saved = queue
    .filter((job) => job.stage === "Saved" && cleanUrl(job.url || ""))
    .sort((first, second) => (first.updated || 0) - (second.updated || 0));
  if (saved.length) window.open(cleanUrl(saved[0].url), "_blank", "noopener,noreferrer");
}

for (const stage of stages) {
  valueOf(jobForm, "stage").append(new Option(stage, stage));
  byId("filter").append(new Option(stage, stage));
}
for (const dialog of [jobDialog, importDialog, removeDialog]) {
  dialog.querySelectorAll("[data-close]").forEach((button) => {
    button.addEventListener("click", () => dialog.close());
  });
  dialog.addEventListener("cancel", (event) => {
    if (dialog.querySelector('[type="submit"]').disabled) event.preventDefault();
  });
}
byId("search").addEventListener("input", render);
byId("filter").addEventListener("change", render);
byId("add").addEventListener("click", () => openEditor());
byId("import").addEventListener("click", () => {
  importForm.reset();
  showFormError(importForm, "");
  importDialog.showModal();
});
byId("next").addEventListener("click", openNext);
byId("export").addEventListener("click", exportCsv);
valueOf(jobForm, "stage").addEventListener("change", syncConfirmation);

async function refresh() {
  try {
    queue = await readQueue();
    render();
  } catch {
    showStatus("The local queue could not be loaded.");
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.queue) void refresh();
});
void refresh();
