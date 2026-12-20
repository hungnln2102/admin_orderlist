const path = require("path");

const { randomUUID } = require("node:crypto");
const { getRedisClient } = require("../../../config/redisClient");
const TRAFFIC_DAYS = Object.freeze([30, 1, 7, 14, 90]);
const FRESH_MS = 15 * 60 * 1000;
const TTL_SECONDS = 24 * 60 * 60;
const PROPERTY_ID = process.env.GOOGLE_ANALYTICS_PROPERTY_ID || "540562174";
const snapshotKey = (days) => `traffic:v1:{${PROPERTY_ID}:${days}}`;
const inFlight = new Map();

function createUnavailableTrafficData(days, reason, cacheStatus = "unavailable") {
  return {
    source: "unavailable",
    available: false,
    reason,
    domain: "mavrykpremium.com",
    days: Number(days),
    lastUpdated: null,
    cacheStatus,
    stale: false,
    kpi: null,
    trafficData: [],
    sourceData: [],
    topPages: [],
    deviceData: [],
    locationData: [],
    countryData: [],
    newVsReturning: [],
  };
}

/**
 * Lấy Google Analytics 4 Credentials nếu được cấu hình
 */
const getGa4Credentials = () => {
  if (process.env.GOOGLE_ANALYTICS_CREDENTIALS_BASE64) {
    try {
      const cleaned = process.env.GOOGLE_ANALYTICS_CREDENTIALS_BASE64.replace(/\s+/g, "");
      const decoded = Buffer.from(cleaned, "base64").toString("utf8");
      return JSON.parse(decoded);
    } catch (e) {
      console.warn("[TRAFFIC] Không thể giải mã GOOGLE_ANALYTICS_CREDENTIALS_BASE64:", e.name);
    }
  }

  try {
    return require(path.join(__dirname, "../../../config/ga4-credentials.json"));
  } catch (_err) {
    try {
      return require(path.join(__dirname, "../../../../../../backend/src/config/ga4-credentials.json"));
    } catch (_err2) {
      return null;
    }
  }
};

