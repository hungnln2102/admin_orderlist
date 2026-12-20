const { TRAFFIC_DAYS, refreshTrafficSnapshot } = require("../../domains/traffic/services/trafficService");

async function refreshTrafficTask({ startup = false } = {}) {
  const results = [];
  for (const days of TRAFFIC_DAYS) {
    const { status } = await refreshTrafficSnapshot(days, { startup });
    results.push({ days, status });
  }
  return results;
}

module.exports = { refreshTrafficTask };
