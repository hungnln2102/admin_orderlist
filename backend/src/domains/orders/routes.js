const express = require("express");
const orderService = require("./services/orderService");
const { generateOrderUsdtQuote } = require("./services/orderUsdtQuoteService");
const { listImportWarehouseTags } = require("../warehouse/services/importWarehouseTagService");
const { getClientErrorMessage } = require("@/utils/clientError");

const ALLOWED_QR_HOSTS = new Set(["img.vietqr.io", "qr.sepay.vn"]);

function createOrdersRouter(purchase = false) {
  const router = express.Router();

  // GET /api/orders - Lấy danh sách đơn hàng
  router.get("/", async (req, res) => {
    try {
      const { page, limit, search, status, tab, includeStats } = req.query;
      const result = await orderService.getOrders({
        page,
        limit,
        search,
        status,
        tab,
        includeStats: includeStats !== "false",
      }, purchase);
      res.json(result);
    } catch (err) {
      console.error("[Orders API] Lỗi lấy danh sách đơn hàng:", err);
      res.status(500).json({ error: "Lỗi hệ thống khi lấy danh sách đơn hàng." });
    }
  });

  // GET /api/orders/qr-image - Proxy ảnh VietQR/SePay cùng origin để frontend sao chép PNG không bị lỗi CORS
  router.get("/qr-image", async (req, res) => {
    try {
      const rawUrl = String(req.query.url || "").trim();
      if (!rawUrl) {
        return res.status(400).json({ error: "Thiếu tham số url." });
      }
      let parsed;
      try {
        parsed = new URL(rawUrl);
      } catch {
        return res.status(400).json({ error: "URL QR không hợp lệ." });
      }
      if (parsed.protocol !== "https:" || !ALLOWED_QR_HOSTS.has(parsed.hostname)) {
        return res.status(400).json({ error: "Nguồn ảnh QR không được phép." });
      }

      const upstream = await fetch(parsed.toString(), {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
      if (!upstream.ok) {
        return res.status(502).json({ error: "Không tải được ảnh QR từ nhà cung cấp." });
      }

      const contentType = upstream.headers.get("content-type") || "image/png";
      if (!contentType.toLowerCase().startsWith("image/")) {
        return res.status(502).json({ error: "Phản hồi không phải dữ liệu hình ảnh." });
      }

      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "private, max-age=300");
      return res.send(buffer);
    } catch (err) {
      console.error("[Orders API] Lỗi proxy ảnh QR:", err);
      return res.status(502).json({ error: "Không thể tải hình ảnh QR." });
    }
  });

  // GET /api/orders/:id - Lấy chi tiết 1 đơn hàng
  router.get("/warehouse-tags/:variantId", async (req, res) => {
    try {
      res.json(await listImportWarehouseTags(Number(req.params.variantId)));
    } catch (err) {
      res.status(500).json({ error: getClientErrorMessage(err, "Không thể tải tag sản phẩm.") });
    }
  });

  router.get("/:id", async (req, res) => {
    try {
      const order = await orderService.getOrderById(req.params.id, purchase);
      if (!order) {
        return res.status(404).json({ error: "Không tìm thấy đơn hàng." });
      }
      res.json(order);
    } catch (err) {
      console.error("[Orders API] Lỗi lấy chi tiết đơn hàng:", err);
      res.status(500).json({ error: "Lỗi hệ thống khi lấy chi tiết đơn hàng." });
    }
  });

  // POST /api/orders - Tạo đơn hàng mới
  router.post("/", async (req, res) => {
    try {
      const created = await orderService.createOrder(req.body, purchase);
      res.status(201).json(created);
    } catch (err) {
      console.error("[Orders API] Lỗi tạo đơn hàng mới:", err);
      res.status(400).json({ error: getClientErrorMessage(err, "Không thể tạo đơn hàng mới.") });
    }
  });

  // PUT /api/orders/:id - Cập nhật đơn hàng
  router.put("/:id", async (req, res) => {
    try {
      const updated = await orderService.updateOrder(req.params.id, req.body, purchase);
      res.json(updated);
    } catch (err) {
      console.error("[Orders API] Lỗi cập nhật đơn hàng:", err);
      res.status(400).json({ error: getClientErrorMessage(err, "Không thể cập nhật đơn hàng.") });
    }
  });

  // POST /api/orders/:id/renew - Yêu cầu gia hạn đơn hàng (Chuyển sang "Cần gia hạn", sinh slot suffix)
  router.post("/:id/renew", async (req, res) => {
    try {
      const updated = await orderService.renewOrder(req.params.id, req.body, purchase);
      res.json(updated);
    } catch (err) {
      console.error("[Orders API] Lỗi gia hạn đơn hàng:", err);
      res.status(400).json({ error: getClientErrorMessage(err, "Không thể thực hiện gia hạn đơn hàng.") });
    }
  });

  if (!purchase) {
    // POST /api/orders/:id/process - Chuyển sang Đang Xử Lý (Thanh toán)
    router.post("/:id/process", async (req, res) => {
      try {
        const updated = await orderService.processOrderToProcessing(req.params.id);
        res.json({ success: true, data: updated });
      } catch (err) {
        console.error("[Orders API] Lỗi chuyển đơn sang Đang Xử Lý:", err);
        res.status(400).json({ error: getClientErrorMessage(err, "Không thể chuyển đơn sang Đang Xử Lý.") });
      }
    });

    // POST /api/orders/:id/complete - Hoàn thành đơn hàng (sang Đã Thanh Toán)
    router.post("/:id/complete", async (req, res) => {
      try {
        const order = await orderService.getOrderById(req.params.id);
        if (!order) return res.status(404).json({ error: "Không tìm thấy đơn hàng." });
        const { updatedOrder } = await orderService.processCompleteOrder(null, order, order.price, { action: "ADMIN_COMPLETE" });
        res.json({ success: true, data: updatedOrder });
      } catch (err) {
        console.error("[Orders API] Lỗi hoàn thành đơn hàng:", err);
        res.status(400).json({ error: getClientErrorMessage(err, "Không thể hoàn thành đơn hàng.") });
      }
    });

    // POST /api/orders/:id/pay-credit - Thanh toán bằng Credit (hỗ trợ 1 hoặc nhiều mã credit + bỏ qua suffix)
    router.post("/:id/pay-credit", async (req, res) => {
      try {
        const { credit_note_id, credit_note_ids, waive_suffix } = req.body || {};
        const targets = Array.isArray(credit_note_ids) && credit_note_ids.length > 0
          ? credit_note_ids
          : credit_note_id;
        if (!targets || (Array.isArray(targets) && targets.length === 0)) {
          return res.status(400).json({ error: "Thiếu mã credit_note_id." });
        }
        const updated = await orderService.payOrderWithCredit(req.params.id, targets, {
          waiveSuffix: Boolean(waive_suffix),
        });
        res.json({ success: true, data: updated });
      } catch (err) {
        console.error("[Orders API] Lỗi thanh toán bằng credit:", err);
        res.status(400).json({ error: getClientErrorMessage(err, "Không thể thanh toán bằng credit.") });
      }
    });

    // POST /api/orders/:id/issue-activation-key - Tự động cấp mã kích hoạt cho đơn thỏa điều kiện
    router.post("/:id/issue-activation-key", async (req, res) => {
      try {
        const { issueKeyForOrder } = require("@/domains/products/services/activationKeyService");
        const key = await issueKeyForOrder(req.params.id, req.user || null);
        res.json({ success: true, data: key });
      } catch (err) {
        console.error("[Orders API] Lỗi cấp key tự động:", err);
        res.status(400).json({ error: getClientErrorMessage(err, "Không thể cấp mã kích hoạt cho đơn hàng.") });
      }
    });

    // POST /api/orders/:id/usdt-quote - Quy đổi USDT định danh (binance_Provider)
    router.post("/:id/usdt-quote", async (req, res) => {
      try {
        const forceRefresh = req.body?.refresh === true || req.query?.refresh === "true";
        const result = await generateOrderUsdtQuote(req.params.id, { forceRefresh });
        res.json({ success: true, data: result });
      } catch (err) {
        console.error("[Orders API] Lỗi tạo báo giá USDT:", err);
        res.status(400).json({ error: getClientErrorMessage(err, "Không thể tạo báo giá USDT.") });
      }
    });
  }

  // DELETE /api/orders/:id - Xóa đơn hàng
  router.delete("/:id", async (req, res) => {
    try {
      const result = await orderService.deleteOrder(req.params.id, purchase);
      res.json(result);
    } catch (err) {
      console.error("[Orders API] Lỗi xóa đơn hàng:", err);
      res.status(400).json({ error: getClientErrorMessage(err, "Không thể xóa đơn hàng.") });
    }
  });

  return router;
}

module.exports = createOrdersRouter();
module.exports.purchaseRouter = createOrdersRouter(true);
