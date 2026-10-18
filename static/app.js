const form = document.getElementById("chatForm");
const input = document.getElementById("messageInput");
const sendButton = document.getElementById("sendButton");
const providerSelect = document.getElementById("providerSelect");
const modelSelect = document.getElementById("modelSelect");
const webSearchToggle = document.getElementById("webSearchToggle");
const messages = document.getElementById("messages");
const welcome = document.getElementById("welcome");
const connectionStatus = document.getElementById("connectionStatus");
const connectionLabel = document.getElementById("connectionLabel");
const sidebarIndicator = document.getElementById("sidebarIndicator");
const refreshButton = document.getElementById("refreshButton");
const newChatButton = document.getElementById("newChatButton");
const listenButton = document.getElementById("listenButton");
const voiceStatus = document.getElementById("voiceStatus");
const historyList = document.getElementById("historyList");
const historySync = document.getElementById("historySync");
const providerLabel = document.getElementById("providerLabel");
const accountButton = document.getElementById("accountButton");
const accountEmail = document.getElementById("accountEmail");
const accountAvatar = document.getElementById("accountAvatar");
const authDialog = document.getElementById("authDialog");
const authForm = document.getElementById("authForm");
const authEmail = document.getElementById("authEmail");
const authPassword = document.getElementById("authPassword");
const authTitle = document.getElementById("authTitle");
const authCopy = document.getElementById("authCopy");
const authSubmit = document.getElementById("authSubmit");
const authError = document.getElementById("authError");
const authModeToggle = document.getElementById("authModeToggle");
const authSwitch = document.getElementById("authSwitch");
const authClose = document.getElementById("authClose");
const historyToggle = document.getElementById("historyToggle");
const sidebar = document.querySelector(".sidebar");
const sidebarBackdrop = document.getElementById("sidebarBackdrop");

const LOCAL_HISTORY_KEY = "mark.conversations.v1";
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const speechRecognition = SpeechRecognition ? new SpeechRecognition() : null;
let isBusy = false;
let isListening = false;
let speakingButton = null;
let isSignup = false;
let supabaseEnabled = false;
let authRequired = false;
let isAuthenticated = false;
let currentConversationId = crypto.randomUUID();
let currentMessages = [];
let ollamaModels = [];
let geminiModel = "gemini-2.5-flash";

function setVoiceStatus(message) {
  voiceStatus.textContent = message;
}

function setListening(listening) {
  isListening = listening;
  listenButton.classList.toggle("is-listening", listening);
  listenButton.setAttribute("aria-label", listening ? "Stop listening" : "Listen for speech");
  listenButton.title = listening ? "Stop listening" : "Dictate a message";
}

function updateSpeakButton(button, speaking) {
  button.classList.toggle("is-speaking", speaking);
  button.setAttribute("aria-pressed", String(speaking));
  button.setAttribute("aria-label", speaking ? "Stop reading response" : "Read response aloud");
  button.title = speaking ? "Stop reading" : "Read response aloud";
}

function stopSpeech() {
  const previousButton = speakingButton;
  speakingButton = null;
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  if (previousButton) updateSpeakButton(previousButton, false);
}

function setConnection(connected, label) {
  connectionStatus.classList.toggle("connected", connected);
  connectionStatus.classList.toggle("disconnected", !connected);
  connectionLabel.textContent = label;
  sidebarIndicator.classList.toggle("connected", connected);
  sidebarIndicator.classList.toggle("disconnected", !connected);
  sidebarIndicator.setAttribute("aria-label", connected ? "AI provider connected" : "AI provider unavailable");
}

function updateSendState() {
  sendButton.disabled = isBusy || !input.value.trim() || !modelSelect.value ||
    (authRequired && !isAuthenticated);
}

function selectedProviderModels() {
  if (providerSelect.value === "gemini") return [geminiModel];
  return ollamaModels;
}

function updateModelOptions(preferredModel) {
  const models = selectedProviderModels();
  modelSelect.replaceChildren(...models.map((name) => new Option(name, name)));
  if (!models.length) modelSelect.replaceChildren(new Option("No models available", ""));
  if (preferredModel && models.includes(preferredModel)) modelSelect.value = preferredModel;
  modelSelect.disabled = !models.length || isBusy;
  providerLabel.textContent = providerSelect.value.toUpperCase();
  updateSendState();
}

