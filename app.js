/* ==================================================
   FREEDOM CAMERA CHECKOUT SYSTEM
   app.js — v3.4.0
================================================== */

/* =========================
   SAFE TEXT HELPER
   Anything typed by a person that gets placed into
   innerHTML goes through esc() first.
========================= */

const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));

/* =========================
   GLOBAL STATE
========================= */

let isAdminMode        = false;
let activeCameraIndex  = null;
let scannedUser        = null;
let loggedInAdmin      = null;
let activeTab          = "cameras";

let editingCameraIndex  = null;
let deletingCameraIndex = null;
let denyingRequestIndex = null;

let editingStaffId  = null;
let deletingStaffId = null;

let pendingStaffId  = null;
let cameraImageData = "";

// checkout flow state
let checkoutAction = null;   // "in" or "out"
let selectedSdCard = null;   // "SD Card 1" etc.
let selectedEvent  = null;   // "VBS", "Sunday Sing", etc.
let activeSdIndex  = null;   // set when the item being checked out is an SD card

// swap flow state
let swapFromUser   = null;   // person handing the item over
let swapToUser     = null;   // person receiving it
let scanPurpose    = "item"; // "admin" | "item" | "swap"

// sign-in tickets — the server hands these out after it checks an ID
let adminTicket = null;      // set while an admin is logged in
let userTicket  = null;      // set after anyone enters a valid ID
let saveWaiting = false;     // a change is waiting for someone to sign in

// log files (Logs tab)
let logView     = null;                              // null = the list of files; otherwise { id, title, logs }
let archiveInfo = { weeks: [], currentSince: 0 };    // weekly files saved by the server
let pendingWeek = new URLSearchParams(location.search).get("week");   // set when a notification was tapped

/* =========================
   STORAGE KEYS
========================= */

const LS = {
  CAMERAS       : "cc_cameras",
  USERS         : "cc_users",
  LOGS          : "cc_logs",
  REQUESTS      : "cc_requests",
  LAST_REPORT   : "cc_last_report",
  EVENTS        : "cc_events",
  SDCARDS       : "cc_sdcards"
};

/* =========================
   DEFAULT DATA
========================= */

const defaultCameras = [
  { name:"Nikon D610",           status:"in", user:"Available", image:"images/cameras/nikon_d610.png",         disabled:false, takeHome:false, requestsAllowed:true },
  { name:"Nikon Z6 II",          status:"in", user:"Available", image:"images/cameras/nikon_z6ii.png",          disabled:false, takeHome:false, requestsAllowed:true },
  { name:"Nikon Z6 II Big Lens", status:"in", user:"Available", image:"images/cameras/nikon_z6ii_big_lens.png", disabled:false, takeHome:false, requestsAllowed:true },
  { name:"Sony A7",              status:"in", user:"Available", image:"images/cameras/sony_a7.png",             disabled:false, takeHome:false, requestsAllowed:true },
  { name:"Canon Backup",         status:"in", user:"Available", image:"images/cameras/no_camera.png",           disabled:false, takeHome:false, requestsAllowed:true },
  { name:"Spare Camera",         status:"in", user:"Available", image:"images/cameras/no_camera.png",           disabled:false, takeHome:false, requestsAllowed:true },
  { name:"Personal Camera",      status:"in", user:"Available", image:"images/cameras/no_camera.png",           disabled:false, takeHome:false, requestsAllowed:true }
];

// The staff list (names + ID codes) lives on the SERVER only.
// These stay empty until an admin logs in.
const users  = {};
const admins = [];

const roles = {
  "Josh Wepking" : "Lead Developer"
};

/* =========================
   LOAD STORAGE
   (starting values only — the server copy
   replaces these as soon as the app boots)
========================= */

const cameras =
  JSON.parse(localStorage.getItem(LS.CAMERAS)) || structuredClone(defaultCameras);

let logs =
  JSON.parse(localStorage.getItem(LS.LOGS)) || [];

let requests =
  JSON.parse(localStorage.getItem(LS.REQUESTS)) || [];

// events list — admins manage these, users pick from them
let events =
  JSON.parse(localStorage.getItem(LS.EVENTS)) || [
    "VBS",
    "Sunday Service",
    "Sunday Sing",
    "Youth Group",
    "Special Event"
  ];

// SD cards — checked out separately from cameras
const defaultSdCards = ["SD Card 1","SD Card 2","SD Card 3","SD Card 4","SD Card 5","Personal"]
  .map(name => ({ name, status:"in", user:"Available", event:null }));

const sdCards =
  JSON.parse(localStorage.getItem(LS.SDCARDS)) || structuredClone(defaultSdCards);

/* =========================
   SAVE HELPERS
   Every save goes to the server.
========================= */

function saveSdCards()  { queueSave(); }
function saveCameras()  { queueSave(); }
async function saveUsers(){
  if(!adminTicket) return;
  try{
    const res = await fetch("/api/staff", {
      method  : "PUT",
      headers : { "Content-Type":"application/json", "X-Ticket": adminTicket },
      body    : JSON.stringify({ users, admins })
    });
    if(res.status === 401){ sessionExpired(); return; }
    if(!res.ok){
      const j = await res.json().catch(() => ({}));
      showToast(j.error || "Couldn't save the staff list.");
    }
  } catch(err){
    showToast("Can't reach the server. Staff change not saved.");
  }
}
function saveLogs()     { queueSave(); }
function saveRequests() { queueSave(); }
function saveEvents()   { queueSave(); }

/* ==================================================
   SERVER SYNC
   One shared copy of the data lives on the server.
================================================== */

let serverRev   = 0;
let saving      = false;
let saveAgain   = false;
let saveTimer   = null;

function snapshot(){
  return { cameras, logs, requests, events, sdCards };
}

function applyServerState(s){
  serverRev = s.rev;
  const d = s.data;
  if(!d) return;

  cameras.splice(0, cameras.length, ...(d.cameras || []));
  sdCards.splice(0, sdCards.length, ...(d.sdCards || []));

  logs     = d.logs     || [];
  requests = d.requests || [];
  events   = d.events   || events;
}

function queueSave(){
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; pushState(); }, 150);
}

async function pushState(){
  if(saving){ saveAgain = true; return; }

  const ticket = adminTicket || userTicket;
  if(!ticket){ saveWaiting = true; return; }   // nobody has entered an ID yet — save once they do

  saving = true;

  try{
    const res = await fetch("/api/state", {
      method  : "PUT",
      headers : { "Content-Type":"application/json", "X-Ticket": ticket },
      body    : JSON.stringify({ baseRev: serverRev, data: snapshot() })
    });

    if(res.status === 409){
      // someone else saved first — show their version, ask to retry
      applyServerState(await res.json());
      saveAgain = false;
      render();
      showToast("Someone else just made a change. Please try again.");
    } else if(res.status === 401){
      saveAgain = false;
      sessionExpired();
    } else if(res.ok){
      serverRev = (await res.json()).rev;
    } else {
      throw new Error("HTTP " + res.status);
    }
  } catch(err){
    console.error("Save failed:", err);
    showToast("Can't reach the server. Change not saved.");
  }

  saving = false;
  if(saveAgain){ saveAgain = false; pushState(); }
}

