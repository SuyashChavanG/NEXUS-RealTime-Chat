/* ===========================
   NEXUS CHAT — CLIENT LOGIC
   =========================== */

let ws = null;
let myUsername = "";
let myColor = "";
let myRoom = "";
let typingTimer = null;
let isTyping = false;
let typingUsers = {};
let lastAuthor = null;
let reconnectAttempts = 0;
let maxReconnect = 5;
let serverUrl = "wss://nexus-realtime-chat.onrender.com/ws";

/* ===========================
   LOGIN
   =========================== */
function setRoom(name) {
  document.getElementById("room-input").value = name;
}

function joinChat() {
  const username = document.getElementById("username-input").value.trim();
  const room = document.getElementById("room-input").value.trim() || "General";
 serverUrl = document.getElementById("server-input").value.trim() || "wss://nexus-realtime-chat.onrender.com/ws";
  const errorEl = document.getElementById("login-error");

  if (!username) {
    showLoginError("Please enter a username.");
    return;
  }
  if (username.length < 2) {
    showLoginError("Username must be at least 2 characters.");
    return;
  }

  const btn = document.getElementById("join-btn");
  btn.classList.add("loading");
  btn.querySelector("span").textContent = "Connecting...";
  errorEl.textContent = "";

  myUsername = username;
  myRoom = room;

  connectWebSocket(() => {
    sendJSON({ type: "join", username: myUsername, room: myRoom });
  });
}

function showLoginError(msg) {
  document.getElementById("login-error").textContent = msg;
  document.getElementById("join-btn").classList.remove("loading");
  document.getElementById("join-btn").querySelector("span").textContent = "Connect";
}

/* ===========================
   WEBSOCKET
   =========================== */
function connectWebSocket(onOpenCallback) {
  try {
    ws = new WebSocket(serverUrl);
  } catch (e) {
    showLoginError("Invalid WebSocket URL.");
    return;
  }

  ws.onopen = () => {
    reconnectAttempts = 0;
    if (onOpenCallback) onOpenCallback();
  };

  ws.onclose = () => {
    setConnectionStatus(false);
    if (document.getElementById("chat-screen").classList.contains("active")) {
      attemptReconnect();
    } else {
      showLoginError("Could not connect. Is the server running?");
    }
  };

  ws.onerror = () => {
    if (!document.getElementById("chat-screen").classList.contains("active")) {
      showLoginError("Connection failed. Make sure the Python server is running.");
    }
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      handleServerMessage(msg);
    } catch (e) {
      console.error("Bad message:", e);
    }
  };
}

function attemptReconnect() {
  if (reconnectAttempts >= maxReconnect) {
    setConnectionStatus(false);
    addSystemMessage("Connection lost. Please refresh the page.");
    return;
  }
  reconnectAttempts++;
  const delay = Math.min(1000 * reconnectAttempts, 5000);
  setConnectionStatus(false);
  setTimeout(() => {
    connectWebSocket(() => {
      sendJSON({ type: "join", username: myUsername, room: myRoom });
    });
  }, delay);
}

function sendJSON(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
  }
}

/* ===========================
   MESSAGE HANDLER
   =========================== */
function handleServerMessage(msg) {
  switch (msg.type) {

    case "joined":
      myColor = msg.color;
      myRoom = msg.room;
      showChatScreen();
      setConnectionStatus(true);
      break;

    case "history":
      clearMessages();
      if (msg.messages && msg.messages.length > 0) {
        msg.messages.forEach(m => {
          if (m.type === "message") renderChatMessage(m);
          else if (m.type === "system") addSystemMessage(m.text, m.time);
        });
      }
      scrollToBottom();
      break;

    case "message":
      renderChatMessage(msg);
      scrollToBottom();
      break;

    case "system":
      addSystemMessage(msg.text, msg.time);
      scrollToBottom();
      break;

    case "typing":
      handleTypingIndicator(msg.username, msg.is_typing);
      break;

    case "user_list":
      renderUserList(msg.users);
      break;
  }
}

/* ===========================
   SCREEN MANAGEMENT
   =========================== */
function showChatScreen() {
  document.getElementById("login-screen").classList.remove("active");
  document.getElementById("chat-screen").classList.add("active");
  document.getElementById("chat-screen").style.display = "flex";

  document.getElementById("chat-room-title").textContent = myRoom;
  document.getElementById("current-room-display").textContent = myRoom;
  document.getElementById("welcome-room-name").textContent = "#" + myRoom;
  document.getElementById("my-username-display").textContent = myUsername;

  const avatar = document.getElementById("my-avatar");
  avatar.textContent = myUsername.charAt(0).toUpperCase();
  avatar.style.background = myColor;

  const badge = document.getElementById("my-badge");
  badge.style.borderLeft = `3px solid ${myColor}`;

  document.getElementById("msg-input").focus();
}

function leaveChat() {
  if (ws) ws.close();
  location.reload();
}

function toggleSidebar() {
  document.querySelector(".sidebar").classList.toggle("collapsed");
}