async function refreshStatus() {
  refreshButton.disabled = true;
  connectionLabel.textContent = "Checking AI providers…";
  try {
    const response = await fetch("/api/status");
    const status = await response.json();
    if (!response.ok) throw new Error(status.error || "Could not load provider status.");

    ollamaModels = status.models || [];
    geminiModel = status.gemini_model || geminiModel;
    const providers = [];
    if (status.ollama_enabled) providers.push(new Option("Ollama", "ollama"));
    if (status.gemini_enabled) providers.push(new Option("Gemini", "gemini"));
    providerSelect.replaceChildren(...providers);
    providerSelect.disabled = providers.length < 2;

    const preferredProvider = providers.some((option) => option.value === status.default_provider)
      ? status.default_provider
      : providers[0]?.value || "";
    providerSelect.value = preferredProvider;
    updateModelOptions(status.default_model);
    if (status.connected) {
      setConnection(true, preferredProvider === "gemini" ? "Gemini ready" : "Ollama connected");
    } else {
      setConnection(false, "No AI provider available");
    }
  } catch (error) {
    setConnection(false, error.message || "Provider status unavailable");
    ollamaModels = [];
    updateModelOptions("");
  } finally {
    refreshButton.disabled = false;
  }
}

function appendMessage(role, text, sources = []) {
  const message = document.createElement("article");
  message.className = `message ${role}`;

  const avatar = document.createElement("span");
  avatar.className = "message-avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = role === "assistant" ? "M" : "Y";

  const body = document.createElement("div");
  body.className = "message-body";
  const content = document.createElement("div");
  content.className = "message-content";
  content.textContent = text;
  body.append(content);
  message.append(avatar, body);

  if (role === "assistant" && sources.length) {
    const sourceList = document.createElement("div");
    sourceList.className = "message-sources";
    const heading = document.createElement("strong");
    heading.textContent = "Sources";
    const links = document.createElement("div");
    links.className = "source-links";
    sources.forEach((source, index) => {
      const link = document.createElement("a");
      link.href = source.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = `[${index + 1}] ${source.title}`;
      link.title = source.url;
      links.append(link);
    });
    sourceList.append(heading, links);
    content.append(sourceList);
  }

  if (role === "assistant") {
    const speakButton = document.createElement("button");
    speakButton.className = "tool-button speak-button";
    speakButton.type = "button";
    speakButton.setAttribute("aria-label", "Read response aloud");
    speakButton.setAttribute("aria-pressed", "false");
    speakButton.title = "Read response aloud";
    speakButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13"/></svg><span>Read aloud</span>';
    speakButton.disabled = !("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window);
    speakButton.addEventListener("click", () => readResponse(text, speakButton));
    body.append(speakButton);
  }

  messages.append(message);
  messages.scrollIntoView({ block: "end", behavior: "smooth" });
  return message;
}

function readResponse(text, button) {
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
    setVoiceStatus("Speech playback is not supported in this browser.");
    return;
  }
  if (speakingButton === button && window.speechSynthesis.speaking) {
    stopSpeech();
    setVoiceStatus("");
    return;
  }

  stopSpeech();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  speakingButton = button;
  updateSpeakButton(button, true);
  setVoiceStatus("Reading MARK's response aloud.");
  utterance.onend = () => {
    if (speakingButton === button) {
      speakingButton = null;
      updateSpeakButton(button, false);
      setVoiceStatus("");
    }
  };
  utterance.onerror = () => {
    if (speakingButton === button) {
      speakingButton = null;
      updateSpeakButton(button, false);
      setVoiceStatus("Could not play speech. Check your browser audio settings.");
    }
  };
  window.speechSynthesis.speak(utterance);
}

if (speechRecognition) {
  speechRecognition.lang = "en-US";
  speechRecognition.continuous = false;
  speechRecognition.interimResults = false;
  speechRecognition.onstart = () => {
    setListening(true);
    setVoiceStatus("Listening… speak your message.");
  };
  speechRecognition.onresult = (event) => {
    const transcript = Array.from(event.results)
      .slice(event.resultIndex)
      .map((result) => result[0].transcript)
      .join(" ")
      .trim();
    if (!transcript) return;
    const separator = input.value.trim() ? " " : "";
    input.value = `${input.value.trimEnd()}${separator}${transcript}`;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
    setVoiceStatus("Speech added to your message. Review it, then press Send.");
  };
  speechRecognition.onerror = (event) => {
    setListening(false);
    const errors = {
      "not-allowed": "Microphone access was denied. Allow it in your browser's site settings.",
      "service-not-allowed": "Speech recognition is blocked by the browser.",
      "no-speech": "No speech was detected. Try the microphone again.",
      network: "Browser speech recognition needs an internet connection.",
      "audio-capture": "No microphone was found. Check your microphone connection.",
    };
    setVoiceStatus(errors[event.error] || "Speech recognition failed. Please try again.");
  };
  speechRecognition.onend = () => setListening(false);
} else {
  listenButton.disabled = true;
  listenButton.title = "Speech recognition is not supported in this browser";
  listenButton.setAttribute("aria-label", "Speech recognition is not supported");
}

