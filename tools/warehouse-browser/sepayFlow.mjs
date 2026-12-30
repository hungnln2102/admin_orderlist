import { chromium } from 'playwright';

export const SEPAY_SESSION_KEY = 'sepay';
export const SEPAY_LOGIN_URL = 'https://my.sepay.vn/login';
export const SEPAY_TRANSACTIONS_URL = 'https://my.sepay.vn/transactions';

export async function captureSepayTransactionsFromSession(session, transactionIds = []) {
  const normalizedIds = [...new Set(
    (Array.isArray(transactionIds) ? transactionIds : [])
      .map((value) => String(value ?? '').trim())
      .filter(Boolean),
  )];
  const targetSet = normalizedIds.length > 0 ? new Set(normalizedIds) : null;

  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${session.port}`);
  try {
    const context = browser.contexts()[0];
    const pages = context.pages();
    const page = pages.find((p) => {
      try { return new URL(p.url()).hostname === 'my.sepay.vn'; } catch { return false; }
    }) || pages[0] || await context.newPage();

    const ajaxPromise = page.waitForResponse(
      (res) => res.url().includes('/transactions/ajax_transactions_v3'),
      { timeout: 20000 },
    ).catch(() => null);

    const isAlreadyOnTransactions = (() => {
      try {
        const parsed = new URL(page.url());
        return parsed.hostname === 'my.sepay.vn' && /^\/transactions\/?$/i.test(parsed.pathname);
      } catch {
        return false;
      }
    })();

    if (isAlreadyOnTransactions) {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 25000 });
    } else {
      await page.goto(SEPAY_TRANSACTIONS_URL, { waitUntil: 'domcontentloaded', timeout: 25000 });
    }

    const currentUrl = page.url();
    const title = await page.title().catch(() => '');

    if (/\/login(?:\/|$)/i.test(new URL(currentUrl).pathname)) {
      return {
        status: 'login_required',
        message: 'Phiên SePay chưa đăng nhập. Vui lòng đăng nhập trên cửa sổ noVNC rồi bấm lại.',
      };
    }
    if (/just a moment|attention required|cloudflare/i.test(title)) {
      return {
        status: 'cloudflare_challenge',
        message: 'Trang đang yêu cầu xác minh Cloudflare. Vui lòng tự xác minh trên cửa sổ noVNC rồi bấm lại.',
      };
    }

    const ajaxRes = await ajaxPromise;
    if (!ajaxRes || !ajaxRes.ok()) {
      const afterTitle = await page.title().catch(() => '');
      if (/just a moment|attention required|cloudflare/i.test(afterTitle)) {
        return {
          status: 'cloudflare_challenge',
          message: 'Trang đang yêu cầu xác minh Cloudflare. Vui lòng tự xác minh trên cửa sổ noVNC rồi bấm lại.',
        };
      }
      return {
        status: 'capture_failed',
        message: 'Chưa bắt được dữ liệu từ ajax_transactions_v3. Vui lòng kiểm tra trang Giao dịch trên cửa sổ noVNC rồi thử lại.',
      };
    }

    const payload = await ajaxRes.json().catch(() => null);
    if (!payload || !Array.isArray(payload.data)) {
      return {
        status: 'capture_failed',
        message: 'Dữ liệu trả về từ ajax_transactions_v3 không đúng định dạng JSON.',
      };
    }

    if (targetSet) {
      const matched = [];
      for (const row of payload.data) {
        if (!row || row.id == null) continue;
        const id = String(row.id).trim();
        if (!targetSet.has(id)) continue;
        const fromAccountNumber = row.from_account_number == null ? '' : String(row.from_account_number).trim();
        matched.push({
          id,
          from_account_number: fromAccountNumber || null,
        });
      }
      return {
        status: 'ok',
        capturedAt: new Date().toISOString(),
        recordsTotal: Number(payload.recordsTotal || payload.recordsFiltered || payload.data.length),
        count: matched.length,
        data: matched,
      };
    }

    return {
      status: 'ok',
      capturedAt: new Date().toISOString(),
      recordsTotal: Number(payload.recordsTotal || payload.recordsFiltered || payload.data.length),
      count: payload.data.length,
      data: payload.data,
    };
  } finally {
    await browser.close();
  }
}