/* ===========================
   RENDER MESSAGES
   =========================== */
function clearMessages() {
  const area = document.getElementById("messages-area");
  area.innerHTML = "";
  lastAuthor = null;
}

function renderChatMessage(msg) {
  const area = document.getElementById("messages-area");
  const isOwn = msg.username === myUsername;
  const newGroup = lastAuthor !== msg.username;

  const row = document.createElement("div");
  row.className = "msg-row" + (isOwn ? " own" : "") + (newGroup ? " new-group" : "");

  if (newGroup) {
    const meta = document.createElement("div");
    meta.className = "msg-meta";

    const author = document.createElement("span");
    author.className = "msg-author";
    author.style.color = msg.color || "#e8eaf0";
    author.textContent = msg.username;

    const time = document.createElement("span");
    time.className = "msg-time";
    time.textContent = msg.time || "";

    meta.appendChild(author);
    meta.appendChild(time);
    row.appendChild(meta);
  }

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble";
  bubble.textContent = msg.text;
  row.appendChild(bubble);

  area.appendChild(row);
  lastAuthor = msg.username;
}

function addSystemMessage(text, time) {
  const area = document.getElementById("messages-area");
  const el = document.createElement("div");
  el.className = "msg-system";
  el.textContent = time ? `${text}  ·  ${time}` : text;
  area.appendChild(el);
  lastAuthor = null;
}

function scrollToBottom() {
  const area = document.getElementById("messages-area");
  requestAnimationFrame(() => {
    area.scrollTop = area.scrollHeight;
  });
}

/* ===========================
   USER LIST
   =========================== */
function renderUserList(users) {
  const list = document.getElementById("user-list");
  const countEl = document.getElementById("online-count");
  list.innerHTML = "";
  countEl.textContent = users.length;

  users.forEach(u => {
    const li = document.createElement("li");
    li.className = "user-item" + (u.username === myUsername ? " is-me" : "");

    const dot = document.createElement("div");
    dot.className = "user-dot";
    dot.style.background = u.color;

    const name = document.createElement("span");
    name.textContent = u.username + (u.username === myUsername ? " (you)" : "");

    li.appendChild(dot);
    li.appendChild(name);
    list.appendChild(li);
  });
}

/* ===========================
   SEND MESSAGE
   =========================== */
function sendMessage() {
  const input = document.getElementById("msg-input");
  const text = input.value.trim();
  if (!text) return;

  sendJSON({ type: "message", text });
  input.value = "";
  input.style.height = "";
  stopTyping();
}

function handleKey(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

function handleInput(el) {
  // Auto-grow textarea
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 120) + "px";

  // Typing indicator
  if (!isTyping) {
    isTyping = true;
    sendJSON({ type: "typing", is_typing: true });
  }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(stopTyping, 2000);
}

function stopTyping() {
  if (isTyping) {
    isTyping = false;
    sendJSON({ type: "typing", is_typing: false });
  }
  clearTimeout(typingTimer);
}

/* ===========================
   TYPING INDICATOR
   =========================== */
function handleTypingIndicator(username, typing) {
  if (typing) {
    typingUsers[username] = true;
  } else {
    delete typingUsers[username];
  }
  renderTypingBar();
}

function renderTypingBar() {
  const bar = document.getElementById("typing-bar");
  const names = Object.keys(typingUsers);

  if (names.length === 0) {
    bar.textContent = "";
    bar.classList.remove("has-typers");
    return;
  }

  bar.classList.add("has-typers");
  if (names.length === 1) {
    bar.textContent = `${names[0]} is typing`;
  } else if (names.length === 2) {
    bar.textContent = `${names[0]} and ${names[1]} are typing`;
  } else {
    bar.textContent = `${names[0]}, ${names[1]} and others are typing`;
  }
}

/* ===========================
   CONNECTION STATUS
   =========================== */
function setConnectionStatus(connected) {
  const indicator = document.getElementById("conn-indicator");
  const text = document.getElementById("conn-text");
  const dot = document.querySelector(".status-dot");

  if (connected) {
    indicator.classList.remove("disconnected");
    text.textContent = "Connected";
    if (dot) { dot.classList.add("connected"); dot.classList.remove("disconnected"); }
  } else {
    indicator.classList.add("disconnected");
    text.textContent = "Reconnecting...";
    if (dot) { dot.classList.remove("connected"); dot.classList.add("disconnected"); }
  }
}

/* ===========================
   KEYBOARD SHORTCUTS
   =========================== */
document.addEventListener("keydown", (e) => {
  // Enter on login screen
  if (document.getElementById("login-screen").classList.contains("active")) {
    if (e.key === "Enter") joinChat();
  }
});

// Focus input on any key in chat
document.addEventListener("keypress", (e) => {
  if (document.getElementById("chat-screen").classList.contains("active")) {
    const input = document.getElementById("msg-input");
    if (document.activeElement !== input && e.key.length === 1) {
      input.focus();
    }
  }
});
