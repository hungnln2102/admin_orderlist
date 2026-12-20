import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { parseStorage, readGoogleOne } from '../googleOneReader.mjs';
import { accountId, Sessions } from '../sessions.mjs';
test('storage units and account IDs reject ambiguous input',()=>{
  assert.equal(parseStorage('328,07 GB'),328070000000);
  assert.equal(parseStorage('1.41 TB'),1410000000000);
  assert.equal(parseStorage('0 GB'),0);
  assert.throws(()=>parseStorage('unknown'));
  for(const value of ['../1',0,1.5,Infinity]) assert.throws(()=>accountId(value));
  assert.equal(new Sessions({limit:NaN}).limit,2);
});
test('reader expands collapsed family, scopes rows, checks active identity',async()=>{
  const browser=await chromium.launch({headless:true});
  try {
    const page=await browser.newPage();
    await page.route('https://one.google.com/storage',route=>route.fulfill({contentType:'text/html',body:`
      <header role="banner"><button aria-label="Google Account: owner@example.com"><img></button></header>
      <main>Used 1,73 TB/2 TB<ul><li>Family storage
      <button aria-label="Toggle family storage" aria-pressed="false" onclick="this.setAttribute('aria-pressed','true');document.getElementById('members').hidden=false">Expand</button>
      <ul id="members" hidden><li>client@example.com 328,07 GB</li><li>other@example.com 1,41 TB</li></ul></li></ul></main>
      <div>unrelated@example.com 999 TB</div>`}));
    const result=await readGoogleOne(page,'owner@example.com');
    assert.equal(result.status,'success'); assert.equal(result.members.length,2);
    assert.equal(result.members[0].usedBytes,328070000000);
    assert.equal((await readGoogleOne(page,'wrong@example.com')).status,'account_mismatch');
  } finally {await browser.close();}
});
test('check lock cannot be closed by an interactive request',async()=>{
  const sessions=new Sessions();
  sessions.active.set(1,{purpose:'check',state:'running'});
  assert.equal(sessions.view(1).state,'checking');
  await assert.rejects(sessions.close(1),{status:409});
  await assert.rejects(sessions.check(1,'x@example.com'),{status:409});
});
