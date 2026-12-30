const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const client = require('@/domains/warehouse/services/warehouseBrowserClient');

const VIEWER_ROOT = '/api/warehouse/browser-viewer/sepay/';
const SEPAY_LOGIN_URL = 'https://my.sepay.vn/login';
const DEFAULT_LOCAL_PROFILE_DIR = path.resolve(__dirname, '.profile');

let localBrowserProcess = null;

function isLocalMode() {
  const mode = String(process.env.SEPAY_BROWSER_MODE || '').trim().toLowerCase();
  if (mode === 'local') return true;
  if (mode === 'server') return false;
  return process.platform === 'win32' && process.env.NODE_ENV !== 'production';
}

function resolveLocalProfileDir() {
  const configured = String(process.env.SEPAY_PROFILE_DIR || '').trim();
  return configured ? path.resolve(configured) : DEFAULT_LOCAL_PROFILE_DIR;
}

function findLocalBrowserExecutable() {
  const configured = String(process.env.SEPAY_BROWSER_EXECUTABLE || '').trim();
  if (configured && fs.existsSync(configured)) return configured;

  if (process.platform === 'win32') {
    const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
    const suffixes = ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe'];
    for (const suffix of suffixes) {
      for (const root of roots) {
        const candidate = path.join(root, suffix);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  } else if (process.platform === 'darwin') {
    const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    if (fs.existsSync(macChrome)) return macChrome;
  } else {
    for (const candidate of ['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome', '/usr/bin/chromium']) {
      if (fs.existsSync(candidate)) return candidate;
    }
  }

  throw Object.assign(new Error('Không tìm thấy Google Chrome hoặc Microsoft Edge trên máy.'), { status: 503 });
}

function isLocalRunning() {
  return Boolean(localBrowserProcess && localBrowserProcess.exitCode === null && localBrowserProcess.signalCode === null);
}

function launchLocal() {
  const profileDir = resolveLocalProfileDir();
  if (isLocalRunning()) {
    return { profileKey: 'sepay', mode: 'local', state: 'running', sessionId: null, profileDir };
  }

  const executable = findLocalBrowserExecutable();
  fs.mkdirSync(profileDir, { recursive: true });

  const child = spawn(
    executable,
    ['--new-window', `--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check', SEPAY_LOGIN_URL],
    { stdio: 'ignore', detached: false },
  );
  localBrowserProcess = child;
  child.once('exit', () => {
    if (localBrowserProcess === child) localBrowserProcess = null;
  });
  child.once('error', () => {
    if (localBrowserProcess === child) localBrowserProcess = null;
  });

  return { profileKey: 'sepay', mode: 'local', state: 'running', sessionId: null, profileDir };
}

function statusLocal() {
  return {
    profileKey: 'sepay',
    mode: 'local',
    state: isLocalRunning() ? 'running' : 'closed',
    sessionId: null,
    profileDir: resolveLocalProfileDir(),
  };
}

function closeLocal() {
  if (isLocalRunning()) {
    try {
      localBrowserProcess.kill();
    } catch {
      // Ignore already exited process.
    }
    localBrowserProcess = null;
  }
  return statusLocal();
}

async function launch() {
  if (isLocalMode()) return launchLocal();

  const result = await client.request('/sepay/session', 'POST', {});
  const params = new URLSearchParams({
    autoconnect: 'true',
    resize: 'scale',
    session: result.sessionId,
    path: `api/warehouse/browser-viewer/sepay/websockify?session=${result.sessionId}`,
  });
  return {
    ...result,
    mode: 'server',
    viewerUrl: `${VIEWER_ROOT}vnc.html?${params}`,
  };
}

async function status() {
  if (isLocalMode()) return statusLocal();
  return client.request('/sepay/session', 'GET');
}

async function close() {
  if (isLocalMode()) return closeLocal();
  return client.request('/sepay/session', 'DELETE');
}

async function captureTransactions(transactionIds = []) {
  if (isLocalMode()) {
    throw Object.assign(new Error('Chức năng lấy dữ liệu chỉ hoạt động ở chế độ noVNC (SEPAY_BROWSER_MODE=server).'), { status: 400 });
  }
  try {
    return await client.request('/sepay/transactions/capture', 'POST', { transactionIds });
  } catch (err) {
    if (err.code === 'session_not_running' || err.code === 'login_required') {
      throw Object.assign(new Error('Chưa có phiên đăng nhập SePay. Vui lòng bấm "Đăng nhập SePay" để đăng nhập trước.'), { status: 422 });
    }
    throw err;
  }
}

module.exports = { launch, status, close, captureTransactions, resolveLocalProfileDir };
