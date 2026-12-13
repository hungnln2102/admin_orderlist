const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const { buildIpMapPoints, getTrafficIpMap } = require("../../src/domains/traffic/services/trafficIpService");

test("buildIpMapPoints keeps individual IPs at identical GeoIP coordinates", () => {
  const now = Date.now();
  const entries = new Map([
    ["14.161.10.1", { ip: "14.161.10.1", hits: 25, lastSeenMs: now - 5000 }],
    ["14.161.10.2", { ip: "14.161.10.2", hits: 10, lastSeenMs: now }],
    ["113.190.20.5", { ip: "113.190.20.5", hits: 12, lastSeenMs: now - 2000 }],
    ["10.0.0.1", { ip: "10.0.0.1", hits: 4, lastSeenMs: now - 1000 }],
  ]);

  const fakeReader = {
    get(ip) {
      if (ip === "14.161.10.1" || ip === "14.161.10.2") {
        return {
          city: { names: { en: "Ho Chi Minh City" } },
          country: { names: { en: "Vietnam" }, iso_code: "VN" },
          location: { latitude: 10.7764, longitude: 106.7009 },
        };
      }
      if (ip === "113.190.20.5") {
        return {
          city: { names: { en: "Hanoi" } },
          country: { names: { en: "Vietnam" }, iso_code: "VN" },
          location: { latitude: 21.0278, longitude: 105.8342 },
        };
      }
      return null;
    },
  };

  const result = buildIpMapPoints(entries, fakeReader);
  assert.equal(result.totalIps, 4);
  assert.equal(result.mappedIps, 3);
  assert.equal(result.totalHits, 51);
  assert.deepEqual(result.points.map(({ ip }) => ip), ["14.161.10.1", "113.190.20.5", "14.161.10.2"]);
  const [first, hanoi, last] = result.points;
  assert.equal(first.city, "Ho Chi Minh City");
  assert.equal(first.countryCode, "VN");
  assert.equal(first.ipCount, 1);
  assert.equal(first.hits, 25);
  assert.equal(first.lat, 10.7764);
  assert.equal(first.lng, 106.7009);
  assert.equal(last.lat, first.lat);
  assert.equal(last.lng, first.lng);
  assert.equal(last.hits, 10);
  assert.equal(hanoi.city, "Hanoi");
});

test("buildIpMapPoints includes all mapped IPs beyond 500", () => {
  const entries = new Map();
  for (let i = 0; i < 501; i++) {
    const ip = `2001:db8::${(i + 1).toString(16)}`;
    entries.set(ip, { ip, hits: 1, lastSeenMs: 0 });
  }
  const reader = { get: () => ({ location: { latitude: 0, longitude: 0 } }) };
  const result = buildIpMapPoints(entries, reader);
  assert.equal(result.mappedIps, entries.size);
  assert.deepEqual(new Set(result.points.map(({ ip }) => ip)), new Set(entries.keys()));
});

test("getTrafficIpMap returns log_not_configured when TRAFFIC_ACCESS_LOG_DIR is missing", async () => {
  const prevDir = process.env.TRAFFIC_ACCESS_LOG_DIR;
  delete process.env.TRAFFIC_ACCESS_LOG_DIR;
  try {
    const result = await getTrafficIpMap({ days: 30 });
    assert.deepEqual(result, { available: false, reason: "log_not_configured" });
  } finally {
    if (prevDir !== undefined) process.env.TRAFFIC_ACCESS_LOG_DIR = prevDir;
  }
});

test("getTrafficIpMap reports geoAvailable=false cleanly when log exists without GeoIP DB", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "traffic-ip-map-"));
  const prevDir = process.env.TRAFFIC_ACCESS_LOG_DIR;
  const prevDb = process.env.TRAFFIC_GEOIP_DB;
  try {
    const ts = Math.floor(Date.now() / 1000) - 60;
    await fs.writeFile(path.join(tmpDir, "traffic.log"), `14.161.10.1 ${ts}\n14.161.10.1 ${ts + 10}\n`, "utf8");
    process.env.TRAFFIC_ACCESS_LOG_DIR = tmpDir;
    delete process.env.TRAFFIC_GEOIP_DB;

    const result = await getTrafficIpMap({ days: 7 });
    assert.equal(result.available, true);
    assert.equal(result.geoAvailable, false);
    assert.equal(result.totalIps, 1);
    assert.equal(result.mappedIps, 0);
    assert.equal(result.totalHits, 2);
    assert.deepEqual(result.points, []);
  } finally {
    if (prevDir !== undefined) process.env.TRAFFIC_ACCESS_LOG_DIR = prevDir;
    else delete process.env.TRAFFIC_ACCESS_LOG_DIR;
    if (prevDb !== undefined) process.env.TRAFFIC_GEOIP_DB = prevDb;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
