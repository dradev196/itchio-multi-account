// popup.js — Itch.io Multi-Account Extension
// Runs in the popup window; communicates with background.js for cookie ops

'use strict';

// ─── Constants ───────────────────────────────────────────────────────────────

const AVATAR_COLORS = [
  '#e94560', '#f59e0b', '#10b981', '#3b82f6',
  '#8b5cf6', '#ec4899', '#06b6d4', '#f97316',
];

// ─── Utilities ────────────────────────────────────────────────────────────────

function colorForName(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

function initials(name) {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function formatDate(ts) {
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function escHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

// ─── Toast ────────────────────────────────────────────────────────────────────

let toastTimer;
function toast(msg, ms = 2600) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ─── Storage helpers ──────────────────────────────────────────────────────────

async function loadStorage() {
  const data = await chrome.storage.local.get(['accounts', 'activeId']);
  return {
    accounts: data.accounts || [],
    activeId: data.activeId || null,
  };
}

async function persistStorage(accounts, activeId) {
  await chrome.storage.local.set({ accounts, activeId });
}

// ─── Background messaging ─────────────────────────────────────────────────────

function sendBg(action, extra = {}) {
  return new Promise(resolve => {
    chrome.runtime.sendMessage({ action, ...extra }, res => {
      resolve(res || { success: false });
    });
  });
}

async function getCookies()        { return (await sendBg('getCookies')).cookies || []; }
async function restoreCookies(c)   { return (await sendBg('restoreCookies', { cookies: c })).success; }
async function clearCookies()      { return (await sendBg('clearCookies')).success; }

// ─── Itch.io helpers ──────────────────────────────────────────────────────────

function isLoggedIn(cookies) {
  return cookies.some(c => c.name === 'itchio' || c.name === 'itchio_token');
}

/** Find which saved account matches the current session cookie, if any. */
function matchActiveAccount(accounts, cookies) {
  const session = cookies.find(c => c.name === 'itchio');
  if (!session) return null;
  return accounts.find(a => {
    const s = a.cookies.find(c => c.name === 'itchio');
    return s && s.value === session.value;
  })?.id ?? null;
}

/** Try to extract the itch.io username from an open itch.io browser tab. */
async function detectUsername() {
  try {
    const tabs = await chrome.tabs.query({
      url: ['https://itch.io/*', 'https://*.itch.io/*'],
    });
    if (!tabs.length) return null;

    const results = await chrome.scripting.executeScript({
      target: { tabId: tabs[0].id },
      func: () => {
        // 1. Body dataset
        const b = document.body;
        if (b.dataset.userName)  return b.dataset.userName;
        if (b.dataset.username)  return b.dataset.username;
        if (b.dataset.meId) {
          // meId exists but name isn't in dataset – fall through
        }

        // 2. Common selectors
        for (const sel of [
          '.user_name', '[data-user_name]', '.header_user_name',
          '.header-controls .username', 'nav .user_name',
        ]) {
          const el = document.querySelector(sel);
          if (el) {
            return (el.textContent || el.dataset.userName || '').trim() || null;
          }
        }

        // 3. Links like /profile/<name>
        for (const a of document.querySelectorAll('a[href]')) {
          const m = a.href.match(/itch\.io\/profile\/([^/?#]+)/);
          if (m) return m[1];
        }

        return null;
      },
    });

    return results?.[0]?.result ?? null;
  } catch {
    return null;
  }
}

/** Reload every open itch.io tab; open itch.io if none exist. */
async function reloadItchioTabs() {
  const tabs = await chrome.tabs.query({ url: ['https://itch.io/*', 'https://*.itch.io/*'] });
  if (tabs.length) {
    await Promise.all(tabs.map(t => chrome.tabs.reload(t.id)));
  } else {
    await chrome.tabs.create({ url: 'https://itch.io' });
  }
}

// ─── Rendering ────────────────────────────────────────────────────────────────

function updateSessionPill(cookies, activeId, accounts) {
  const dot   = document.getElementById('sessionDot');
  const label = document.getElementById('sessionLabel');
  const loggedIn = isLoggedIn(cookies);

  if (loggedIn) {
    dot.className = 'session-dot online';
    const acc = accounts.find(a => a.id === activeId);
    label.textContent = acc ? acc.name : 'Active session';
  } else {
    dot.className = 'session-dot offline';
    label.textContent = 'Not logged in';
  }
}

function renderAccounts(accounts, activeId) {
  const list  = document.getElementById('accountsList');
  const count = document.getElementById('accountCount');
  count.textContent = accounts.length;

  if (!accounts.length) {
    list.innerHTML = '';
    list.appendChild(document.getElementById('emptyState'));
    document.getElementById('emptyState').style.display = '';
    return;
  }

  list.innerHTML = '';

  accounts.forEach((acc, i) => {
    const active = acc.id === activeId;
    const color  = colorForName(acc.name);
    const init   = initials(acc.name);

    const item = document.createElement('div');
    item.className = `account-item ${active ? 'active' : ''}`;
    item.dataset.id = acc.id;
    item.style.animationDelay = `${i * 40}ms`;

    item.innerHTML = `
      <div class="avatar" style="background:${color}">${escHtml(init)}</div>
      <div class="account-info">
        <div class="account-name">${escHtml(acc.name)}</div>
        <div class="account-meta ${active ? 'active-meta' : ''}">
          ${active ? '● Active now' : 'Saved ' + formatDate(acc.savedAt)}
        </div>
      </div>
      ${active ? '<span class="active-badge">Active</span>' : ''}
      <div class="item-actions">
        ${!active ? `
          <button class="icon-btn switch-btn" title="Switch to this account" data-id="${acc.id}">
            <svg viewBox="0 0 16 16" fill="none">
              <path d="M11 4l4 4-4 4M1 8h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>` : ''}
        <button class="icon-btn delete delete-btn" title="Remove this save slot" data-id="${acc.id}">
          <svg viewBox="0 0 16 16" fill="none">
            <path d="M2 4h12M5 4V2h6v2M13 4l-.8 10H3.8L3 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
      </div>
    `;

    list.appendChild(item);
  });

  // Event delegation
  list.querySelectorAll('.switch-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const acc = accounts.find(a => a.id === btn.dataset.id);
      if (acc) switchTo(acc);
    });
  });

  list.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      deleteAccount(btn.dataset.id);
    });
  });
}

// ─── Account operations ───────────────────────────────────────────────────────

async function switchTo(acc) {
  // Disable all switch buttons while working
  document.querySelectorAll('.switch-btn').forEach(b => (b.disabled = true));

  const ok = await restoreCookies(acc.cookies);
  if (!ok) {
    toast('❌ Failed to switch account');
    document.querySelectorAll('.switch-btn').forEach(b => (b.disabled = false));
    return;
  }

  const { accounts } = await loadStorage();
  const updated = accounts.map(a =>
    a.id === acc.id ? { ...a, lastUsed: Date.now() } : a
  );
  await persistStorage(updated, acc.id);

  toast(`✓ Switched to ${acc.name}`);
  await reloadItchioTabs();
  await init();
}

async function deleteAccount(id) {
  const { accounts, activeId } = await loadStorage();
  const acc = accounts.find(a => a.id === id);
  if (!acc) return;

  const updated = accounts.filter(a => a.id !== id);
  const newActive = activeId === id ? null : activeId;
  await persistStorage(updated, newActive);
  toast(`Removed "${acc.name}"`);
  await init();
}

// ─── Save flow ────────────────────────────────────────────────────────────────

let _pendingCookies = null;

async function onSaveClick() {
  const btn = document.getElementById('saveBtn');
  const orig = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = 'Checking…';

  const cookies = await getCookies();

  btn.disabled = false;
  btn.innerHTML = orig;

  if (!isLoggedIn(cookies)) {
    toast('⚠️ Log in to itch.io first');
    return;
  }

  _pendingCookies = cookies;

  // Try to auto-detect username for a nicer default
  btn.disabled = true;
  btn.textContent = 'Detecting…';
  const detected = await detectUsername();
  btn.disabled = false;
  btn.innerHTML = orig;

  openModal(detected || '');
}

// ─── Modal ────────────────────────────────────────────────────────────────────

function openModal(defaultName = '') {
  const input = document.getElementById('accountNameInput');
  input.value = defaultName;
  document.getElementById('modalBackdrop').classList.add('show');
  // Small delay so animation plays before focus
  setTimeout(() => { input.focus(); if (defaultName) input.select(); }, 80);
}

function closeModal() {
  document.getElementById('modalBackdrop').classList.remove('show');
  _pendingCookies = null;
}

async function onModalSave() {
  const name = document.getElementById('accountNameInput').value.trim();
  if (!name) {
    document.getElementById('accountNameInput').focus();
    return;
  }

  if (!_pendingCookies || !isLoggedIn(_pendingCookies)) {
    toast('❌ Session lost — try again');
    closeModal();
    return;
  }

  const { accounts, activeId } = await loadStorage();

  // If this session is already saved, just rename it
  const sessionCookie = _pendingCookies.find(c => c.name === 'itchio');
  const existing = sessionCookie
    ? accounts.findIndex(a => {
        const s = a.cookies.find(c => c.name === 'itchio');
        return s && s.value === sessionCookie.value;
      })
    : -1;

  let updatedAccounts;
  let newActiveId;

  if (existing !== -1) {
    updatedAccounts = accounts.map((a, i) =>
      i === existing ? { ...a, name, cookies: _pendingCookies, savedAt: Date.now() } : a
    );
    newActiveId = activeId;
    toast(`✓ Updated "${name}"`);
  } else {
    const newAcc = {
      id: uid(),
      name,
      cookies: _pendingCookies,
      savedAt: Date.now(),
      lastUsed: Date.now(),
    };
    updatedAccounts = [...accounts, newAcc];
    // Mark as active if it matches current session
    const matched = matchActiveAccount(updatedAccounts, _pendingCookies);
    newActiveId = matched || activeId || newAcc.id;
    toast(`✓ Saved "${name}"`);
  }

  await persistStorage(updatedAccounts, newActiveId);
  closeModal();
  await init();
}

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init() {
  const [{ accounts, activeId }, cookies] = await Promise.all([
    loadStorage(),
    getCookies(),
  ]);

  const detectedActive = matchActiveAccount(accounts, cookies) || activeId;

  updateSessionPill(cookies, detectedActive, accounts);
  renderAccounts(accounts, detectedActive);
}

// ─── Wire up events ───────────────────────────────────────────────────────────

document.getElementById('saveBtn').addEventListener('click', onSaveClick);

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await clearCookies();
  const { accounts } = await loadStorage();
  await persistStorage(accounts, null);
  await reloadItchioTabs();
  toast('Logged out');
  await init();
});

document.getElementById('modalClose').addEventListener('click', closeModal);
document.getElementById('modalCancel').addEventListener('click', closeModal);

document.getElementById('modalBackdrop').addEventListener('click', e => {
  if (e.target === document.getElementById('modalBackdrop')) closeModal();
});

document.getElementById('accountNameInput').addEventListener('keydown', e => {
  if (e.key === 'Enter')  onModalSave();
  if (e.key === 'Escape') closeModal();
});

document.getElementById('modalConfirm').addEventListener('click', onModalSave);

// ─── Boot ─────────────────────────────────────────────────────────────────────

init();
