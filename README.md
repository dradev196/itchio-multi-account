# Itch.io Multi-Account — Chrome Extension

Switch between multiple itch.io accounts without logging in and out each time.

## Features

- 💾 **Save** any number of itch.io sessions as named "Save Slots"
- 🔄 **Switch** between accounts instantly — all open itch.io tabs reload automatically
- 🔍 **Auto-detect** your username from the current itch.io page
- 🔒 All data stays local — nothing is sent to any server
- 🎮 Designed to match itch.io's aesthetic

## Installation (Developer Mode)

1. Download and unzip `itchio-multi-account.zip`
2. Open Chrome and go to `chrome://extensions/`
3. Enable **Developer mode** (toggle in the top-right corner)
4. Click **Load unpacked**
5. Select the unzipped `itchio-multi-account` folder
6. The extension icon will appear in your toolbar (pin it for easy access)

## How to Use

### Saving an Account
1. Log in to itch.io normally in your browser
2. Click the extension icon
3. Click **Save Current Account**
4. The extension tries to auto-fill your username — edit the label if you want
5. Click **Save Slot** ✓

### Switching Accounts
1. Click the extension icon
2. Hover over a saved account
3. Click the **→** (arrow) button
4. All your open itch.io tabs reload with the new session

### Logging Out
Click **Log Out** in the extension popup to clear all itch.io cookies.

## How It Works

The extension uses Chrome's [`chrome.cookies` API](https://developer.chrome.com/docs/extensions/reference/api/cookies)
to read and write the itch.io session cookies stored in your browser.
When you save an account, it stores those cookies locally using `chrome.storage.local`.
When you switch, it restores them — same effect as if you had logged in normally.

**Your credentials are never stored.** Only the session cookies (which itch.io
already trusts for the current browser) are saved locally.

## Permissions Used

| Permission | Why it's needed |
|---|---|
| `cookies` | Read & write itch.io session cookies |
| `storage` | Save account data locally on your device |
| `tabs` | Reload itch.io tabs after switching |
| `scripting` | Detect your username from the current page |
| `https://itch.io/*` | Access itch.io cookies specifically |

## Notes

- Accounts are stored in your Chrome profile. They are **not** synced via Chrome Sync.
- If itch.io's session cookie changes (e.g. after a long time or security event),
  a saved slot may stop working — just save it again.
- Works with the main site and all subdomains (e.g. `username.itch.io`).
