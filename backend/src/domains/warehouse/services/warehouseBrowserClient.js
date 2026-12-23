function configuration() {
  const raw = process.env.WAREHOUSE_BROWSER_URL;
  const token = process.env.WAREHOUSE_BROWSER_TOKEN;
  if (!raw || !token || token.length < 32) throw Object.assign(new Error('Dịch vụ trình duyệt máy chủ chưa được cấu hình.'), { status: 503 });
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Invalid browser service configuration');
  return { url, token };
}
async function request(path, method = 'GET', body) {
  const { url, token } = configuration();
  try {
    const response = await fetch(new URL(path, url), {
      method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(90000),
    });
    const data = await response.json();
    if (!response.ok) {
      console.error(`[warehouseBrowserClient] ${method} ${path} -> ${response.status}:`, data);
      const messages = {
        invalid_url: 'Link đăng nhập không hợp lệ hoặc trỏ tới địa chỉ nội bộ.',
        profile_busy: 'Profile đang khởi chạy hoặc kiểm tra. Vui lòng thử lại sau.',
        capacity_reached: 'Đã đạt giới hạn phiên Chrome. Hãy đóng một phiên trước khi mở thêm.',
        unauthorized: 'Xác thực dịch vụ trình duyệt máy chủ thất bại (sai token).',
        browser_operation_failed: 'Không thể khởi chạy trình duyệt Chrome trên máy chủ.',
        session_closed: 'Phiên trình duyệt đã đóng hoặc hết hạn.',
        not_found: 'Không tìm thấy phiên trình duyệt yêu cầu.',
        invalid_email: 'Địa chỉ email kiểm tra không hợp lệ.',
      };
      throw Object.assign(new Error(messages[data.error] || 'Không thể thao tác profile trình duyệt.'), { status: response.status, code: data.error });
    }
    return data;
  } catch (error) {
    if (error.status) throw error;
    throw Object.assign(new Error('Không kết nối được dịch vụ trình duyệt máy chủ.'), { status: 503, code: 'browser_unavailable' });
  }
}
module.exports = { configuration, request };