function readLocalHistory() {
  try {
    const data = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY) || "[]");
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

let localHistory = readLocalHistory();

function saveLocalHistory() {
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(localHistory.slice(0, 50)));
  } catch {
    historySync.textContent = "Storage full";
  }
}

function renderHistory(items) {
  historyList.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "history-empty";
    empty.textContent = "Your conversations will show up here.";
    historyList.append(empty);
    return;
  }

  items.forEach((item) => {
    const row = document.createElement("div");
    row.className = `history-item${item.id === currentConversationId ? " active" : ""}`;
    const open = document.createElement("button");
    open.className = "history-open";
    open.type = "button";
    open.textContent = item.title || "New conversation";
    open.title = open.textContent;
    open.addEventListener("click", () => openConversation(item.id));
    const remove = document.createElement("button");
    remove.className = "history-delete";
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Delete ${item.title || "conversation"}`);
    remove.addEventListener("click", () => deleteConversation(item.id));
    row.append(open, remove);
    historyList.append(row);
  });
}

async function loadHistory() {
  if (supabaseEnabled && !isAuthenticated) {
    historySync.textContent = "Sign in";
    lastCloudHistory = [];
    renderHistory([]);
    return;
  }
  if (!supabaseEnabled) {
    historySync.textContent = "This device";
    localHistory = readLocalHistory();
    renderHistory(localHistory);
    return;
  }
  historySync.textContent = "Syncing…";
  try {
    const response = await fetch("/api/conversations");
    const result = await response.json();
    if (response.status === 401) {
      isAuthenticated = false;
      accountEmail.textContent = "Signed out";
      accountAvatar.textContent = "G";
      accountButton.textContent = "Sign in";
      updateSendState();
      openAuthDialog(true);
      historySync.textContent = "Sign in";
      lastCloudHistory = [];
      renderHistory([]);
      return;
    }
    if (!response.ok) throw new Error(result.error || "History is unavailable.");
    lastCloudHistory = result.conversations || [];
    historySync.textContent = "Synced";
    renderHistory(lastCloudHistory);
  } catch (error) {
    historySync.textContent = "Sync error";
    renderHistory([]);
    connectionLabel.textContent = error.message;
  }
}

function setConversationView(items) {
  messages.replaceChildren();
  currentMessages = items.map((item) => ({
    role: item.role,
    content: item.content,
    sources: item.sources || [],
  }));
  welcome.hidden = currentMessages.length > 0;
  messages.classList.toggle("visible", currentMessages.length > 0);
  currentMessages.forEach((item) => appendMessage(item.role, item.content, item.sources));
}

function openConversation(id) {
  if (isBusy) return;
  currentConversationId = id;
  if (!supabaseEnabled) {
    const conversation = localHistory.find((item) => item.id === id);
    if (!conversation) return;
    providerSelect.value = conversation.provider || "ollama";
    updateModelOptions(conversation.model);
    setConversationView(conversation.messages || []);
    renderHistory(localHistory);
    closeMobileHistory();
    return;
  }
  fetch(`/api/conversations/${encodeURIComponent(id)}`)
    .then(async (response) => {
      const result = await response.json();
      if (response.status === 401) {
        await setAuthenticated(false);
        throw new Error("Please sign in to load cloud history.");
      }
      if (!response.ok) throw new Error(result.error || "Could not load that conversation.");
      providerSelect.value = result.conversation.provider;
      updateModelOptions(result.conversation.model);
      setConversationView(result.messages || []);
      renderHistoryFromLastLoad();
      closeMobileHistory();
    })
    .catch((error) => {
      if (error.message !== "Please sign in to load cloud history.") {
        appendMessage("assistant", error.message);
      }
    });
}

let lastCloudHistory = [];

function renderHistoryFromLastLoad() {
  renderHistory(lastCloudHistory);
}

async function deleteConversation(id) {
  if (!window.confirm("Delete this conversation?")) return;
  if (supabaseEnabled && isAuthenticated) {
    try {
      const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not delete the conversation.");
    } catch (error) {
      connectionLabel.textContent = error.message;
      return;
    }
  } else {
    localHistory = localHistory.filter((item) => item.id !== id);
    saveLocalHistory();
  }
  if (currentConversationId === id) startNewChat(false);
  await loadHistory();
}

function saveCurrentLocally() {
  const conversation = {
    id: currentConversationId,
    title: currentMessages.find((item) => item.role === "user")?.content.slice(0, 72) || "New conversation",
    provider: providerSelect.value,
    model: modelSelect.value,
    updated_at: new Date().toISOString(),
    messages: currentMessages,
  };
  localHistory = [conversation, ...localHistory.filter((item) => item.id !== currentConversationId)].slice(0, 50);
  saveLocalHistory();
  renderHistory(localHistory);
}

function setBusy(busy) {
  isBusy = busy;
  input.disabled = busy;
  providerSelect.disabled = busy || providerSelect.options.length < 2;
  modelSelect.disabled = busy || !modelSelect.value;
  updateSendState();
}

function resizeInput() {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
}

async function sendMessage(text = input.value) {
  const message = text.trim();
  if (!message || isBusy || !modelSelect.value || (authRequired && !isAuthenticated)) return;

  welcome.hidden = true;
  messages.classList.add("visible");
  appendMessage("user", message);
  input.value = "";
  resizeInput();
  setBusy(true);

  const pending = document.createElement("article");
  pending.className = "message assistant";
  pending.setAttribute("aria-label", "MARK is thinking");
  const avatar = document.createElement("span");
  avatar.className = "message-avatar";
  avatar.textContent = "M";
  const indicator = document.createElement("div");
  indicator.className = "typing-indicator";
  indicator.innerHTML = "<span></span><span></span><span></span>";
  pending.append(avatar, indicator);
  messages.append(pending);
  messages.scrollIntoView({ block: "end", behavior: "smooth" });

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message,
        provider: providerSelect.value,
        model: modelSelect.value,
        web_search: webSearchToggle.checked,
        conversation_id: currentConversationId,
        history: currentMessages.slice(-20).map(({ role, content }) => ({ role, content })),
      }),
    });
    const data = await response.json();
    pending.remove();
    if (response.status === 401) {
      await setAuthenticated(false);
      throw new Error("Sign in to use this workspace.");
    }
    if (!response.ok) throw new Error(data.error || "MARK could not complete that request.");
    currentConversationId = data.conversation_id || currentConversationId;
    const assistantMessage = { role: "assistant", content: data.reply, sources: data.sources || [] };
    currentMessages.push({ role: "user", content: message, sources: [] }, assistantMessage);
    appendMessage("assistant", data.reply, data.sources || []);

    if (supabaseEnabled) {
      if (!data.history_saved) {
        setVoiceStatus("Reply received, but cloud history could not be saved.");
      }
      await loadHistory();
    } else {
      saveCurrentLocally();
    }
  } catch (error) {
    pending.remove();
    appendMessage("assistant", error.message || "Could not reach MARK.");
  } finally {
    setBusy(false);
    input.focus();
  }
}

function setAuthMode(signup) {
  isSignup = signup;
  authTitle.textContent = signup ? "Create your account" : "Welcome back";
  authCopy.textContent = signup
    ? "Create an account to keep your conversation history private and synced."
    : "Sign in to sync your chat history across devices.";
  authSubmit.textContent = signup ? "Create account" : "Sign in";
  authPassword.autocomplete = signup ? "new-password" : "current-password";
  authSwitch.firstChild.textContent = signup ? "Already have an account? " : "New to MARK? ";
  authModeToggle.textContent = signup ? "Sign in" : "Create an account";
  authError.textContent = "";
}

function openAuthDialog(required = false) {
  authClose.hidden = required;
  setAuthMode(false);
  if (!authDialog.open) authDialog.showModal();
}

async function setAuthenticated(authenticated, email = "") {
  isAuthenticated = authenticated;
  accountEmail.textContent = authenticated ? email : supabaseEnabled ? "Signed out" : "Local guest";
  accountAvatar.textContent = authenticated && email ? email[0].toUpperCase() : "G";
  accountButton.textContent = supabaseEnabled ? (authenticated ? "Sign out" : "Sign in") : "Local";
  accountButton.disabled = !supabaseEnabled;
  updateSendState();
  if (supabaseEnabled && !authenticated) openAuthDialog(true);
  else if (authDialog.open) authDialog.close();
  await loadHistory();
}

async function initializeAuth() {
  try {
    const configResponse = await fetch("/api/config");
    const config = await configResponse.json();
    if (!configResponse.ok) throw new Error(config.error || "Could not load application configuration.");
    supabaseEnabled = config.supabase_enabled;
    authRequired = config.auth_required;
    if (!supabaseEnabled) {
      if (authRequired) {
        isAuthenticated = false;
        accountButton.disabled = true;
        authError.textContent = "Configure Supabase URL and anon key before deploying.";
        openAuthDialog(true);
        updateSendState();
        return;
      }
      await setAuthenticated(true, "Local guest");
      return;
    }
    const response = await fetch("/api/auth/session");
    const session = await response.json();
    if (!response.ok) throw new Error(session.error || "Could not verify account session.");
    await setAuthenticated(session.authenticated, session.email || "");
  } catch (error) {
    authError.textContent = error.message;
    historySync.textContent = "Setup needed";
    isAuthenticated = false;
    updateSendState();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage();
});

input.addEventListener("input", () => {
  resizeInput();
  updateSendState();
});

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    if (!sendButton.disabled) sendMessage();
  }
});

document.querySelectorAll(".suggestion").forEach((button) => {
  button.addEventListener("click", () => sendMessage(button.dataset.prompt || ""));
});

function startNewChat(focus = true) {
  if (isBusy) return;
  stopSpeech();
  currentConversationId = crypto.randomUUID();
  currentMessages = [];
  messages.replaceChildren();
  messages.classList.remove("visible");
  welcome.hidden = false;
  input.value = "";
  resizeInput();
  renderHistory(supabaseEnabled ? lastCloudHistory : localHistory);
  updateSendState();
  if (focus) input.focus();
}

newChatButton.addEventListener("click", async () => {
  try {
    const response = await fetch("/api/reset", { method: "POST" });
    if (!response.ok) throw new Error("Could not start a new conversation.");
    startNewChat();
    closeMobileHistory();
  } catch (error) {
    appendMessage("assistant", error.message);
  }
});

refreshButton.addEventListener("click", refreshStatus);
providerSelect.addEventListener("change", () => updateModelOptions());
listenButton.addEventListener("click", () => {
  if (!speechRecognition) {
    setVoiceStatus("Voice input is not supported in this browser.");
    return;
  }
  if (isListening) {
    speechRecognition.stop();
    setVoiceStatus("Stopped listening.");
    return;
  }
  try {
    stopSpeech();
    speechRecognition.start();
  } catch (error) {
    setVoiceStatus(error.name === "InvalidStateError"
      ? "Speech recognition is already starting. Please wait."
      : "Could not start the microphone. Check browser permissions.");
  }
});

authModeToggle.addEventListener("click", () => setAuthMode(!isSignup));
authClose.addEventListener("click", () => authDialog.close());
accountButton.addEventListener("click", async () => {
  if (!supabaseEnabled) return;
  if (!isAuthenticated) {
    openAuthDialog();
    return;
  }
  await fetch("/api/auth/signout", { method: "POST" });
  await setAuthenticated(false);
});

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  authSubmit.disabled = true;
  authError.textContent = "";
  try {
    const response = await fetch(`/api/auth/${isSignup ? "signup" : "signin"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: authEmail.value.trim(), password: authPassword.value }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Authentication failed.");
    if (!result.authenticated) {
      authError.textContent = "Check your email to confirm your account, then sign in.";
      setAuthMode(false);
      return;
    }
    authPassword.value = "";
    await setAuthenticated(true, result.email || authEmail.value.trim());
  } catch (error) {
    authError.textContent = error.message;
  } finally {
    authSubmit.disabled = false;
  }
});

function closeMobileHistory() {
  sidebar.classList.remove("mobile-open");
  sidebarBackdrop.classList.remove("visible");
}

historyToggle.addEventListener("click", () => {
  sidebar.classList.add("mobile-open");
  sidebarBackdrop.classList.add("visible");
});
sidebarBackdrop.addEventListener("click", closeMobileHistory);
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    newChatButton.click();
  }
  if (event.key === "Escape") closeMobileHistory();
});

async function initializeApp() {
  await refreshStatus();
  await initializeAuth();
}

initializeApp();
