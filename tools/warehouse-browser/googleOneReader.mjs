export function parseStorage(value) {
  const match = String(value).trim().match(/^(\d+(?:[.,]\d+)?)\s*(B|KB|MB|GB|TB)$/i);
  if (!match) throw new Error('invalid_storage');
  return Math.round(Number(match[1].replace(',', '.')) * 1000 ** ['B','KB','MB','GB','TB'].indexOf(match[2].toUpperCase()));
}

export async function readGoogleOne(page, expectedEmail) {
  await page.goto('https://one.google.com/storage', { waitUntil: 'domcontentloaded' });
  if (new URL(page.url()).hostname !== 'one.google.com') return { status: 'login_required' };
  await page.getByRole('banner').locator('[aria-label*="@"]', {has:page.locator('img')}).first().waitFor({state:'visible',timeout:15000});
  // Google account button exposes the active email in its accessible label.
  const labels = await page.getByRole('banner').locator('[aria-label]').evaluateAll(es => es.map(e => e.getAttribute('aria-label')));
  const emails = [...new Set(labels.flatMap(s => s.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi) || []).map(s => s.toLowerCase()))];
  if (!emails.length) return { status: 'identity_unavailable' };
  if (emails.length !== 1 || emails[0] !== expectedEmail.trim().toLowerCase()) return { status: 'account_mismatch' };
  const toggle = page.getByRole('button', { name: /Bật\/tắt chi tiết về mức sử dụng của gia đình|Toggle family.*usage|Toggle family storage/i });
  await toggle.waitFor({ state: 'visible', timeout: 20000 });
  const pressed = await toggle.getAttribute('aria-pressed');
  if (pressed === 'false') await toggle.click();
  else if (pressed !== 'true') throw new Error('unknown_family_toggle');
  const group = toggle.locator('xpath=ancestor::li[1]');
  await group.locator('ul > li').first().waitFor({ state: 'visible', timeout: 15000 });
  const members = await group.locator('ul > li').evaluateAll(rows => rows.map(row => {
    const text = row.innerText;
    const email = text.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
    const sharedStorageText = text.match(/\d+(?:[.,]\d+)?\s*(?:TB|GB|MB|KB|B)\b/i)?.[0];
    return { email, sharedStorageText };
  }));
  if (!members.length || members.some(m => !m.email || !m.sharedStorageText) || new Set(members.map(m => m.email)).size !== members.length) throw new Error('invalid_family_rows');
  const totalText = (await page.getByRole('main').innerText()).split('\n').find(t => /\d.*(?:TB|GB).*\/.*\d.*(?:TB|GB)/i.test(t));
  return { status: 'success', checkedAt: new Date().toISOString(), accountEmail: emails[0], totalText: totalText || null,
    members: members.map(m => ({ ...m, usedBytes: parseStorage(m.sharedStorageText) })) };
}
