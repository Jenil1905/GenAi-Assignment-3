/* ─────────────────────────────────────────
   State
───────────────────────────────────────── */
let collectionId = null;
let isThinking   = false;

/* ─────────────────────────────────────────
   Element refs
───────────────────────────────────────── */
const dropZone      = document.getElementById("drop-zone");
const fileInput     = document.getElementById("file-input");
const progressWrap  = document.getElementById("progress-wrap");
const progressBar   = document.getElementById("progress-bar");
const progressLabel = document.getElementById("progress-label");
const uploadError   = document.getElementById("upload-error");
const uploadPanel   = document.getElementById("upload-panel");
const docInfo       = document.getElementById("doc-info");
const docName       = document.getElementById("doc-name");
const statPages     = document.getElementById("stat-pages");
const statChunks    = document.getElementById("stat-chunks");
const newDocBtn     = document.getElementById("new-doc-btn");
const chatEmpty     = document.getElementById("chat-empty");
const messages      = document.getElementById("messages");
const questionInput = document.getElementById("question-input");
const sendBtn       = document.getElementById("send-btn");
const headerMeta    = document.getElementById("header-meta");

/* ─────────────────────────────────────────
   Drag-and-drop upload
───────────────────────────────────────── */
dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("drag-over");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("drag-over");
});

dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove("drag-over");
  const file = e.dataTransfer.files[0];
  if (file) handleFile(file);
});

dropZone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") fileInput.click();
});

dropZone.addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) {
    handleFile(fileInput.files[0]);
    fileInput.value = ""; // clear so same file can be selected again if needed
  }
});

/* ─────────────────────────────────────────
   File validation + upload
───────────────────────────────────────── */
function handleFile(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (!["pdf", "txt"].includes(ext)) {
    showError("Only PDF and .txt files are supported.");
    return;
  }

  hideError();
  startProgress();
  uploadFile(file);
}

async function uploadFile(file) {
  const formData = new FormData();
  formData.append("document", file);

  try {
    setProgressLabel("Uploading…");

    const res = await fetch("/api/upload", { method: "POST", body: formData });
    const data = await res.json();

    if (!res.ok) throw new Error(data.error || "Upload failed");

    setProgressLabel("Indexing into vector database…");
    // give a brief pause so user sees the label
    await sleep(600);
    finishProgress();

    onUploadSuccess(data);
  } catch (err) {
    resetProgress();
    showError(err.message);
  }
}

/* ─────────────────────────────────────────
   Progress helpers
───────────────────────────────────────── */
function startProgress() {
  progressWrap.classList.remove("hidden");
  progressBar.style.width = "0%";
  progressBar.classList.add("indeterminate");
  setProgressLabel("Uploading…");
}

function setProgressLabel(text) {
  progressLabel.textContent = text;
}

function finishProgress() {
  progressBar.classList.remove("indeterminate");
  progressBar.style.width = "100%";
  setProgressLabel("Done!");
  setTimeout(() => progressWrap.classList.add("hidden"), 700);
}

function resetProgress() {
  progressWrap.classList.add("hidden");
  progressBar.style.width = "0%";
  progressBar.classList.remove("indeterminate");
}

/* ─────────────────────────────────────────
   Post-upload UI updates
───────────────────────────────────────── */
function onUploadSuccess(data) {
  collectionId = data.collectionId;

  // sidebar: swap upload panel for doc info
  uploadPanel.classList.add("hidden");
  docInfo.classList.remove("hidden");
  docName.textContent  = data.fileName;
  statPages.textContent  = data.pageCount;
  statChunks.textContent = data.chunkCount;

  // header: show doc loaded indicator
  headerMeta.innerHTML = `
    <span class="dot"></span>
    <span>${escHtml(data.fileName)}</span>
  `;

  // chat: hide empty state, enable input
  chatEmpty.classList.add("hidden");
  questionInput.disabled = false;
  sendBtn.disabled = false;
  questionInput.focus();
}

