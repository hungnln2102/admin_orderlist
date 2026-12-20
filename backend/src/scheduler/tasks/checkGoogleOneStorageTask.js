const { withAdvisoryLock } = require('../withAdvisoryLock');
const { googleAccountIds } = require('@/domains/warehouse/services/warehouseBrowserService');
const { checkAccountStorage } = require('@/domains/warehouse/services/googleOneStorageService');
async function checkGoogleOneStorageTask() {
  return withAdvisoryLock('check_google_one_storage', async () => {
    const results=[];
    for (const id of await googleAccountIds()) {
      try { results.push(await checkAccountStorage(id)); }
      catch(error) { results.push({accountId:id,status:'persistence_failed'}); console.error('[GoogleOneCron] Account check failed:',id,error.code || error.name); }
    }
    return results;
  });
}
module.exports={checkGoogleOneStorageTask};