async function fetchTrafficReport(days) {
  const credentials = getGa4Credentials();

  if (credentials && credentials.client_email) {
    let client;
    try {
      let BetaAnalyticsDataClient;
      try {
        BetaAnalyticsDataClient = require("@google-analytics/data").BetaAnalyticsDataClient;
      } catch (_err) {
        try {
          BetaAnalyticsDataClient = require(path.join(__dirname, "../../../../../../backend/node_modules/@google-analytics/data")).BetaAnalyticsDataClient;
        } catch (_err2) {
          throw new Error("Không thể nạp module @google-analytics/data");
        }
      }

      client = new BetaAnalyticsDataClient({ credentials });
      const propertyId = PROPERTY_ID;
      const runReport = (request) => client.runReport(request, { timeout: 30000, retry: null });

      const isHourly = Number(days) === 1;
      const dateRanges = isHourly
        ? [{ startDate: "today", endDate: "today" }]
        : [{ startDate: `${days}daysAgo`, endDate: "today" }];

      const dimensionFilter = {
        filter: {
          fieldName: "hostName",
          inListFilter: {
            values: ["mavrykpremium.com", "www.mavrykpremium.com"],
          },
        },
      };

      const timeDimensions = isHourly ? [{ name: "hour" }] : [{ name: "date" }];
      const timeOrderBys = isHourly ? [{ dimension: { dimensionName: "hour" } }] : [{ dimension: { dimensionName: "date" } }];

      const reports = await Promise.allSettled([
        runReport({
          property: `properties/${propertyId}`,
          dateRanges,
          dimensions: timeDimensions,
          metrics: [
            { name: "screenPageViews" },
            { name: "activeUsers" },
            { name: "sessions" },
            { name: "bounceRate" },
            { name: "averageSessionDuration" },
          ],
          dimensionFilter,
          orderBys: timeOrderBys,
        }),
        runReport({
          property: `properties/${propertyId}`,
          dateRanges,
          dimensions: [{ name: "sessionSource" }],
          metrics: [{ name: "sessions" }, { name: "activeUsers" }],
          dimensionFilter,
          limit: 10,
          orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
        }),
        runReport({
          property: `properties/${propertyId}`,
          dateRanges,
          dimensions: [{ name: "deviceCategory" }],
          metrics: [{ name: "sessions" }, { name: "activeUsers" }],
          dimensionFilter,
        }),
        runReport({
          property: `properties/${propertyId}`,
          dateRanges,
          dimensions: [{ name: "pagePath" }],
          metrics: [{ name: "screenPageViews" }, { name: "activeUsers" }, { name: "averageSessionDuration" }],
          dimensionFilter,
          limit: 20,
          orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
        }),
        runReport({
          property: `properties/${propertyId}`,
          dateRanges,
          dimensions: [{ name: "newVsReturning" }],
          metrics: [{ name: "activeUsers" }],
          dimensionFilter,
        }),
        runReport({
          property: `properties/${propertyId}`,
          dateRanges,
          dimensions: [{ name: "city" }, { name: "country" }, { name: "countryId" }],
          metrics: [{ name: "sessions" }, { name: "activeUsers" }],
          dimensionFilter,
          limit: 1000,
          orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
        }),
        runReport({
          property: `properties/${propertyId}`,
          dateRanges,
          dimensions: [{ name: "country" }, { name: "countryId" }],
          metrics: [{ name: "sessions" }],
          dimensionFilter,
          orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
        }),
      ]);

      const failure = reports.find((report) => report.status === "rejected");
      if (failure) throw failure.reason;
      const [timeResult, sourceResult, deviceResult, pagesResult, newReturningResult, locationResult, countryResult] =
        reports.map((report) => report.value);
      const timeRows = timeResult[0].rows || [];
      const sourceRows = sourceResult[0].rows || [];
      const deviceRows = deviceResult[0].rows || [];
      const pageRows = pagesResult[0].rows || [];
      const newRetRows = newReturningResult[0].rows || [];
      const locationRows = locationResult[0].rows || [];

      let totalPv = 0;
      let totalVis = 0;
      let totalSess = 0;
      let totalBounce = 0;
      let totalDur = 0;
      let activeDaysOrHoursCount = 0;

      let trafficData = [];

      if (isHourly) {
        // Phân bổ 24 mốc giờ trong ngày
        const hoursMap = {};
        for (let h = 0; h < 24; h++) {
          const hKey = String(h).padStart(2, "0");
          hoursMap[hKey] = {
            date: `${hKey}:00`,
            visitors: 0,
            sessions: 0,
            pageviews: 0,
            bounceRate: 0,
            avgDuration: "00m 00s",
          };
        }

        timeRows.forEach((row) => {
          const rawHour = String(row.dimensionValues[0].value).padStart(2, "0");
          const pv = parseInt(row.metricValues[0].value, 10);
          const vis = parseInt(row.metricValues[1].value, 10);
          const sess = parseInt(row.metricValues[2].value, 10);
          const bounce = Number((parseFloat(row.metricValues[3].value) * 100).toFixed(1));
          const dur = Math.round(parseFloat(row.metricValues[4].value));

          totalPv += pv;
          totalVis += vis;
          totalSess += sess;
          totalBounce += bounce;
          totalDur += dur;
          if (sess > 0) activeDaysOrHoursCount++;

          if (hoursMap[rawHour]) {
            hoursMap[rawHour].pageviews = pv;
            hoursMap[rawHour].visitors = vis;
            hoursMap[rawHour].sessions = sess;
            hoursMap[rawHour].bounceRate = bounce;
            hoursMap[rawHour].avgDuration = `${String(Math.floor(dur / 60)).padStart(2, "0")}m ${String(dur % 60).padStart(2, "0")}s`;
          }
        });

        trafficData = Object.values(hoursMap);
      } else {
        // Phân bổ N ngày liên tục từ (days - 1) ngày trước đến hôm nay
        const now = new Date();
        const datesMap = {};
        for (let i = Number(days) - 1; i >= 0; i--) {
          const d = new Date(now);
          d.setDate(d.getDate() - i);
          const yyyy = d.getFullYear();
          const mm = String(d.getMonth() + 1).padStart(2, "0");
          const dd = String(d.getDate()).padStart(2, "0");
          const key = `${yyyy}${mm}${dd}`;
          const dateStr = `${dd}/${mm}`;
          datesMap[key] = {
            date: dateStr,
            visitors: 0,
            sessions: 0,
            pageviews: 0,
            bounceRate: 0,
            avgDuration: "00m 00s",
          };
        }

        timeRows.forEach((row) => {
          const rawDate = row.dimensionValues[0].value;
          const pv = parseInt(row.metricValues[0].value, 10);
          const vis = parseInt(row.metricValues[1].value, 10);
          const sess = parseInt(row.metricValues[2].value, 10);
          const bounce = Number((parseFloat(row.metricValues[3].value) * 100).toFixed(1));
          const dur = Math.round(parseFloat(row.metricValues[4].value));

          totalPv += pv;
          totalVis += vis;
          totalSess += sess;
          totalBounce += bounce;
          totalDur += dur;
          if (sess > 0) activeDaysOrHoursCount++;

          if (datesMap[rawDate]) {
            datesMap[rawDate].pageviews = pv;
            datesMap[rawDate].visitors = vis;
            datesMap[rawDate].sessions = sess;
            datesMap[rawDate].bounceRate = bounce;
            datesMap[rawDate].avgDuration = `${String(Math.floor(dur / 60)).padStart(2, "0")}m ${String(dur % 60).padStart(2, "0")}s`;
          }
        });

        trafficData = Object.values(datesMap);
      }

      const denominator = Math.max(activeDaysOrHoursCount, 1);
      const avgBounceRate = Number((totalBounce / denominator).toFixed(1));
      const avgDurationSec = Math.round(totalDur / denominator);
      const avgDurationStr = `${String(Math.floor(avgDurationSec / 60)).padStart(2, "0")}m ${String(avgDurationSec % 60).padStart(2, "0")}s`;

      const sourceData = sourceRows.map((row) => {
        const sCount = parseInt(row.metricValues[0].value, 10);
        return {
          name: row.dimensionValues[0].value || "(direct)",
          channel: "Referral / Search",
          sessions: sCount,
          users: parseInt(row.metricValues[1].value, 10),
          newUsers: Math.round(sCount * 0.7),
          bounceRate: `${avgBounceRate}%`,
          share: totalSess > 0 ? Number(((sCount / totalSess) * 100).toFixed(1)) : 0,
        };
      });

      const deviceData = deviceRows.map((row) => {
        const devName = row.dimensionValues[0].value;
        const sCount = parseInt(row.metricValues[0].value, 10);
        return {
          device: devName === "mobile" ? "Mobile (Điện thoại)" : devName === "desktop" ? "Desktop (Máy tính)" : "Tablet",
          name: devName,
          os: devName === "mobile" ? "iOS / Android" : "Windows / macOS",
          browser: "Chrome / Safari",
          sessions: sCount,
          users: parseInt(row.metricValues[1].value, 10),
          share: totalSess > 0 ? Number(((sCount / totalSess) * 100).toFixed(1)) : 0,
        };
      });

      const topPages = pageRows.map((row) => {
        const pPath = row.dimensionValues[0].value;
        const sec = Math.round(parseFloat(row.metricValues[2].value));
        return {
          path: pPath,
          title: pPath === "/" ? "Trang chủ Shop" : `Trang ${pPath}`,
          views: parseInt(row.metricValues[0].value, 10),
          users: parseInt(row.metricValues[1].value, 10),
          time: `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`,
          bounceRate: `${avgBounceRate}%`,
        };
      });

      let newUsersCount = 0;
      let retUsersCount = 0;
      newRetRows.forEach((row) => {
        const val = parseInt(row.metricValues[0].value, 10);
        if (row.dimensionValues[0].value === "new") newUsersCount += val;
        else retUsersCount += val;
      });

      const totalNewRet = Math.max(newUsersCount + retUsersCount, 1);
      const returningRate = Number(((retUsersCount / totalNewRet) * 100).toFixed(1));

      const locationData = locationRows.map((row) => {
        const cityName = row.dimensionValues[0].value;
        const countryName = row.dimensionValues[1].value;
        const sCount = parseInt(row.metricValues[0].value, 10);
        const uCount = parseInt(row.metricValues[1].value, 10);
        return {
          city: cityName,
          countryCode: row.dimensionValues[2].value,
          country: countryName,
          sessions: sCount,
          users: uCount,
          share: totalSess > 0 ? Number(((sCount / totalSess) * 100).toFixed(1)) : 0,
        };
      });

      const countryData = (countryResult[0].rows || []).map((row) => {
        const sessions = Number(row.metricValues[0].value);
        return {
          country: row.dimensionValues[0].value,
          countryCode: row.dimensionValues[1].value,
          sessions,
          share: totalSess > 0 ? (sessions / totalSess) * 100 : 0,
        };
      });

      const finalData = {
        source: "google_analytics_4",
        available: true,
        domain: "mavrykpremium.com",
        days,
        lastUpdated: new Date().toISOString(),
        kpi: {
          pageviews: totalPv.toLocaleString("vi-VN"),
          pageviewsChange: "+0.0%",
          visitors: totalVis.toLocaleString("vi-VN"),
          visitorsChange: "+0.0%",
          sessions: totalSess.toLocaleString("vi-VN"),
          sessionsChange: "+0.0%",
          avgDuration: avgDurationStr,
          avgDurationChange: "+0.0%",
          bounceRate: `${avgBounceRate}%`,
          bounceRateChange: "-0.0%",
          returningRate: `${returningRate}%`,
          returningRateChange: "+0.0%",
        },
        trafficData,
        sourceData,
        topPages,
        deviceData,
        locationData,
        countryData,
        newVsReturning: [
          { name: "Khách Mới (New Visitors)", value: newUsersCount, share: Number((100 - returningRate).toFixed(1)) },
          { name: "Khách Quay Lại (Returning)", value: retUsersCount, share: returningRate },
        ],
      };

      return finalData;
    } finally {
      await client?.close();
    }
  }

  throw new Error("Missing GA4 credentials");
}

