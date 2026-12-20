const { createClient } = require("redis");

let client;
let connecting;
let retryAt = 0;

// connectTimeout chỉ giới hạn bắt tay TCP, không giới hạn lệnh đang chờ phản hồi.
async function withDeadline(connection, operation) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      retryAt = Date.now() + 5000;
      reject(new Error("Redis timeout"));
      if (connection.isOpen) {
        void connection.disconnect().catch((error) => {
          console.warn("[Redis] Disconnect failed:", error.code || error.name);
        });
      }
    }, 2000);
  });
  try {
    return await Promise.race([operation, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function getRedisClient() {
  if (client?.isReady) return client;
  if (connecting) return connecting;
  if (!process.env.REDIS_URL || Date.now() < retryAt) throw new Error("Redis unavailable");

  const connection = createClient({
    url: process.env.REDIS_URL,
    disableOfflineQueue: true,
    socket: { connectTimeout: 1500, reconnectStrategy: false },
  });
  connection.on("error", (error) => {
    retryAt = Date.now() + 5000;
    console.warn("[Redis] Connection failed:", error.code || error.name);
  });
  client = {
    get isReady() { return connection.isReady; },
    get: (...args) => withDeadline(connection, connection.get(...args)),
    set: (...args) => withDeadline(connection, connection.set(...args)),
    eval: (...args) => withDeadline(connection, connection.eval(...args)),
  };
  connecting = withDeadline(connection, connection.connect())
    .then(() => client)
    .finally(() => { connecting = undefined; });
  return connecting;
}

module.exports = { getRedisClient };
