// background.js — Service Worker for Itch.io Multi-Account
// Handles cookie operations away from the popup context

const ITCH_ORIGIN = 'https://itch.io/';

/**
 * Build the appropriate URL for a given cookie
 * (needed because chrome.cookies.remove requires a URL, not just a domain)
 */
function buildCookieUrl(cookie) {
  const host = cookie.domain.startsWith('.')
    ? cookie.domain.slice(1)
    : cookie.domain;
  const proto = cookie.secure ? 'https' : 'http';
  return `${proto}://${host}${cookie.path || '/'}`;
}

/**
 * Retrieve all itch.io cookies from the browser
 */
async function getAllItchioCookies() {
  try {
    return await chrome.cookies.getAll({ domain: 'itch.io' });
  } catch (e) {
    console.error('[Multi-Account] Failed to get cookies:', e);
    return [];
  }
}

/**
 * Remove every itch.io cookie from the browser
 */
async function clearItchioCookies() {
  const cookies = await getAllItchioCookies();
  await Promise.all(
    cookies.map(cookie =>
      chrome.cookies
        .remove({ url: buildCookieUrl(cookie), name: cookie.name })
        .catch(e => console.warn(`[Multi-Account] Could not remove cookie "${cookie.name}":`, e))
    )
  );
}

/**
 * Restore a previously saved set of cookies.
 * Clears current session first, then sets each saved cookie.
 */
async function restoreItchioCookies(savedCookies) {
  await clearItchioCookies();

  for (const cookie of savedCookies) {
    const details = {
      url: ITCH_ORIGIN,
      name: cookie.name,
      value: cookie.value,
      path: cookie.path || '/',
      secure: cookie.secure,
      httpOnly: cookie.httpOnly,
    };

    // Domain — must include leading dot for cross-subdomain cookies
    if (cookie.domain) {
      details.domain = cookie.domain;
    }

    // sameSite — only set if it's a known valid value
    const validSameSite = ['no_restriction', 'lax', 'strict'];
    if (cookie.sameSite && validSameSite.includes(cookie.sameSite)) {
      details.sameSite = cookie.sameSite;
    }

    // Expiry — skip for session-only cookies
    if (!cookie.session && cookie.expirationDate) {
      details.expirationDate = cookie.expirationDate;
    }

    try {
      await chrome.cookies.set(details);
    } catch (e) {
      console.warn(`[Multi-Account] Could not restore cookie "${cookie.name}":`, e);
    }
  }
}

// ─── Message handler ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      switch (message.action) {
        case 'getCookies': {
          const cookies = await getAllItchioCookies();
          sendResponse({ success: true, cookies });
          break;
        }
        case 'restoreCookies': {
          await restoreItchioCookies(message.cookies);
          sendResponse({ success: true });
          break;
        }
        case 'clearCookies': {
          await clearItchioCookies();
          sendResponse({ success: true });
          break;
        }
        default:
          sendResponse({ success: false, error: `Unknown action: ${message.action}` });
      }
    } catch (e) {
      console.error('[Multi-Account] Background error:', e);
      sendResponse({ success: false, error: e.message });
    }
  })();
  return true; // Keep the message channel open for async sendResponse
});