// check for changes from other devices every 5 seconds.
// Only asks for the tiny revision number first, and downloads
// the full data only when something actually changed.
async function pollServer(){
  if(saving || saveTimer) return;
  if(document.querySelector(".modal:not(.hidden)")) return;      // mid-checkout
  if(document.querySelector(".camera-card.dragging")) return;    // mid-drag
  const tag = document.activeElement?.tagName;
  if(tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

  try{
    const r = await fetch("/api/rev", { cache:"no-cache" });
    if(!r.ok) return;
    const { rev } = await r.json();
    if(rev === serverRev) return;          // nothing new

    const res = await fetch("/api/state", { cache:"no-cache" });
    if(!res.ok) return;
    const s = await res.json();
    if(s.data){
      applyServerState(s);
      render();
    }
  } catch(err){ /* offline, try again next time */ }
}

/* =========================
   LOGGING
========================= */

function addLog(action, detail, meta){
  const displayName = loggedInAdmin
    ? (roles[loggedInAdmin]
        ? `${loggedInAdmin} (${roles[loggedInAdmin]})`
        : loggedInAdmin)
    : "System";

  const entry = {
    ts    : Date.now(),
    time  : new Date().toLocaleString(),
    action,
    detail,
    admin : displayName
  };
  if(meta) entry.meta = meta;      // used for notifications
  logs.unshift(entry);
  if(logs.length > 2000) logs.length = 2000;
  saveLogs();
}

/* =========================
   DOM REFERENCES
========================= */

const grid        = document.getElementById("cameraGrid");
const adminToggle = document.getElementById("adminToggle");
const adminTabs   = document.getElementById("adminTabs");
const tabIcons    = adminTabs.querySelectorAll("img");

const cameraToolbar = document.getElementById("cameraToolbar");
const logFilters    = document.getElementById("logFilters");
const staffToolbar  = document.getElementById("staffToolbar");

// scan modal
const scanModal      = document.getElementById("scanModal");
const scanInput      = document.getElementById("scanInput");
const scanCameraName = document.getElementById("scanCameraName");
const scanTitle      = document.getElementById("scanTitle");
const scanConfirmBtn = document.getElementById("scanConfirmBtn");
const scanCancelBtn  = document.getElementById("scanCancelBtn");

// check in/out choice modal
const choiceModal   = document.getElementById("choiceModal");
const choiceTitle   = document.getElementById("choiceTitle");
const choiceCheckIn = document.getElementById("choiceCheckIn");
const choiceCheckOut= document.getElementById("choiceCheckOut");
const choiceSwap    = document.getElementById("choiceSwap");
const choiceCancel  = document.getElementById("choiceCancel");

// SD card modal
const sdModal       = document.getElementById("sdModal");
const sdCancelBtn   = document.getElementById("sdCancelBtn");

// confirm checkout modal
const confirmModal  = document.getElementById("confirmModal");
const confirmImage  = document.getElementById("confirmImage");
const confirmCamera = document.getElementById("confirmCamera");
const confirmUser   = document.getElementById("confirmUser");
const confirmYes    = document.getElementById("confirmYes");
const confirmNo     = document.getElementById("confirmNo");
const takeHomeBtn   = document.getElementById("takeHomeBtn");

// take-home reason modal
const takeHomeModal       = document.getElementById("takeHomeModal");
const takeHomeReasonInput = document.getElementById("takeHomeReasonInput");
const takeHomeSubmitBtn   = document.getElementById("takeHomeSubmitBtn");
const takeHomeCancelBtn   = document.getElementById("takeHomeCancelBtn");

// event modal
const eventModal       = document.getElementById("eventModal");
const eventSelect      = document.getElementById("eventSelect");
const eventCustomInput = document.getElementById("eventCustomInput");
const eventSubmitBtn   = document.getElementById("eventSubmitBtn");
const eventCancelBtn   = document.getElementById("eventCancelBtn");

// deny reason modal
const denyModal       = document.getElementById("denyModal");
const denyReasonInput = document.getElementById("denyReasonInput");
const denySubmitBtn   = document.getElementById("denySubmitBtn");
const denyCancelBtn   = document.getElementById("denyCancelBtn");

// error modal
const errorModal = document.getElementById("errorModal");
const errorOk    = document.getElementById("errorOk");

// camera modal
const cameraModal         = document.getElementById("cameraModal");
const cameraModalTitle    = document.getElementById("cameraModalTitle");
const cameraNameInput     = document.getElementById("cameraNameInput");
const cameraFileInput     = document.getElementById("cameraFileInput");
const imagePreview        = document.getElementById("imagePreview");
const imageDropZone       = document.getElementById("imageDropZone");
const cameraTakeHome      = document.getElementById("cameraTakeHome");
const cameraAllowRequests = document.getElementById("cameraAllowRequests");
const saveCameraBtn       = document.getElementById("saveCameraBtn");
const cancelCameraBtn     = document.getElementById("cancelCameraBtn");

// delete camera modal
const deleteCameraModal   = document.getElementById("deleteCameraModal");
const confirmDeleteCamera = document.getElementById("confirmDeleteCamera");
const cancelDeleteCamera  = document.getElementById("cancelDeleteCamera");

// staff modals
const staffEditModal   = document.getElementById("staffEditModal");
const staffModalTitle  = document.getElementById("staffModalTitle");
const staffNameInput   = document.getElementById("staffNameInput");
const staffAdminToggle = document.getElementById("staffAdminToggle");
const saveStaffBtn     = document.getElementById("saveStaffBtn");
const cancelStaffBtn   = document.getElementById("cancelStaffBtn");

const deleteStaffModal   = document.getElementById("deleteStaffModal");
const deleteStaffName    = document.getElementById("deleteStaffName");
const confirmDeleteStaff = document.getElementById("confirmDeleteStaff");
const cancelDeleteStaff  = document.getElementById("cancelDeleteStaff");

const staffConfirmModal  = document.getElementById("staffConfirmModal");
const staffConfirmName   = document.getElementById("staffConfirmName");
const staffConfirmId     = document.getElementById("staffConfirmId");
const staffConfirmYes    = document.getElementById("staffConfirmYes");
const staffConfirmCancel = document.getElementById("staffConfirmCancel");

/* =========================
   UTILITIES
========================= */

function generateID(){
  let id;
  do {
    id = Math.floor(100000 + Math.random() * 900000).toString();
  } while(users[id]);
  return id;
}

function updateAdminGlow(){
  document.body.classList.toggle("admin-active", isAdminMode);
  const logo = document.getElementById("freedomLogo");
  if(logo) logo.title = isAdminMode ? "Settings" : "";
}

function showModal(el) { el.classList.remove("hidden"); }
function hideModal(el) { el.classList.add("hidden");    }

function getRequestForCamera(cameraIndex){
  return requests.find(r => r.cameraIndex === cameraIndex) || null;
}

/* ==================================================
   SD CARD <-> CAMERA LINKING + FLOW RESET
================================================== */

function findSd(name){
  return sdCards.find(s => s.name === name) || null;
}

// can this person pick this SD card right now?
function sdAvailableFor(name, user){
  const sd = findSd(name);
  if(!sd) return true;                    // not tracked in the SD tab
  if(name === "Personal") return true;    // personal cards aren't exclusive
  return sd.status === "in" || sd.user === user;
}

// mark an SD card as out (shows up in the SD Cards tab)
function markSdOut(name, user, event){
  const sd = findSd(name);
  if(!sd) return;
  sd.status = "out";
  sd.user   = user;
  sd.event  = event || null;
  saveSdCards();
}

// give back the SD card that went out with a camera
// (call BEFORE changing cam.user)
function releaseSdForCamera(cam){
  if(!cam.sdCard) return;
  const sd = findSd(cam.sdCard);
  if(sd && sd.status === "out" && sd.user === cam.user){
    sd.status = "in";
    sd.user   = "Available";
    sd.event  = null;
    saveSdCards();
  }
  cam.sdCard = null;
}

// clear everything about the checkout / swap in progress
function resetFlow(){
  activeCameraIndex = null; activeSdIndex = null;
  scannedUser       = null;
  checkoutAction    = null;
  selectedSdCard    = null;
  selectedEvent     = null;
  swapFromUser      = null;
  swapToUser        = null;
}

/* ==================================================
   SPLASH SCREEN
================================================== */

const splashEl = document.getElementById("splashScreen");
let splashParts = null;

// adds a progress bar + status line to the splash screen
function splashInit(){
  if(!splashEl || splashParts) return;

  const dots = document.getElementById("splashDots");
  if(dots) dots.style.display = "none";      // the dots were only decoration

  const wrap = document.createElement("div");
  wrap.style.cssText = "width:min(260px,70vw);display:flex;flex-direction:column;align-items:center;gap:12px;margin-top:4px;";
  wrap.innerHTML = `
    <div style="width:100%;height:6px;border-radius:999px;background:rgba(255,255,255,.18);overflow:hidden">
      <div class="sp-fill" style="height:100%;width:4%;border-radius:999px;background:#fff;transition:width .35s ease"></div>
    </div>
    <div class="sp-text" style="color:#bbb;font-size:.85rem;min-height:1.3em;text-align:center">Starting...</div>
    <button class="sp-btn" type="button" style="display:none;pointer-events:auto;border:none;border-radius:999px;background:#fff;color:#111;font-weight:700;height:40px;padding:0 22px;cursor:pointer"></button>
  `;
  splashEl.appendChild(wrap);

  splashParts = {
    fill : wrap.querySelector(".sp-fill"),
    text : wrap.querySelector(".sp-text"),
    btn  : wrap.querySelector(".sp-btn")
  };
}

function splashStatus(text, pct){
  if(!splashParts) return;
  splashParts.text.textContent = text;
  splashParts.text.style.color = "";
  if(pct != null) splashParts.fill.style.width = pct + "%";
}

// the server didn't answer: say so, and try again on its own every few seconds
function splashWaitRetry(seconds){
  return new Promise(resolve => {
    if(!splashParts){ setTimeout(resolve, seconds * 1000); return; }

    const { text, btn } = splashParts;
    let left = seconds;

    const done = () => {
      clearInterval(timer);
      btn.style.display = "none";
      btn.onclick = null;
      text.style.color = "";
      resolve();
    };
    const show = () => { text.textContent = `Can't reach the server. Trying again in ${left}...`; };

    text.style.color = "#ff9a9a";
    btn.textContent  = "Try now";
    btn.style.display = "inline-block";
    btn.onclick = done;
    show();

    const timer = setInterval(() => { left--; if(left <= 0) done(); else show(); }, 1000);
  });
}

// something broke while starting: say what, and offer a button
function splashProblem(message, buttonLabel, onClick){
  if(!splashParts) return;
  const { text, btn } = splashParts;
  text.textContent  = message;
  text.style.color  = "#ff9a9a";
  btn.textContent   = buttonLabel;
  btn.style.display = "inline-block";
  btn.onclick       = onClick;
}

// fade the splash away and reveal the app
function finishSplash(){
  const app = document.querySelector(".app");
  if(!splashEl || !app) return;

  splashEl.classList.add("splash-out");
  app.classList.add("app-visible");
  setTimeout(() => splashEl.remove(), 600);
}

function fetchWithTimeout(url, ms, opts){
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { ...(opts || {}), signal: ctrl.signal }).finally(() => clearTimeout(timer));
}

// load the pictures before showing the app, so nothing pops in afterwards
function preloadImages(urls, onProgress, maxMs){
  const list = [...new Set(urls.filter(Boolean))];
  if(!list.length) return Promise.resolve();

  return new Promise(resolve => {
    let done = 0;
    const timer = setTimeout(resolve, maxMs || 7000);     // never wait forever on one picture

    list.forEach(src => {
      const img  = new Image();
      const step = () => {
        done++;
        onProgress(done, list.length);
        if(done === list.length){ clearTimeout(timer); resolve(); }
      };
      img.onload  = step;
      img.onerror = step;
      img.src     = src;
    });
  });
}

/* ==================================================
   MODAL ANIMATION HELPERS
================================================== */

function showModalAnimated(el){
  el.classList.remove("hidden");
  // force reflow so animation triggers
  void el.querySelector(".modal-content")?.offsetWidth;
}

function hideModalAnimated(el, callback){
  const content = el.querySelector(".modal-content");
  if(!content){ hideModal(el); if(callback) callback(); return; }

  content.classList.add("modal-closing");
  setTimeout(() => {
    content.classList.remove("modal-closing");
    el.classList.add("hidden");
    if(callback) callback();
  }, 180);
}

/* ==================================================
   ADMIN LOGIN PULSE
================================================== */

function triggerAdminPulse(){
  const sidebar = document.querySelector(".sidebar");
  if(!sidebar) return;
  sidebar.classList.remove("admin-pulse");
  void sidebar.offsetWidth;
  sidebar.classList.add("admin-pulse");
  setTimeout(() => sidebar.classList.remove("admin-pulse"), 700);
}

/* ==================================================
   TAB ICON BOUNCE
================================================== */

function bounceTabIcon(index){
  const icon = tabIcons[index];
  if(!icon) return;
  icon.classList.remove("tab-icon-bounce");
  void icon.offsetWidth;
  icon.classList.add("tab-icon-bounce");
  setTimeout(() => icon.classList.remove("tab-icon-bounce"), 350);
}

/* ==================================================
   ADMIN TOGGLE SPIN
================================================== */

function spinAdminIcon(){
  adminToggle.classList.remove("admin-spin");
  void adminToggle.offsetWidth;
  adminToggle.classList.add("admin-spin");
  setTimeout(() => adminToggle.classList.remove("admin-spin"), 450);
}

/* ==================================================
   LIVE CLOCK
================================================== */

function startClock(){
  const clockEl = document.getElementById("liveClock");
  if(!clockEl) return;

  function tick(){
    const now = new Date();
    clockEl.textContent = now.toLocaleTimeString([], {
      hour   : "2-digit",
      minute : "2-digit",
      second : "2-digit"
    });
  }

  tick();
  setInterval(tick, 1000);
}

/* ==================================================
   ADMIN TOGGLE
================================================== */

function logoutAdmin(){
  isAdminMode   = false;
  loggedInAdmin = null;
  adminTicket   = null;

  logView     = null;
  archiveInfo = { weeks: [], currentSince: 0 };

  // the staff list leaves this device when the admin logs out
  Object.keys(users).forEach(k => delete users[k]);
  admins.length = 0;

  if(settingsModal) hideModal(settingsModal);

  adminToggle.src = "images/ui/admin_icon_off.png";
  spinAdminIcon();

  activeTab = "cameras";
  refreshTabs();
  updateAdminGlow();
  render();
}

adminToggle.onclick = () => {
  if(isAdminMode){ logoutAdmin(); return; }
  openScanModal("Admin Login");
};

/* ==================================================
   SIGN-IN
   The server checks every ID. This device never
   holds the staff list unless an admin is logged in.
================================================== */

async function identify(id){
  let res;
  try{
    res = await fetch("/api/identify", {
      method  : "POST",
      headers : { "Content-Type":"application/json" },
      body    : JSON.stringify({ id })
    });
  } catch(e){
    const err = new Error("network"); err.code = "network"; throw err;
  }

  if(res.status === 429){ const err = new Error("rate");    err.code = "rate";    throw err; }
  if(!res.ok){            const err = new Error("invalid"); err.code = "invalid"; throw err; }

  const who  = await res.json();
  userTicket = who.ticket;

  if(saveWaiting){ saveWaiting = false; queueSave(); }
  return who;
}

