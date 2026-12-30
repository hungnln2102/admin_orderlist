const express = require('express');
const { requireAdmin } = require('@/domains/auth/middleware/requireAdmin');
const sepayBrowserService = require('./sepayBrowserService');
const { captureAndSyncLatest, syncSenderNumberByIds } = require('./sepaySenderSyncService');

const router = express.Router();
router.use(requireAdmin);

router.post('/session', async (_req, res) => {
  try {
    res.json(await sepayBrowserService.launch());
  } catch (err) {
    res.status(err.status || 500).json({
      error: err.status ? err.message : 'Không thể mở trình duyệt đăng nhập SePay.',
    });
  }
});

router.get('/session', async (_req, res) => {
  try {
    res.json(await sepayBrowserService.status());
  } catch (err) {
    res.status(err.status || 500).json({
      error: err.status ? err.message : 'Không thể kiểm tra trạng thái trình duyệt SePay.',
    });
  }
});

router.delete('/session', async (_req, res) => {
  try {
    res.json(await sepayBrowserService.close());
  } catch (err) {
    res.status(err.status || 500).json({
      error: err.status ? err.message : 'Không thể đóng trình duyệt SePay.',
    });
  }
});

router.post('/capture', async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.transactionIds) ? req.body.transactionIds : [];
    const result = ids.length > 0
      ? await syncSenderNumberByIds(ids)
      : await captureAndSyncLatest();
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({
      error: err.status ? err.message : 'Không thể lấy dữ liệu từ trang SePay.',
    });
  }
});

module.exports = router;