async function readSnapshot(redis, key, days) {
  const value = await redis.get(key);
  if (!value) return null;
  let snapshot;
  try {
    snapshot = JSON.parse(value);
  } catch (error) {
    console.warn("[TRAFFIC] Invalid snapshot:", error.name);
    return null;
  }
  const updated = Date.parse(snapshot?.lastUpdated);
  if (!snapshot?.available || snapshot.days !== days || !Number.isFinite(updated)) return null;
  const age = Date.now() - updated;
  if (age >= TTL_SECONDS * 1000) return null;
  const stale = age >= FRESH_MS;
  return { ...snapshot, stale, cacheStatus: stale ? "stale" : "ready" };
}

async function getTrafficStatsService(days = 30) {
  if (!TRAFFIC_DAYS.includes(days)) return createUnavailableTrafficData(days, "Khoảng thời gian không được hỗ trợ.");
  try {
    const redis = await getRedisClient();
    const snapshot = await readSnapshot(redis, snapshotKey(days), days);
    return snapshot ?? createUnavailableTrafficData(days, "Đang chuẩn bị dữ liệu truy cập.", "pending");
  } catch (error) {
    console.warn("[TRAFFIC] Cache read failed:", error.code || error.name);
    return createUnavailableTrafficData(days, "Tạm thời không thể đọc dữ liệu truy cập.");
  }
}