function sessionExpired(){
  userTicket = null;
  if(isAdminMode) logoutAdmin();
  showToast("Session expired — please enter your ID again.");
}

// admins only: pull the staff list from the server
async function loadStaff(){
  if(!adminTicket) return;
  try{
    const res = await fetch("/api/staff", {
      headers : { "X-Ticket": adminTicket },
      cache   : "no-cache"
    });
    if(res.status === 401){ sessionExpired(); return; }
    if(!res.ok) return;

    const d = await res.json();
    Object.keys(users).forEach(k => delete users[k]);
    Object.assign(users, d.users || {});
    admins.splice(0, admins.length, ...(d.admins || []));

    if(activeTab === "staff") renderStaff();
  } catch(err){
    console.warn("Couldn't load the staff list", err);
  }
}

/* ==================================================
   NOTIFICATIONS (web push) + ADMIN SETTINGS
   - admins: click the logo (while in the admin panel)
   - everyone else: a button on the take-home request
================================================== */

const freedomLogo          = document.getElementById("freedomLogo");
const settingsModal        = document.getElementById("settingsModal");
const settingsWho          = document.getElementById("settingsWho");
const settingsDeviceBtn    = document.getElementById("settingsDeviceBtn");
const settingsDeviceStatus = document.getElementById("settingsDeviceStatus");
const settingsCloseBtn     = document.getElementById("settingsCloseBtn");

const prefChecks = [
  ["requests",  document.getElementById("prefRequests")],
  ["checkouts", document.getElementById("prefCheckouts")],
  ["checkins",  document.getElementById("prefCheckins")],
  ["swaps",     document.getElementById("prefSwaps")],
  ["weekly",    document.getElementById("prefWeekly")]
];

const takeHomeNotifyBtn    = document.getElementById("takeHomeNotifyBtn");
const takeHomeNotifyStatus = document.getElementById("takeHomeNotifyStatus");