/* ─────────────────────────────────────────
   "Upload another" button
───────────────────────────────────────── */
newDocBtn.addEventListener("click", () => {
  collectionId = null;
  uploadPanel.classList.remove("hidden");
  docInfo.classList.add("hidden");
  chatEmpty.classList.remove("hidden");
  messages.innerHTML = "";
  questionInput.disabled = true;
  sendBtn.disabled = true;
  headerMeta.innerHTML = "";
  fileInput.value = "";
  hideError();
});

/* ─────────────────────────────────────────
   Chat — sending a question
───────────────────────────────────────── */
sendBtn.addEventListener("click", submitQuestion);

questionInput.addEventListener("keydown", (e) => {
  // Ctrl/Cmd + Enter to send; plain Enter adds newline on mobile-ish but
  // on desktop most people expect Enter to send — handle both
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    submitQuestion();
  }
});

// auto-grow textarea
questionInput.addEventListener("input", () => {
  questionInput.style.height = "auto";
  questionInput.style.height = questionInput.scrollHeight + "px";
});

async function submitQuestion() {
  if (isThinking) return;
  const question = questionInput.value.trim();
  if (!question || !collectionId) return;

  // render user bubble
  appendMessage("user", question);
  questionInput.value = "";
  questionInput.style.height = "auto";

  // show typing indicator
  isThinking = true;
  setInputEnabled(false);
  const typingId = appendTyping();

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, collectionId }),
    });

    const data = await res.json();

    removeTyping(typingId);

    if (!res.ok) throw new Error(data.error || "Something went wrong.");

    appendMessage("assistant", data.answer, data.sources);
  } catch (err) {
    removeTyping(typingId);
    appendMessage("assistant", `⚠️ ${err.message}`);
  } finally {
    isThinking = false;
    setInputEnabled(true);
    questionInput.focus();
  }
}

function setInputEnabled(enabled) {
  sendBtn.disabled    = !enabled;
  questionInput.disabled = !enabled;
}

/* ─────────────────────────────────────────
   Message rendering
───────────────────────────────────────── */
function appendMessage(role, text, sources = []) {
  const wrap = document.createElement("div");
  wrap.className = `message ${role}`;

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.textContent = role === "user" ? "You" : "AI";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.innerHTML = formatText(text);

  // add source citations if any
  if (sources && sources.length) {
    const sourceSection = document.createElement("div");
    sourceSection.className = "sources";
    sourceSection.innerHTML = `<span class="sources-label">Sources</span>` +
      sources.map((p) => `<span class="source-tag">Page ${p}</span>`).join("");
    bubble.appendChild(sourceSection);
  }

  wrap.appendChild(avatar);
  wrap.appendChild(bubble);
  messages.appendChild(wrap);
  scrollToBottom();
}

function appendTyping() {
  const id = `typing-${Date.now()}`;
  const wrap = document.createElement("div");
  wrap.className = "message assistant typing";
  wrap.id = id;

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.textContent = "AI";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.innerHTML = `
    <span class="typing-dot"></span>
    <span class="typing-dot"></span>
    <span class="typing-dot"></span>
  `;

  wrap.appendChild(avatar);
  wrap.appendChild(bubble);
  messages.appendChild(wrap);
  scrollToBottom();
  return id;
}

function removeTyping(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

/* ─────────────────────────────────────────
   Helpers
───────────────────────────────────────── */
function scrollToBottom() {
  messages.scrollTop = messages.scrollHeight;
}

function showError(msg) {
  uploadError.textContent = msg;
  uploadError.classList.remove("hidden");
}

function hideError() {
  uploadError.classList.add("hidden");
}

// very simple markdown-ish formatting (bold, code, newlines)
function formatText(text) {
  return escHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, `<code style="font-family:var(--font-mono);background:rgba(255,255,255,0.06);padding:1px 5px;border-radius:4px;font-size:0.83em;">$1</code>`)
    .replace(/\n/g, "<br>");
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