// Chỉ chủ khóa hiện tại được công bố kết quả hoặc nhả khóa.
const FINISH_REFRESH = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  if ARGV[2] then
    redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3])
  end
  redis.call('DEL', KEYS[1])
  return 1
`;

async function updateSnapshot(days, startup) {
  const redis = await getRedisClient();
  const key = snapshotKey(days);
  const lockKey = key + ":lock";
  const token = randomUUID();
  if (!await redis.set(lockKey, token, { NX: true, PX: 90000 })) return { status: "skipped" };

  const keys = [lockKey, key];
  let finished = false;
  try {
    const current = await readSnapshot(redis, key, days);
    const currentSlot = Math.floor(Date.now() / FRESH_MS);
    if (current && (startup ? !current.stale : Math.floor(Date.parse(current.lastUpdated) / FRESH_MS) >= currentSlot)) {
      return { status: "skipped" };
    }
    // Hạn chế thử lại khi nhiều tiến trình khởi động cùng lúc và GA4 lỗi.
    if (!await redis.set(key + ":attempt", token, { NX: true, EX: 60 })) return { status: "skipped" };
    const snapshot = await fetchTrafficReport(days);
    const saved = await redis.eval(FINISH_REFRESH, {
      keys, arguments: [token, JSON.stringify(snapshot), String(TTL_SECONDS)],
    });
    finished = true;
    return { status: saved ? "updated" : "skipped" };
  } finally {
    if (!finished) await redis.eval(FINISH_REFRESH, { keys, arguments: [token] });
  }
}

function refreshTrafficSnapshot(days, { startup = false } = {}) {
  if (!TRAFFIC_DAYS.includes(days)) return Promise.resolve({ status: "skipped" });
  if (!inFlight.has(days)) {
    const job = updateSnapshot(days, startup).catch((error) => {
      console.warn("[TRAFFIC] Refresh failed:", days, error?.code || error?.name);
      return { status: "failed" };
    }).finally(() => inFlight.delete(days));
    inFlight.set(days, job);
  }
  return inFlight.get(days);
}

module.exports = {
  getTrafficStatsService,
  refreshTrafficSnapshot,
  TRAFFIC_DAYS,
};