function pushSupported(){
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function urlBase64ToUint8Array(b64){
  const pad = "=".repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

async function getPushSub(){
  if(!pushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

// MUST be started straight from a button tap (iPhone rule)
async function enablePush(ticket){
  if(!pushSupported()) throw new Error("unsupported");
  if(!ticket)          throw new Error("expired");

  const perm = await Notification.requestPermission();
  if(perm !== "granted") throw new Error("denied");

  const reg = await navigator.serviceWorker.ready;
  const { key } = await (await fetch("/api/push/key")).json();

  let sub = await reg.pushManager.getSubscription();
  if(!sub){
    sub = await reg.pushManager.subscribe({
      userVisibleOnly      : true,
      applicationServerKey : urlBase64ToUint8Array(key)
    });
  }

  const res = await fetch("/api/push/subscribe", {
    method  : "POST",
    headers : { "Content-Type":"application/json", "X-Ticket": ticket },
    body    : JSON.stringify({ subscription: sub.toJSON() })
  });
  if(res.status === 401) throw new Error("expired");
  if(!res.ok)            throw new Error("server");
}

async function disablePush(ticket){
  const sub = await getPushSub();
  if(!sub) return;
  if(ticket){
    await fetch("/api/push/unsubscribe", {
      method  : "POST",
      headers : { "Content-Type":"application/json", "X-Ticket": ticket },
      body    : JSON.stringify({ endpoint: sub.endpoint })
    }).catch(() => {});
  }
  await sub.unsubscribe();
}

function pushErrorText(err){
  const m = err && err.message;
  if(m === "unsupported") return "To get notifications, add this app to your Home Screen first (iPhone: Share, then Add to Home Screen) and open it from there.";
  if(m === "denied")      return "Notifications are blocked for this app. In Chrome, go to Settings, Site settings, Notifications and allow this site, or reinstall the app.";
  if(m === "expired")     return "Your session expired. Enter your ID again.";
  return "Couldn't turn on notifications. Please try again.";
}

/* ---------- admin settings (click the logo) ---------- */

async function refreshDeviceStatus(){
  if(!settingsDeviceBtn) return;

  if(!pushSupported()){
    settingsDeviceStatus.textContent = "This device can't get notifications. On iPhone, add the app to your Home Screen and open it from there.";
    settingsDeviceBtn.style.display  = "none";
    return;
  }

  settingsDeviceBtn.style.display = "";
  let sub = null;
  try{ sub = await getPushSub(); } catch(e){}

  if(Notification.permission === "denied"){
    settingsDeviceStatus.textContent = "Blocked in your phone's settings.";
    settingsDeviceBtn.style.display  = "none";
  } else if(sub && Notification.permission === "granted"){
    settingsDeviceStatus.textContent = "On for this device";
    settingsDeviceBtn.textContent    = "Turn off";
    settingsDeviceBtn.dataset.state  = "on";
  } else {
    settingsDeviceStatus.textContent = "Off on this device";
    settingsDeviceBtn.textContent    = "Turn on";
    settingsDeviceBtn.dataset.state  = "off";
  }
}

async function openSettings(){
  if(!isAdminMode || !settingsModal) return;

  settingsWho.textContent = `Signed in as ${loggedInAdmin}`;
  showModal(settingsModal);
  refreshDeviceStatus();

  try{
    const res = await fetch("/api/push/prefs", {
      headers : { "X-Ticket": adminTicket },
      cache   : "no-cache"
    });
    if(res.status === 401){ sessionExpired(); return; }
    const { prefs } = await res.json();
    prefChecks.forEach(([k, el]) => { if(el) el.checked = !!prefs[k]; });
  } catch(err){
    console.warn("Couldn't load notification settings", err);
  }
}

async function savePrefs(){
  if(!adminTicket) return;
  const prefs = {};
  prefChecks.forEach(([k, el]) => { if(el) prefs[k] = el.checked; });

  try{
    const res = await fetch("/api/push/prefs", {
      method  : "PUT",
      headers : { "Content-Type":"application/json", "X-Ticket": adminTicket },
      body    : JSON.stringify({ prefs })
    });
    if(res.status === 401) sessionExpired();
  } catch(err){
    showToast("Couldn't save. Check your connection.");
  }
}

// the logo only does something inside the admin panel
if(freedomLogo) freedomLogo.onclick = () => { if(isAdminMode) openSettings(); };

prefChecks.forEach(([k, el]) => { if(el) el.addEventListener("change", savePrefs); });

if(settingsCloseBtn) settingsCloseBtn.onclick = () => hideModal(settingsModal);

if(settingsDeviceBtn) settingsDeviceBtn.onclick = async () => {
  const turningOff = settingsDeviceBtn.dataset.state === "on";
  settingsDeviceBtn.disabled = true;
  try{
    if(turningOff) await disablePush(adminTicket);
    else           await enablePush(adminTicket);
  } catch(err){
    showToast(pushErrorText(err));
  }
  settingsDeviceBtn.disabled = false;
  refreshDeviceStatus();
};

/* ---------- everyone else: notify me about my take-home request ---------- */

function resetTakeHomeNotify(){
  if(!takeHomeNotifyBtn) return;
  takeHomeNotifyBtn.disabled       = false;
  takeHomeNotifyBtn.textContent    = "🔔 Notify me when this is decided";
  takeHomeNotifyStatus.textContent = pushSupported()
    ? ""
    : "To get notifications, add this app to your Home Screen first.";
}

if(takeHomeNotifyBtn) takeHomeNotifyBtn.onclick = async () => {
  takeHomeNotifyStatus.textContent = "";
  takeHomeNotifyBtn.disabled = true;
  try{
    await enablePush(userTicket);
    takeHomeNotifyBtn.textContent    = "✓ Notifications are on";
    takeHomeNotifyStatus.textContent = "You'll get a notification when it's approved or denied.";
  } catch(err){
    takeHomeNotifyBtn.disabled       = false;
    takeHomeNotifyStatus.textContent = pushErrorText(err);
  }
};

/* ==================================================
   TAB SWITCHING
================================================== */

// order here MUST match the order of the tab buttons in index.html
const TABS = [
  { name:"cameras", icon:"cameras", adminOnly:false },
  { name:"sdcards", icon:"sdcard",  adminOnly:false },
  { name:"logs",    icon:"logs",    adminOnly:true  },
  { name:"staff",   icon:"staff",   adminOnly:true  }
];

const tabButtons = adminTabs.querySelectorAll(".tab-button");

// show/hide admin-only tabs and light up the active tab's icon
function refreshTabs(){
  TABS.forEach((tab, i) => {
    tabButtons[i].classList.toggle("hidden", tab.adminOnly && !isAdminMode);
    tabIcons[i].src =
      `images/ui/${tab.icon}_icon_${tab.name === activeTab ? "on" : "off"}.png`;
  });
}

function setActiveTab(index, name){
  activeTab = name;
  refreshTabs();
  bounceTabIcon(index);
  render();
  if(name === "staff") loadStaff();
  if(name === "logs"){ logView = null; render(); loadArchives(); }
}

tabIcons.forEach((icon, i) => {
  icon.onclick = () => setActiveTab(i, TABS[i].name);
});

/* ==================================================
   MAIN RENDER
================================================== */

function render(){
  cameraToolbar.classList.toggle("hidden", activeTab !== "cameras");
  logFilters.classList.toggle("hidden",    activeTab !== "logs" || !logView);
  staffToolbar.classList.toggle("hidden",  activeTab !== "staff");

  if(activeTab === "cameras") renderCameras();
  if(activeTab === "logs")    renderLogs();
  if(activeTab === "staff")   renderStaff();
  if(activeTab === "sdcards") renderSdCards();

  renderRequestBadge();
}

/* ==================================================
   REQUEST BADGE
================================================== */

function renderRequestBadge(){
  let badge = document.getElementById("requestBadge");

  if(!isAdminMode || requests.length === 0){
    if(badge) badge.remove();
    return;
  }

  if(!badge){
    badge = document.createElement("div");
    badge.id = "requestBadge";
    badge.style.cssText = `
      position:fixed; top:12px; right:16px; z-index:300;
      background:#e63946; color:#fff; font-weight:700;
      font-size:.85rem; border-radius:999px; padding:6px 14px;
      box-shadow:0 4px 14px rgba(230,57,70,.4);
      cursor:pointer; animation:cardPop .2s ease;
    `;
    badge.onclick = () => setActiveTab(0, "cameras");
    document.body.appendChild(badge);
  }

  const count = requests.length;
  badge.textContent = count === 1 ? "1 Take-Home Request" : `${count} Take-Home Requests`;
}

/* ==================================================
   RENDER — CAMERAS
================================================== */

function renderCameras(){
  grid.innerHTML = "";

  // admin event manager panel at top
  if(isAdminMode){
    const panel = document.createElement("div");
    panel.className = "event-manager-panel";
    panel.style.cssText = `
      grid-column: 1 / -1;
      background: #fff;
      border-radius: 18px;
      padding: 16px 20px;
      box-shadow: 0 4px 16px rgba(0,0,0,.08);
      margin-bottom: 4px;
    `;

    panel.innerHTML = `
      <div style="font-weight:700;font-size:.95rem;margin-bottom:12px">📅 Manage Events</div>
      <div id="eventTagList" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px"></div>
      <div style="display:flex;gap:8px">
        <input id="newEventInput" type="text" placeholder="Add new event..." style="
          flex:1;height:38px;border:2px solid #e0e0e0;border-radius:999px;
          padding:0 14px;font-size:.9rem;outline:none;
        ">
        <button id="addEventBtn" style="
          height:38px;padding:0 18px;border:none;border-radius:999px;
          background:#111;color:#fff;font-weight:700;cursor:pointer;
        ">Add</button>
      </div>
    `;

    grid.appendChild(panel);

    // populate event tags
    const tagList = panel.querySelector("#eventTagList");
    events.forEach((ev, i) => {
      const tag = document.createElement("div");
      tag.style.cssText = `
        display:flex;align-items:center;gap:6px;
        background:#f0f0f0;border-radius:999px;
        padding:5px 12px;font-size:.85rem;font-weight:600;
      `;
      tag.innerHTML = `
        <span>${esc(ev)}</span>
        <button data-i="${i}" style="
          background:none;border:none;cursor:pointer;
          font-size:1rem;color:#999;line-height:1;padding:0;
        ">×</button>
      `;
      tag.querySelector("button").onclick = () => {
        events.splice(i, 1);
        saveEvents();
        renderCameras();
      };
      tagList.appendChild(tag);
    });

    if(events.length === 0){
      tagList.innerHTML = `<span style="color:#aaa;font-size:.85rem">No events yet — add one below</span>`;
    }

    // add event button
    const addEventBtn   = panel.querySelector("#addEventBtn");
    const newEventInput = panel.querySelector("#newEventInput");

    const doAdd = () => {
      const val = newEventInput.value.trim();
      if(!val) return;
      if(!events.includes(val)){
        events.push(val);
        saveEvents();
      }
      newEventInput.value = "";
      renderCameras();
    };

    addEventBtn.onclick = doAdd;
    newEventInput.addEventListener("keydown", e => { if(e.key === "Enter") doAdd(); });
  }

  const searchVal = (document.getElementById("cameraSearchInput")?.value || "").toLowerCase();
  const sortVal   = document.getElementById("cameraSortSelect")?.value || "custom";

  let list = cameras
    .map((cam, index) => ({ cam, index }))
    .filter(({ cam }) => cam.name.toLowerCase().includes(searchVal));

  if(sortVal === "name"){
    list.sort((a,b) => a.cam.name.localeCompare(b.cam.name));
  } else if(sortVal === "status"){
    list.sort((a,b) => a.cam.status.localeCompare(b.cam.status));
  }
  // "custom" — no sort, uses cameras array order which is the admin-defined order

  list.forEach(({ cam, index }) => {
    const req = getRequestForCamera(index);

    const card = document.createElement("div");
    card.className = "camera-card fade-in";
    card.dataset.index = index;
    if(cam.disabled) card.classList.add("disabled");

    let statusLabel = cam.disabled
      ? "Disabled"
      : cam.status === "in"
        ? "Available"
        : "With " + cam.user + (cam.takeHome ? " • Take Home" : "");

    const requestBadgeHTML = req
      ? `<div class="camera-request-badge">📋 Take-Home Requested</div>`
      : "";

    // drag handle — only shown in admin mode with custom sort
    const dragHandleHTML = (isAdminMode && sortVal === "custom")
      ? `<div class="drag-handle" title="Drag to reorder">
           <span></span><span></span><span></span>
         </div>`
      : "";

    card.innerHTML = `
      <div class="camera-image" style="background-image:url('${cam.image}')">
        ${requestBadgeHTML}
        ${dragHandleHTML}
      </div>
      <div class="camera-status ${cam.status === "in" ? "status-in" : "status-out"}">
        ${esc(statusLabel)}
      </div>
      <div class="camera-footer">${esc(cam.name)}</div>
    `;

    if(!isAdminMode){
      card.onclick = () => {
        if(cam.disabled) return;
        activeCameraIndex = index; activeSdIndex = null;
        openScanModal(cam.name);
      };
    }

    if(isAdminMode){

      // drag and drop only when custom sort is active
      if(sortVal === "custom"){
        card.draggable = true;

        card.addEventListener("dragstart", e => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", index.toString());
          card.classList.add("dragging");
        });

        card.addEventListener("dragend", () => {
          card.classList.remove("dragging");
          document.querySelectorAll(".camera-card").forEach(c => c.classList.remove("drag-over"));
        });

        card.addEventListener("dragover", e => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          document.querySelectorAll(".camera-card").forEach(c => c.classList.remove("drag-over"));
          card.classList.add("drag-over");
        });

        card.addEventListener("dragleave", () => {
          card.classList.remove("drag-over");
        });

        card.addEventListener("drop", e => {
          e.preventDefault();
          card.classList.remove("drag-over");

          const fromIndex = parseInt(e.dataTransfer.getData("text/plain"));
          const toIndex   = index;

          if(fromIndex === toIndex) return;

          // reorder cameras array
          const moved = cameras.splice(fromIndex, 1)[0];
          cameras.splice(toIndex, 0, moved);

          // also reorder any requests that reference these indexes
          requests.forEach(r => {
            if(r.cameraIndex === fromIndex) r.cameraIndex = toIndex;
            else if(fromIndex < toIndex && r.cameraIndex > fromIndex && r.cameraIndex <= toIndex){
              r.cameraIndex--;
            } else if(fromIndex > toIndex && r.cameraIndex >= toIndex && r.cameraIndex < fromIndex){
              r.cameraIndex++;
            }
          });

          saveCameras();
          saveRequests();
          renderCameras();
        });
      }

      const controls = document.createElement("div");
      controls.className = "admin-camera-controls";

      const split = document.createElement("div");
      split.className = "admin-split-button";

      const checkIn = document.createElement("button");
      checkIn.className   = "checkin-btn";
      checkIn.textContent = "Check In";
      checkIn.onclick = e => {
        e.stopPropagation();
        const sdBack = cam.sdCard ? ` [${cam.sdCard} returned]` : "";
        releaseSdForCamera(cam);
        cam.status   = "in";
        cam.user     = "Available";
        cam.takeHome = false;
        requests = requests.filter(r => r.cameraIndex !== index);
        saveRequests();
        saveCameras();
        addLog("Check In", cam.name + sdBack);
        render();
      };

      const checkOut = document.createElement("button");
      checkOut.className   = "checkout-btn";
      checkOut.textContent = "Check Out";
      checkOut.onclick = e => {
        e.stopPropagation();
        activeCameraIndex = index; activeSdIndex = null;
        openScanModal(cam.name);
      };

      split.append(checkIn, checkOut);

      if(req){
        const reqRow = document.createElement("div");
        reqRow.className = "request-row";
        reqRow.innerHTML = `
          <div class="request-label">📋 <strong>${esc(req.userName)}</strong> wants to take home</div>
          ${req.reason ? `<div class="request-reason">"${esc(req.reason)}"</div>` : ""}
        `;

        const acceptBtn = document.createElement("button");
        acceptBtn.className   = "admin-btn-enable";
        acceptBtn.textContent = "✓ Approve Take Home";
        acceptBtn.onclick = e => {
          e.stopPropagation();
          cam.status   = "out";
          cam.user     = req.userName;
          cam.takeHome = true;
          cam.sdCard   = null;

          let sdNote = "";
          if(req.sdCard){
            if(sdAvailableFor(req.sdCard, req.userName)){
              cam.sdCard = req.sdCard;
              markSdOut(req.sdCard, req.userName, req.event);
              sdNote = ` [${req.sdCard}]`;
            } else {
              showToast(`${req.sdCard} is already out, so it was approved without it.`);
            }
          }

          requests = requests.filter(r => r.cameraIndex !== index);
          saveRequests();
          saveCameras();
          addLog("Approved Take Home", `${cam.name} — ${req.userName}${sdNote}`, {
            kind   : "approved",
            user   : req.userName,
            camera : cam.name
          });
          render();
        };

        const denyBtn = document.createElement("button");
        denyBtn.className   = "admin-btn-disable";
        denyBtn.textContent = "✕ Deny Request";
        denyBtn.onclick = e => {
          e.stopPropagation();
          openDenyModal(index);
        };

        controls.append(reqRow, acceptBtn, denyBtn, split);
      } else {
        controls.append(split);
      }

      const editBtn = document.createElement("button");
      editBtn.className   = "admin-btn-out";
      editBtn.textContent = "Edit Camera";
      editBtn.onclick = e => { e.stopPropagation(); openCameraModal(index); };

      const disableBtn = document.createElement("button");
      disableBtn.className   = cam.disabled ? "admin-btn-enable" : "admin-btn-disable";
      disableBtn.textContent = cam.disabled ? "Enable Camera"    : "Disable Camera";
      disableBtn.onclick = e => {
        e.stopPropagation();
        if(!cam.disabled){
          openGenericConfirm(
            `Disable "${cam.name}"?`,
            "The camera will be unavailable for checkout.",
            () => { cam.disabled = true; saveCameras(); addLog("Disabled Camera", cam.name); render(); }
          );
        } else {
          cam.disabled = false; saveCameras(); addLog("Enabled Camera", cam.name); render();
        }
      };

      const requestToggleBtn = document.createElement("button");
      requestToggleBtn.className   = cam.requestsAllowed ? "admin-btn-history" : "admin-btn-enable";
      requestToggleBtn.textContent = cam.requestsAllowed ? "🚫 Block Requests"  : "✓ Allow Requests";
      requestToggleBtn.onclick = e => {
        e.stopPropagation();
        cam.requestsAllowed = !cam.requestsAllowed;
        if(!cam.requestsAllowed){
          requests = requests.filter(r => r.cameraIndex !== index);
          saveRequests();
          addLog("Blocked Take-Home Requests", cam.name);
        } else {
          addLog("Allowed Take-Home Requests", cam.name);
        }
        saveCameras();
        render();
      };

      const deleteBtn = document.createElement("button");
      deleteBtn.className   = "admin-btn-disable";
      deleteBtn.textContent = "Delete Camera";
      deleteBtn.onclick = e => { e.stopPropagation(); openDeleteCamera(index); };

      controls.append(editBtn, disableBtn, requestToggleBtn, deleteBtn);
      card.appendChild(controls);
    }

    grid.appendChild(card);
  });

  if(isAdminMode){
    const addCard = document.createElement("div");
    addCard.className = "camera-card add-camera-card";
    addCard.innerHTML = `
      <div class="camera-image add-camera-image">+</div>
      <div class="camera-footer">Add Camera</div>
    `;
    addCard.onclick = () => openCameraModal(null);
    grid.appendChild(addCard);
  }
}

document.getElementById("cameraSearchInput")
  ?.addEventListener("input",  () => { if(activeTab === "cameras") renderCameras(); });
document.getElementById("cameraSortSelect")
  ?.addEventListener("change", () => { if(activeTab === "cameras") renderCameras(); });

/* ==================================================
   RENDER — LOGS
================================================== */

function logTs(l){
  if(typeof l.ts === "number") return l.ts;
  const t = Date.parse(l.time);
  return Number.isNaN(t) ? 0 : t;
}

// the logs of the file that is open right now
function currentLogSource(){
  if(!logView)                  return logs;
  if(logView.id === "all")      return logs;
  if(logView.id === "current")  return logs.filter(l => logTs(l) > (archiveInfo.currentSince || 0));
  return logView.logs || [];
}

// ask the server which weekly files exist
async function loadArchives(){
  if(!adminTicket) return;
  try{
    const res = await fetch("/api/archives", { headers:{ "X-Ticket": adminTicket }, cache:"no-cache" });
    if(res.status === 401){ sessionExpired(); return; }
    if(!res.ok) return;
    archiveInfo = await res.json();
    if(activeTab === "logs" && !logView) render();
  } catch(err){
    console.warn("Couldn't load the weekly files", err);
  }
}

async function openLogFile(id){
  if(id === "all"){
    logView = { id, title:"All logs" };
  } else if(id === "current"){
    logView = { id, title:"This week so far" };
  } else {
    try{
      const res = await fetch(`/api/archives/${encodeURIComponent(id)}`, { headers:{ "X-Ticket": adminTicket }, cache:"no-cache" });
      if(res.status === 401){ sessionExpired(); return; }
      if(!res.ok){ showToast("Couldn't open that file."); return; }
      const a = await res.json();
      logView = { id, title:a.label, logs:a.logs || [] };
    } catch(err){
      showToast("Can't reach the server.");
      return;
    }
  }
  render();
}

// came here from the weekly notification
async function openPendingWeek(){
  if(!pendingWeek || !isAdminMode) return;
  const id = pendingWeek;
  pendingWeek = null;
  setActiveTab(TABS.findIndex(t => t.name === "logs"), "logs");
  await openLogFile(id);
  if(location.search) history.replaceState(null, "", location.pathname);
}

// the list of log files (like folders)
function renderLogFiles(){
  grid.innerHTML = "";

  const sinceCount = logs.filter(l => logTs(l) > (archiveInfo.currentSince || 0)).length;

  const files = [
    { id:"all",     icon:"📚", title:"All logs",         sub:`${logs.length} entries` },
    { id:"current", icon:"🗓️", title:"This week so far", sub:`${sinceCount} entries` }
  ];
  archiveInfo.weeks.forEach(w => files.push({ id:w.id, icon:"📁", title:w.label, sub:`${w.count} entries` }));

  files.forEach(f => {
    const card = document.createElement("div");
    card.className = "log-file-card fade-in";
    card.innerHTML = `
      <div class="log-file-icon">${f.icon}</div>
      <div class="log-file-title">${esc(f.title)}</div>
      <div class="log-file-sub">${esc(f.sub)}</div>
    `;
    card.onclick = () => openLogFile(f.id);
    grid.appendChild(card);
  });

  if(archiveInfo.weeks.length === 0){
    const note = document.createElement("div");
    note.style.cssText = "grid-column:1/-1;text-align:center;color:#888;padding:10px 0;font-size:.85rem";
    note.textContent = "A new file is saved every week.";
    grid.appendChild(note);
  }
}

function renderLogs(){
  if(!logView){ renderLogFiles(); return; }

  grid.innerHTML = "";

  const search    = (document.getElementById("logSearchInput")?.value  || "").toLowerCase();
  const typeVal   = document.getElementById("logTypeFilter")?.value    || "all";
  const dateVal   = document.getElementById("logDateFilter")?.value    || "";
  const eventVal  = document.getElementById("logEventFilter")?.value   || "all";

  // populate event filter dropdown with current events
  const eventFilter = document.getElementById("logEventFilter");
  if(eventFilter && eventFilter.dataset.populated !== "true"){
    eventFilter.innerHTML = `<option value="all">All Events</option>`;
    events.forEach(ev => {
      const opt = document.createElement("option");
      opt.value = ev; opt.textContent = ev;
      eventFilter.appendChild(opt);
    });
    eventFilter.dataset.populated = "true";
  }

  let list = currentLogSource().filter(log => {
    const matchSearch = (log.action + log.detail + log.admin).toLowerCase().includes(search);
    const matchType   = typeVal === "all" || log.action.toLowerCase().includes(typeVal);
    const matchEvent  = eventVal === "all" || log.detail.toLowerCase().includes(eventVal.toLowerCase());
    return matchSearch && matchType && matchEvent;
  });

  if(dateVal){
    const target = new Date(dateVal + "T12:00:00").toLocaleDateString();
    list = list.filter(log => log.time.includes(target));
  }

  // bar at the top: back to the list of files
  const bar = document.createElement("div");
  bar.className = "log-file-bar";
  bar.innerHTML = `
    <button class="log-back-btn" type="button">← Log files</button>
    <div class="log-file-title">${esc(logView.title)}</div>
    <div class="log-file-count">${list.length} ${list.length === 1 ? "entry" : "entries"}</div>
  `;
  bar.querySelector("button").onclick = () => { logView = null; render(); loadArchives(); };
  grid.appendChild(bar);

  if(list.length === 0){
    const empty = document.createElement("div");
    empty.style.cssText = "grid-column:1/-1;text-align:center;color:#888;padding:40px";
    empty.textContent = "No logs found.";
    grid.appendChild(empty);
    return;
  }

  list.forEach(log => {
    const card = document.createElement("div");
    card.className = "log-card fade-in";
    card.innerHTML = `
      <div class="log-title">${esc(log.action)}</div>
      <div class="log-detail">${esc(log.detail)}</div>
      <div class="log-footer">${esc(log.time)} — ${esc(log.admin)}</div>
    `;
    grid.appendChild(card);
  });
}

document.getElementById("logSearchInput")
  ?.addEventListener("input",  () => { if(activeTab === "logs") renderLogs(); });
document.getElementById("logTypeFilter")
  ?.addEventListener("change", () => { if(activeTab === "logs") renderLogs(); });
document.getElementById("logDateFilter")
  ?.addEventListener("change", () => { if(activeTab === "logs") renderLogs(); });
document.getElementById("logEventFilter")
  ?.addEventListener("change", () => { if(activeTab === "logs") renderLogs(); });

document.getElementById("exportLogsBtn")
  ?.addEventListener("click", () => {
    const rows = ["Time,Action,Detail,Admin"];
    currentLogSource().forEach(l => {
      const row = [l.time, l.action, l.detail, l.admin]
        .map(v => `"${(v||"").replace(/"/g,'""')}"`)
        .join(",");
      rows.push(row);
    });
    const blob = new Blob([rows.join("\n")], { type:"text/csv" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href = url; a.download = `camera_checkout_logs${logView && logView.id !== "all" ? "_" + logView.id : ""}.csv`; a.click();
    URL.revokeObjectURL(url);
  });

/* ==================================================
   RENDER — STAFF
================================================== */

function renderStaff(){
  grid.innerHTML = "";

  const search = (document.getElementById("staffSearchInput")?.value || "").toLowerCase();

  const entries = Object.entries(users)
    .filter(([id, name]) => name.toLowerCase().includes(search) || id.includes(search))
    .sort((a, b) => a[1].localeCompare(b[1]));

  entries.forEach(([id, name]) => {
    const isAdminUser = admins.includes(name);
    const roleTitle   = roles[name] || null;

    let badgeHTML = "";
    if(roleTitle){
      badgeHTML = `<div class="staff-admin-badge staff-role-badge">${esc(roleTitle)}</div>`;
    } else if(isAdminUser){
      badgeHTML = `<div class="staff-admin-badge">Admin</div>`;
    }

    const card = document.createElement("div");
    card.className = "staff-card fade-in";
    card.innerHTML = `
      <div class="staff-name">${esc(name)}</div>
      <div class="staff-id">${esc(id)}</div>
      ${badgeHTML}
      <div class="staff-controls">
        <button class="staff-edit">Edit</button>
        <button class="staff-delete">Delete</button>
      </div>
    `;

    card.querySelector(".staff-edit").onclick   = () => openStaffModal(id);
    card.querySelector(".staff-delete").onclick = () => openDeleteStaff(id, name);
    grid.appendChild(card);
  });

  const addCard = document.createElement("div");
  addCard.className = "staff-card add-staff-card";
  addCard.style.cssText = `
    border:3px dashed #bbb; background:#f7f7f7; border-radius:22px;
    display:flex; flex-direction:column; align-items:center;
    justify-content:center; cursor:pointer; min-height:140px; transition:.15s;
  `;
  addCard.innerHTML = `
    <div style="font-size:48px;color:#aaa;line-height:1">+</div>
    <div style="font-weight:700;color:#666;margin-top:8px">Add Staff</div>
  `;
  addCard.onmouseenter = () => { addCard.style.borderColor="#000"; addCard.style.background="#eee"; };
  addCard.onmouseleave = () => { addCard.style.borderColor="#bbb"; addCard.style.background="#f7f7f7"; };
  addCard.onclick = () => openStaffModal(null);
  grid.appendChild(addCard);
}

document.getElementById("staffSearchInput")
  ?.addEventListener("input", () => { if(activeTab === "staff") renderStaff(); });

/* ==================================================
   STAFF MODAL
================================================== */

function openStaffModal(id){
  editingStaffId = id;

  const idRow = document.getElementById("staffIdRow");
  const idInput = document.getElementById("staffIdInput");

  if(id === null){
    // Adding new — show ID field, pre-fill with generated ID but allow editing
    staffModalTitle.textContent = "Add Staff Member";
    staffNameInput.value        = "";
    staffAdminToggle.checked    = false;
    if(idRow)  idRow.style.display  = "block";
    if(idInput) idInput.value = generateID();
  } else {
    // Editing — hide ID field entirely, ID is locked
    const name = users[id];
    staffModalTitle.textContent = "Edit Staff Member";
    staffNameInput.value        = name;
    staffAdminToggle.checked    = admins.includes(name);
    if(idRow)  idRow.style.display  = "none";
    if(idInput) idInput.value = id;
  }
  showModal(staffEditModal);
  staffNameInput.focus();
}

saveStaffBtn.onclick = () => {
  const name = staffNameInput.value.trim();
  if(!name){ staffNameInput.style.outline = "2px solid red"; return; }
  staffNameInput.style.outline = "";

  const isAdminChecked = staffAdminToggle.checked;

  if(editingStaffId === null){
    const idInput = document.getElementById("staffIdInput");
    const typedId = (idInput?.value || "").trim();

    // validate ID — must be exactly 6 digits and not already taken
    if(!/^\d{6}$/.test(typedId)){
      idInput.style.outline = "2px solid red";
      idInput.focus();
      return;
    }
    if(users[typedId]){
      idInput.style.outline = "2px solid red";
      idInput.title = "This ID is already in use";
      idInput.focus();
      return;
    }
    idInput.style.outline = "";

    pendingStaffId = typedId;
    staffConfirmName.textContent      = name;
    staffConfirmId.textContent        = "ID: " + pendingStaffId;
    staffConfirmModal.dataset.name    = name;
    staffConfirmModal.dataset.isAdmin = isAdminChecked ? "true" : "false";
    hideModal(staffEditModal);
    showModal(staffConfirmModal);
  } else {
    const oldName = users[editingStaffId];
    users[editingStaffId] = name;
    const adminIdx = admins.indexOf(oldName);
    if(isAdminChecked && adminIdx === -1) admins.push(name);
    else if(!isAdminChecked && adminIdx !== -1) admins.splice(adminIdx, 1);
    if(oldName !== name){ const i = admins.indexOf(oldName); if(i !== -1) admins[i] = name; }
    saveUsers();
    addLog("Edited Staff", name);
    hideModal(staffEditModal);
    render();
  }
};

cancelStaffBtn.onclick = () => hideModal(staffEditModal);

// randomize button inside the add staff modal
document.getElementById("staffIdRandomBtn")?.addEventListener("click", () => {
  const idInput = document.getElementById("staffIdInput");
  if(idInput){
    idInput.value         = generateID();
    idInput.style.outline = "";
  }
});

staffConfirmYes.onclick = () => {
  const name  = staffConfirmModal.dataset.name;
  const isAdm = staffConfirmModal.dataset.isAdmin === "true";
  users[pendingStaffId] = name;
  if(isAdm && !admins.includes(name)) admins.push(name);
  saveUsers();
  addLog("Added Staff", `${name} (ID: ${pendingStaffId})`);
  hideModal(staffConfirmModal);
  render();
};

staffConfirmCancel.onclick = () => {
  hideModal(staffConfirmModal);
  showModal(staffEditModal);
};

/* ==================================================
   DELETE STAFF
================================================== */

function openDeleteStaff(id, name){
  deletingStaffId = id;
  deleteStaffName.textContent = `Delete "${name}"?`;
  showModal(deleteStaffModal);
}

confirmDeleteStaff.onclick = () => {
  if(deletingStaffId === null) return;
  const name = users[deletingStaffId];
  const idx  = admins.indexOf(name);
  if(idx !== -1) admins.splice(idx, 1);
  delete users[deletingStaffId];
  saveUsers();
  addLog("Deleted Staff", name);
  hideModal(deleteStaffModal);
  deletingStaffId = null;
  render();
};

cancelDeleteStaff.onclick = () => {
  hideModal(deleteStaffModal);
  deletingStaffId = null;
};

/* ==================================================
   ID ENTRY MODAL
   — manual confirm button, no auto-submit
================================================== */

function openScanModal(context, purpose){
  scanPurpose = context === "Admin Login" ? "admin" : (purpose || "item");

  scanTitle.textContent =
      scanPurpose === "admin" ? "Admin Login"
    : scanPurpose === "swap"  ? "New Person's ID Code"
    :                           "Enter Your ID Code";

  scanCameraName.textContent =
      scanPurpose === "admin" ? ""
    : scanPurpose === "swap"  ? `Swapping ${context} from ${swapFromUser}`
    :                           context;

  scanInput.value            = "";
  scanConfirmBtn.disabled       = true;
  scanConfirmBtn.style.opacity  = "0.4";
  showModal(scanModal);
  setTimeout(() => scanInput.focus(), 80);
}

// enable confirm button only when 6 digits entered
scanInput.addEventListener("input", () => {
  const ready = scanInput.value.length === 6;
  scanConfirmBtn.disabled      = !ready;
  scanConfirmBtn.style.opacity = ready ? "1" : "0.4";
});

// confirm button submits
scanConfirmBtn.onclick = () => {
  if(scanInput.value.length === 6) handleScan(scanInput.value);
};

scanCancelBtn.onclick = () => {
  hideModal(scanModal);
  resetFlow();
};

async function handleScan(id){
  hideModal(scanModal);

  let who;
  try{
    who = await identify(id);
  } catch(err){
    if(err.code === "rate"){
      showToast("Too many wrong tries. Please wait a few minutes.");
      resetFlow();
    } else if(err.code === "network"){
      showToast("Can't reach the server. Please try again.");
      resetFlow();
    } else {
      showModal(errorModal);       // not a valid ID
    }
    return;
  }

  const name = who.name;

  // swap path: this scan is the person RECEIVING the item
  if(scanPurpose === "swap"){
    if(name === swapFromUser){
      showToast("That's the same person. Enter a different ID.");
      openScanModal(activeItem().name, "swap");
      return;
    }
    swapToUser     = name;
    checkoutAction = "swap";
    showConfirmModal();
    return;
  }

  scannedUser = name;

  // admin login path
  if(scanPurpose === "admin"){
    if(who.isAdmin){
      adminTicket   = who.ticket;
      isAdminMode   = true;
      loggedInAdmin = name;

      adminToggle.src = "images/ui/admin_icon_on.png";
      activeTab = "cameras";
      refreshTabs();

      updateAdminGlow();
      triggerAdminPulse();
      addLog("Admin Login", name);
      render();
      loadStaff();                 // fills the Staff tab
      openPendingWeek();           // came from the weekly notification?
    } else {
      showModal(errorModal);
    }
    return;
  }

  // admins skip the choice screen
  // determine action from camera status — if camera is in, admin is checking out
  // if camera is out, admin is checking in (they can do both regardless of who has it)
  if(isAdminMode){
    const cam = activeItem();
    checkoutAction = cam.status === "in" ? "out" : "in";

    if(checkoutAction === "out"){
      startCheckoutSteps();   // camera: SD card + event / SD card: event
    } else {
      showConfirmModal(); // check in goes straight to confirm
    }
    return;
  }

  // students — show check in / out choice screen
  openChoiceModal(name);
}

/* ==================================================
   CHECK IN / OUT CHOICE MODAL
================================================== */

function openChoiceModal(name){
  const cam = activeItem();
  const itemLabel = activeSdIndex !== null ? "SD card" : "camera";
  choiceTitle.textContent = `${name} — ${cam.name}`;

  // admins bypass this entirely — this screen is students only
  if(isAdminMode) return;

  if(cam.status === "out" && cam.user !== name){
    // checked out by someone else — block student
    const holder = cam.user;
    hideModal(choiceModal);
    resetFlow();
    showOwnershipError(holder, itemLabel);
    return;
  }

  if(cam.status === "out" && cam.user === name){
    // their own item — check in, or hand it over to someone else
    choiceCheckIn.style.display  = "block";
    choiceCheckOut.style.display = "none";
    if(choiceSwap) choiceSwap.style.display = "block";
  } else {
    // available — check out only
    choiceCheckIn.style.display  = "none";
    choiceCheckOut.style.display = "block";
    if(choiceSwap) choiceSwap.style.display = "none";
  }

  showModal(choiceModal);
}

choiceCheckIn.onclick = () => {
  checkoutAction = "in";
  hideModal(choiceModal);
  showConfirmModal();
};

choiceCheckOut.onclick = () => {
  checkoutAction = "out";
  hideModal(choiceModal);
  startCheckoutSteps();
};

if(choiceSwap) choiceSwap.onclick = () => {
  swapFromUser = scannedUser;
  hideModal(choiceModal);
  openScanModal(activeItem().name, "swap");   // asks for the new person's ID
};

choiceCancel.onclick = () => {
  hideModal(choiceModal);
  resetFlow();
};

/* ==================================================
   SD CARD SELECTION MODAL
================================================== */

function openSdModal(){
  selectedSdCard = null;

  // build the buttons from the SD card list; cards that are already out are greyed out
  const gridEl = sdModal.querySelector(".sd-grid");
  gridEl.innerHTML = "";
  gridEl.style.maxHeight = "45vh";      // lots of cards? the list scrolls
  gridEl.style.overflowY = "auto";
  gridEl.style.padding   = "2px";

  sdCards.forEach(sd => {
    const ok  = sdAvailableFor(sd.name, scannedUser);
    const btn = document.createElement("button");
    btn.type         = "button";
    btn.className    = "sd-btn";
    btn.dataset.sd   = sd.name;
    btn.disabled     = !ok;
    btn.innerHTML    = ok
      ? esc(sd.name)
      : `${esc(sd.name)}<small>With ${esc(sd.user)}</small>`;

    btn.onclick = () => {
      if(btn.disabled) return;
      selectedSdCard = sd.name;
      hideModal(sdModal);
      openEventModal();   // go to event selection next
    };

    gridEl.appendChild(btn);
  });

  showModal(sdModal);
}

sdCancelBtn.onclick = () => {
  hideModal(sdModal);
  // go back to choice
  openChoiceModal(scannedUser);
};

/* ==================================================
   EVENT SELECTION MODAL
   Opens after SD card selection
   Admins can manage the list from the camera tab
================================================== */

function openEventModal(){
  selectedEvent = null;

  // populate the select dropdown with current events
  eventSelect.innerHTML = `<option value="">-- Select an event --</option>`;
  events.forEach(ev => {
    const opt = document.createElement("option");
    opt.value       = ev;
    opt.textContent = ev;
    eventSelect.appendChild(opt);
  });

  eventCustomInput.value  = "";
  eventSubmitBtn.disabled = true;
  eventSubmitBtn.style.opacity = "0.4";

  showModal(eventModal);
}

// enable submit when either select has a value or custom input has text
function updateEventSubmit(){
  const hasSelection = eventSelect.value !== "";
  const hasCustom    = eventCustomInput.value.trim().length > 0;
  const ready        = hasSelection || hasCustom;
  eventSubmitBtn.disabled      = !ready;
  eventSubmitBtn.style.opacity = ready ? "1" : "0.4";
}

eventSelect.addEventListener("change", () => {
  // if they pick from dropdown, clear custom input
  if(eventSelect.value) eventCustomInput.value = "";
  updateEventSubmit();
});

eventCustomInput.addEventListener("input", () => {
  // if they type custom, clear dropdown
  if(eventCustomInput.value.trim()) eventSelect.value = "";
  updateEventSubmit();
});

eventSubmitBtn.onclick = () => {
  const custom    = eventCustomInput.value.trim();
  const fromList  = eventSelect.value;
  selectedEvent   = custom || fromList;

  if(!selectedEvent) return;

  // if custom and not already in list, save it (Option B)
  if(custom && !events.includes(custom)){
    events.push(custom);
    saveEvents();
  }

  hideModal(eventModal);
  showConfirmModal();
};

eventCancelBtn.onclick = () => {
  hideModal(eventModal);

  if(activeSdIndex !== null){
    // SD card checkout: students go back to the choice screen, admins just close
    if(isAdminMode){
      resetFlow();
    } else {
      openChoiceModal(scannedUser);
    }
  } else {
    // camera checkout: go back to SD card selection
    openSdModal();
  }
};

/* ==================================================
   CONFIRM CHECKOUT MODAL
================================================== */

function showConfirmModal(){
  const cam  = activeItem();
  const isSd = activeSdIndex !== null;

  confirmImage.src = isSd ? "images/ui/sdcard_icon_on.png" : cam.image;
  confirmImage.classList.toggle("confirm-image-sd", isSd);
  confirmCamera.textContent = cam.name;

  if(checkoutAction === "swap"){
    const swapSd = (!isSd && cam.sdCard) ? ` • ${cam.sdCard}` : "";
    confirmUser.textContent = `Swap from ${swapFromUser} to ${swapToUser}${swapSd}`;
  } else if(checkoutAction === "out"){
    const sdPart    = (!isSd && selectedSdCard) ? ` • ${selectedSdCard}` : "";
    const evPart    = selectedEvent  ? ` • ${selectedEvent}`  : "";
    confirmUser.textContent = `Check out to ${scannedUser}${sdPart}${evPart}`;
  } else {
    confirmUser.textContent = `Check in from ${cam.user}`;
  }

  const canRequest = !isSd && checkoutAction === "out" && cam.requestsAllowed !== false;
  takeHomeBtn.style.display = canRequest ? "inline-block" : "none";

  showModal(confirmModal);
}

confirmYes.onclick = () => doCheckout(false);

takeHomeBtn.onclick = () => {
  hideModal(confirmModal);
  openTakeHomeModal();
};

confirmNo.onclick = () => {
  hideModal(confirmModal);
  resetFlow();
};

function doCheckout(takeHome){
  if(checkoutAction === "swap"){ doSwap(); return; }
  if(activeSdIndex !== null){ doSdCheckout(); return; }

  const cam = cameras[activeCameraIndex];

  if(checkoutAction === "out"){
    cam.status   = "out";
    cam.user     = scannedUser;
    cam.takeHome = takeHome;
    cam.sdCard   = selectedSdCard || null;
    if(selectedSdCard) markSdOut(selectedSdCard, scannedUser, selectedEvent);   // shows in SD tab
    const sdLog  = selectedSdCard ? ` [${selectedSdCard}]` : "";
    const evLog  = selectedEvent  ? ` [${selectedEvent}]`  : "";
    addLog(
      takeHome ? "Check Out (Take Home)" : "Check Out",
      `${cam.name} — ${scannedUser}${sdLog}${evLog}`
    );
  } else {
    const sdBack = cam.sdCard ? ` [${cam.sdCard} returned]` : "";
    releaseSdForCamera(cam);                 // frees the SD card in the SD tab
    cam.status   = "in";
    cam.user     = "Available";
    cam.takeHome = false;
    cam.sdCard   = null;
    addLog("Check In", `${cam.name} — ${scannedUser}${sdBack}`);
  }

  saveCameras();
  hideModal(confirmModal);
  resetFlow();
  render();
}

// hand a checked-out camera (or SD card) from one person to another
function doSwap(){
  const item = activeItem();
  const isSd = activeSdIndex !== null;
  const from = swapFromUser;
  const to   = swapToUser;

  // make sure nothing changed while the swap was in progress
  if(!item || !to || item.status !== "out" || item.user !== from){
    hideModal(confirmModal);
    resetFlow();
    render();
    showToast("Swap cancelled — it changed in the meantime. Please try again.");
    return;
  }

  const itemName = item.name;
  item.user = to;

  if(isSd){
    saveSdCards();
    addLog("SD Card Swap", `${itemName} — ${from} → ${to}` + (item.event ? ` [${item.event}]` : ""));
  } else {
    item.takeHome = false;   // take-home approval was for the first person
    let sdLog = "";
    if(item.sdCard){
      const sd = findSd(item.sdCard);
      if(sd && sd.status === "out" && sd.user === from){
        sd.user = to;
        saveSdCards();
      }
      sdLog = ` [${item.sdCard}]`;
    }
    saveCameras();
    addLog("Swap", `${itemName} — ${from} → ${to}${sdLog}`);
  }

  hideModal(confirmModal);
  resetFlow();
  render();
  showToast(`${itemName} swapped to ${to}`);
}

/* ==================================================
   TAKE-HOME REASON MODAL
================================================== */

function openTakeHomeModal(){
  takeHomeReasonInput.value       = "";
  takeHomeSubmitBtn.disabled      = true;
  takeHomeSubmitBtn.style.opacity = "0.4";
  resetTakeHomeNotify();
  showModal(takeHomeModal);
  takeHomeReasonInput.focus();
}

takeHomeReasonInput.addEventListener("input", () => {
  const hasText = takeHomeReasonInput.value.trim().length > 0;
  takeHomeSubmitBtn.disabled      = !hasText;
  takeHomeSubmitBtn.style.opacity = hasText ? "1" : "0.4";
});

takeHomeSubmitBtn.onclick = () => {
  const reason = takeHomeReasonInput.value.trim();
  if(!reason) return;

  const cam = cameras[activeCameraIndex];
  requests = requests.filter(r => r.cameraIndex !== activeCameraIndex);
  requests.push({
    id          : Date.now(),
    cameraIndex : activeCameraIndex,
    cameraName  : cam.name,
    userName    : scannedUser,
    reason,
    sdCard      : selectedSdCard || null,
    event       : selectedEvent  || null,
    time        : new Date().toLocaleString()
  });

  saveRequests();
  addLog("Take-Home Requested", `${cam.name} — ${scannedUser}: "${reason}"`);

  hideModal(takeHomeModal);
  resetFlow();

  render();
  showToast(`Take-home request sent for ${cam.name}`);
};

takeHomeCancelBtn.onclick = () => {
  hideModal(takeHomeModal);
  showConfirmModal();
};

/* ==================================================
   DENY REASON MODAL
================================================== */

function openDenyModal(cameraIndex){
  denyingRequestIndex   = cameraIndex;
  denyReasonInput.value = "";
  showModal(denyModal);
  denyReasonInput.focus();
}

denySubmitBtn.onclick = () => {
  if(denyingRequestIndex === null) return;
  const req    = getRequestForCamera(denyingRequestIndex);
  const reason = denyReasonInput.value.trim();
  const detail = reason
    ? `${cameras[denyingRequestIndex].name} — ${req?.userName}: "${reason}"`
    : `${cameras[denyingRequestIndex].name} — ${req?.userName}`;

  requests = requests.filter(r => r.cameraIndex !== denyingRequestIndex);
  saveRequests();
  addLog("Denied Take Home", detail, {
    kind   : "denied",
    user   : req?.userName || null,
    camera : cameras[denyingRequestIndex].name,
    reason
  });
  hideModal(denyModal);
  denyingRequestIndex = null;
  render();
};

denyCancelBtn.onclick = () => {
  hideModal(denyModal);
  denyingRequestIndex = null;
};

/* ==================================================
   TOAST
================================================== */

function showToast(message){
  let toast = document.getElementById("toastNotif");
  if(!toast){
    toast = document.createElement("div");
    toast.id = "toastNotif";
    toast.style.cssText = `
      position:fixed; bottom:60px; left:50%; transform:translateX(-50%);
      background:#111; color:#fff; padding:12px 24px; border-radius:999px;
      font-weight:600; font-size:.9rem; z-index:400;
      box-shadow:0 6px 20px rgba(0,0,0,.25); transition:opacity .4s ease;
    `;
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.remove("toast-hidden");
  toast.style.opacity = "1";
  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => {
    toast.classList.add("toast-hidden");
  }, 2800);
}

/* ==================================================
   OWNERSHIP ERROR MODAL
   Shown when a student tries to check in/out
   a camera that belongs to someone else
================================================== */

const ownershipModal  = document.getElementById("ownershipModal");
const ownershipMsg    = document.getElementById("ownershipMsg");
const ownershipOk     = document.getElementById("ownershipOk");

function showOwnershipError(ownerName, itemLabel = "camera"){
  ownershipMsg.textContent = `This ${itemLabel} was checked out by ${ownerName}. Only an admin can check it in, or ${ownerName} can swap it to you.`;
  showModal(ownershipModal);
}

ownershipOk.onclick = () => hideModal(ownershipModal);

/* ==================================================
   ERROR MODAL
================================================== */

errorOk.onclick = () => { hideModal(errorModal); resetFlow(); };

/* ==================================================
   CAMERA MODAL
================================================== */

function openCameraModal(index){
  editingCameraIndex = index;
  cameraImageData    = "";

  if(index === null){
    cameraModalTitle.textContent  = "Add Camera";
    cameraNameInput.value         = "";
    imagePreview.src              = "images/cameras/no_camera.png";
    cameraTakeHome.checked        = false;
    cameraAllowRequests.checked   = true;
  } else {
    const cam = cameras[index];
    cameraModalTitle.textContent  = "Edit Camera";
    cameraNameInput.value         = cam.name;
    imagePreview.src              = cam.image;
    cameraImageData               = cam.image;
    cameraTakeHome.checked        = !!cam.takeHome;
    cameraAllowRequests.checked   = cam.requestsAllowed !== false;
  }

  showModal(cameraModal);
}

function closeCameraModal(){
  hideModal(cameraModal);
  editingCameraIndex = null;
  cameraImageData    = "";
}

imageDropZone?.addEventListener("click", () => cameraFileInput.click());

cameraFileInput?.addEventListener("change", e => {
  const file = e.target.files[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = evt => { cameraImageData = evt.target.result; imagePreview.src = cameraImageData; };
  reader.readAsDataURL(file);
  e.target.value = "";
});

saveCameraBtn.onclick = () => {
  const name = cameraNameInput.value.trim();
  if(!name){ cameraNameInput.style.outline = "2px solid red"; return; }
  cameraNameInput.style.outline = "";

  if(editingCameraIndex === null){
    cameras.push({
      name,
      image           : cameraImageData || "images/cameras/no_camera.png",
      status          : "in",
      user            : "Available",
      disabled        : false,
      takeHome        : cameraTakeHome.checked,
      requestsAllowed : cameraAllowRequests.checked
    });
    addLog("Added Camera", name);
  } else {
    const cam = cameras[editingCameraIndex];
    cam.name            = name;
    cam.takeHome        = cameraTakeHome.checked;
    cam.requestsAllowed = cameraAllowRequests.checked;
    if(cameraImageData) cam.image = cameraImageData;
    if(!cam.requestsAllowed){
      requests = requests.filter(r => r.cameraIndex !== editingCameraIndex);
      saveRequests();
    }
    addLog("Edited Camera", name);
  }

  saveCameras();
  closeCameraModal();
  render();
};

cancelCameraBtn.onclick = () => closeCameraModal();

/* ==================================================
   DELETE CAMERA
================================================== */

function openDeleteCamera(index){
  deletingCameraIndex = index;
  const p = deleteCameraModal.querySelector("p");
  if(p) p.textContent = `Delete "${cameras[index].name}"? This cannot be undone.`;
  showModal(deleteCameraModal);
}

confirmDeleteCamera.onclick = () => {
  if(deletingCameraIndex === null) return;
  const name = cameras[deletingCameraIndex].name;
  releaseSdForCamera(cameras[deletingCameraIndex]);
  cameras.splice(deletingCameraIndex, 1);
  requests = requests.filter(r => r.cameraIndex !== deletingCameraIndex);
  saveCameras(); saveRequests();
  addLog("Deleted Camera", name);
  hideModal(deleteCameraModal);
  deletingCameraIndex = null;
  render();
};

cancelDeleteCamera.onclick = () => {
  hideModal(deleteCameraModal);
  deletingCameraIndex = null;
};

/* ==================================================
   GENERIC CONFIRM
================================================== */

let _genericConfirmCallback = null;

const genericConfirmModal = (() => {
  const el = document.createElement("div");
  el.className = "modal hidden";
  el.innerHTML = `
    <div class="modal-content">
      <h2 id="genericConfirmTitle">Are you sure?</h2>
      <p id="genericConfirmMsg" style="margin:12px 0 20px;color:#555"></p>
      <div class="modal-actions">
        <button id="genericConfirmYes">Confirm</button>
        <button id="genericConfirmNo">Cancel</button>
      </div>
    </div>
  `;
  document.body.appendChild(el);
  el.querySelector("#genericConfirmYes").onclick = () => {
    hideModal(el);
    if(_genericConfirmCallback) _genericConfirmCallback();
    _genericConfirmCallback = null;
  };
  el.querySelector("#genericConfirmNo").onclick = () => {
    hideModal(el);
    _genericConfirmCallback = null;
  };
  return el;
})();

function openGenericConfirm(title, message, callback){
  document.getElementById("genericConfirmTitle").textContent = title;
  document.getElementById("genericConfirmMsg").textContent   = message;
  _genericConfirmCallback = callback;
  showModal(genericConfirmModal);
}

/* ==================================================
   SD CARDS — separate checkout
   Same flow as cameras: ID -> check in/out ->
   "what are you shooting?" -> confirm
================================================== */

// the item currently moving through the checkout flow
function activeItem(){
  return activeSdIndex !== null ? sdCards[activeSdIndex] : cameras[activeCameraIndex];
}

// first step after choosing "check out"
function startCheckoutSteps(){
  if(activeSdIndex !== null) openEventModal();   // SD cards skip the SD picker
  else                       openSdModal();
}

function renderSdCards(){
  grid.innerHTML = "";

  sdCards.forEach((sd, index) => {
    const card = document.createElement("div");
    card.className = "camera-card sd-card fade-in";

    const image = document.createElement("div");
    image.className = "camera-image sd-card-image";

    const status = document.createElement("div");
    status.className = "camera-status " + (sd.status === "in" ? "status-in" : "status-out");
    status.textContent = sd.status === "in"
      ? "Available"
      : "With " + sd.user + (sd.event ? " • " + sd.event : "");

    const footer = document.createElement("div");
    footer.className = "camera-footer";
    footer.textContent = sd.name;

    card.append(image, status, footer);

    if(!isAdminMode){
      // students tap the card to start
      card.onclick = () => {
        activeSdIndex     = index;
        activeCameraIndex = null;
        openScanModal(sd.name);
      };
    } else {
      // admins get the same Check In / Check Out buttons the cameras have
      const controls = document.createElement("div");
      controls.className = "admin-camera-controls";

      const split = document.createElement("div");
      split.className = "admin-split-button";

      const checkIn = document.createElement("button");
      checkIn.className   = "checkin-btn";
      checkIn.textContent = "Check In";
      checkIn.onclick = e => {
        e.stopPropagation();
        sd.status = "in";
        sd.user   = "Available";
        sd.event  = null;
        saveSdCards();
        addLog("SD Card Check In", sd.name);
        render();
      };

      const checkOut = document.createElement("button");
      checkOut.className   = "checkout-btn";
      checkOut.textContent = "Check Out";
      checkOut.onclick = e => {
        e.stopPropagation();
        activeSdIndex     = index;
        activeCameraIndex = null;
        openScanModal(sd.name);
      };

      split.append(checkIn, checkOut);

      const removeBtn = document.createElement("button");
      removeBtn.className   = "admin-btn-disable";
      removeBtn.textContent = "Remove SD Card";
      removeBtn.onclick = e => { e.stopPropagation(); removeSdCard(sd.name); };

      controls.append(split, removeBtn);
      card.appendChild(controls);
    }

    grid.appendChild(card);
  });

  if(isAdminMode){
    const addCard = document.createElement("div");
    addCard.className = "camera-card add-camera-card";
    addCard.innerHTML = `
      <div class="camera-image add-camera-image">+</div>
      <div class="camera-footer">Add SD Card</div>
    `;
    addCard.onclick = openAddSdModal;
    grid.appendChild(addCard);
  }
}

/* ---------- add / remove SD cards (admins) ---------- */

let _sdAddModal = null;

function openAddSdModal(){
  if(!_sdAddModal){
    const el = document.createElement("div");
    el.className = "modal hidden";
    el.innerHTML = `
      <div class="modal-content">
        <h2>Add SD Card</h2>
        <p>Give the new SD card a name.</p>
        <div class="form-group" style="margin-top:16px">
          <input id="sdAddNameInput" type="text" maxlength="30" autocomplete="off" placeholder="e.g. SD Card 6">
        </div>
        <div id="sdAddError" style="color:#b51616;font-size:.85rem;min-height:1.2em"></div>
        <div class="modal-actions">
          <button id="sdAddSaveBtn"   type="button" style="background:#111;color:#fff">Add</button>
          <button id="sdAddCancelBtn" type="button" style="background:#f0f0f0;color:#333">Cancel</button>
        </div>
      </div>
    `;
    document.body.appendChild(el);

    const input = el.querySelector("#sdAddNameInput");
    const err   = el.querySelector("#sdAddError");

    const save = () => {
      const name = input.value.trim().replace(/\s+/g, " ");
      if(!name){ err.textContent = "Enter a name."; return; }
      if(sdCards.some(c => c.name.toLowerCase() === name.toLowerCase())){
        err.textContent = "There is already an SD card with that name.";
        return;
      }
      sdCards.push({ name, status:"in", user:"Available", event:null });
      saveSdCards();
      addLog("SD Card Added", name);
      hideModal(el);
      render();
    };

    el.querySelector("#sdAddSaveBtn").onclick   = save;
    el.querySelector("#sdAddCancelBtn").onclick = () => hideModal(el);
    input.addEventListener("keydown", e => { if(e.key === "Enter") save(); });

    _sdAddModal = el;
  }

  // suggest the next number: "SD Card 6"
  const nums = sdCards.map(c => (c.name.match(/^SD Card (\d+)$/i) || [])[1]).filter(Boolean).map(Number);
  const next = nums.length ? Math.max(...nums) + 1 : sdCards.length + 1;

  const input = _sdAddModal.querySelector("#sdAddNameInput");
  input.value = `SD Card ${next}`;
  _sdAddModal.querySelector("#sdAddError").textContent = "";
  showModal(_sdAddModal);
  setTimeout(() => { input.focus(); input.select(); }, 80);
}

function removeSdCard(name){
  const sd = findSd(name);
  if(!sd) return;

  if(sd.status === "out"){
    showToast(`${sd.name} is with ${sd.user}. Check it in first.`);
    return;
  }
  if(sdCards.length <= 1){
    showToast("Keep at least one SD card.");
    return;
  }

  openGenericConfirm(
    `Remove "${sd.name}"?`,
    "It will be removed from the SD Cards tab and from the SD card list.",
    () => {
      const i = sdCards.findIndex(c => c.name === name);
      if(i === -1) return;
      sdCards.splice(i, 1);
      cameras.forEach(c => { if(c.sdCard === name) c.sdCard = null; });
      saveSdCards();
      saveCameras();
      addLog("SD Card Removed", name);
      render();
    }
  );
}

function doSdCheckout(){
  const sd = sdCards[activeSdIndex];

  if(checkoutAction === "out"){
    sd.status = "out";
    sd.user   = scannedUser;
    sd.event  = selectedEvent || null;
    addLog(
      "SD Card Check Out",
      `${sd.name} — ${scannedUser}` + (selectedEvent ? ` [${selectedEvent}]` : "")
    );
  } else {
    sd.status = "in";
    sd.user   = "Available";
    sd.event  = null;
    addLog("SD Card Check In", `${sd.name} — ${scannedUser}`);
  }

  saveSdCards();
  hideModal(confirmModal);
  resetFlow();
  render();
}

/* ==================================================
   APP VERSION
   Bump this number every time you push an update.
   Also bump the ?v= numbers in index.html to match.
================================================== */

const APP_VERSION = "3.4.0";

/* ==================================================
   DATA MIGRATION
   Runs on every boot. Safely adds any missing fields
   to existing data so old saves never crash new code.
================================================== */

function migrateData(){
  let changed = false;

  cameras.forEach(cam => {
    if(cam.requestsAllowed === undefined){ cam.requestsAllowed = true;  changed = true; }
    if(cam.takeHome        === undefined){ cam.takeHome        = false; changed = true; }
    if(cam.disabled        === undefined){ cam.disabled        = false; changed = true; }
    if(cam.sdCard          === undefined){ cam.sdCard          = null;  changed = true; }
  });

  // one-time fix: cameras that are out with an SD card should show that card as out too
  cameras.forEach(cam => {
    if(cam.status === "out" && cam.sdCard){
      const sd = findSd(cam.sdCard);
      if(sd && sd.status === "in"){
        sd.status = "out";
        sd.user   = cam.user;
        sd.event  = null;
        changed   = true;
      }
    }
  });

  if(changed) queueSave();
  localStorage.setItem("cc_version", APP_VERSION);
}

/* ==================================================
   BOOT
================================================== */

async function boot(){
  window.__appStarted = true;      // lets index.html know the app code is running
  splashInit();

  const t0 = Date.now();
  let needSeed = false;

  try{
    // 1) connect to the server and load the shared data (keeps trying until it answers)
    let s;
    while(true){
      splashStatus("Connecting to the server...", 15);
      const slow = setTimeout(() => splashStatus("Still connecting... slow connection?", 18), 4000);
      try{
        const res = await fetchWithTimeout("/api/state", 8000, { cache:"no-cache" });
        if(!res.ok) throw new Error("HTTP " + res.status);
        s = await res.json();
        clearTimeout(slow);
        break;
      } catch(err){
        clearTimeout(slow);
        console.warn("Server not reachable yet:", err);
        await splashWaitRetry(5);
      }
    }

    splashStatus("Loading cameras...", 50);
    if(s.data) applyServerState(s);
    else { serverRev = s.rev; needSeed = true; }   // first ever run

    migrateData();
    if(needSeed) queueSave();

    // 2) load the pictures
    splashStatus("Loading pictures...", 55);
    const icons = ["cameras", "sdcard", "logs", "staff"]
      .flatMap(n => [`images/ui/${n}_icon_on.png`, `images/ui/${n}_icon_off.png`]);

    await preloadImages(
      [...icons, "images/ui/admin_icon_on.png", "images/ui/admin_icon_off.png",
       "images/ui/freedom_logo_on.png", ...cameras.map(c => c.image)],
      (done, total) => splashStatus("Loading pictures...", 55 + Math.round(done / total * 35))
    );

    // 3) draw the screen
    splashStatus("Almost ready...", 95);
    startClock();
    refreshTabs();
    render();
    setInterval(pollServer, 5000);

    splashStatus("Ready", 100);
    const shownFor = Date.now() - t0;
    await new Promise(r => setTimeout(r, Math.max(300, 900 - shownFor)));   // don't flash by too fast
    finishSplash();
  } catch(err){
    console.error("Startup failed:", err);
    splashProblem("Something went wrong while loading.", "Reload", () => location.reload());
    return;
  }

  if(pendingWeek){
    setTimeout(() => showToast("Log in as an admin to open this week's logs."), 1400);
  }
}

boot();

if("serviceWorker" in navigator){
  navigator.serviceWorker.register("/sw.js");

  // the app was already open when a weekly notification was tapped
  navigator.serviceWorker.addEventListener("message", e => {
    if(e.data && e.data.type === "open-week" && e.data.week){
      pendingWeek = e.data.week;
      if(isAdminMode) openPendingWeek();
      else showToast("Log in as an admin to open this week's logs.");
    }
  });
}
