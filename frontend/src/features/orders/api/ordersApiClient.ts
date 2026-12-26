import { apiClient } from "@/shared/api/apiClient";
import { apiEndpoints } from "@/shared/api/apiEndpoints";
import { isPurchaseOrder, type Order, type OrdersQuery } from "../types";

type OrderReference = Pick<Order, "id" | "order_kind" | "order_prefix">;

function getOrderDetailEndpoint(order: OrderReference): string {
  return isPurchaseOrder(order)
    ? apiEndpoints.purchaseOrderDetail(order.id)
    : apiEndpoints.orderDetail(order.id);
}

export interface OrdersListResponse {
  data: Order[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  tabCounts?: {
    active: number;
    import: number;
    expired: number;
    canceled: number;
  };
  summary?: any;
}

export const ordersApiClient = {
  async getOrders(query: OrdersQuery = {}): Promise<OrdersListResponse> {
    const params = new URLSearchParams();
    if (query.page) params.set("page", String(query.page));
    if (query.limit) params.set("limit", String(query.limit));
    if (query.search) params.set("search", query.search);
    if (query.status) params.set("status", query.status);
    if (query.tab) params.set("tab", query.tab);
    if (query.includeStats !== undefined) params.set("includeStats", String(query.includeStats));

    const queryString = params.toString();
    const endpoint = query.tab === "import" ? apiEndpoints.purchaseOrders : apiEndpoints.orders;
    const url = queryString ? `${endpoint}?${queryString}` : endpoint;
    const res = await apiClient(url);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Lỗi lấy danh sách đơn (${res.status})`);
    }
    return res.json();
  },

  async getOrderById(order: OrderReference): Promise<Order> {
    const res = await apiClient(getOrderDetailEndpoint(order));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Lỗi lấy chi tiết đơn (${res.status})`);
    }
    return res.json();
  },

  async createOrder(payload: Partial<Order> | Record<string, any>): Promise<Order> {
    const endpoint = isPurchaseOrder(payload) ? apiEndpoints.purchaseOrders : apiEndpoints.orders;
    const res = await apiClient(endpoint, {
      method: "POST",
      body: payload,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Không thể tạo đơn hàng");
    }
    return data;
  },

  async updateOrder(order: OrderReference, payload: Partial<Order> | Record<string, any>): Promise<Order> {
    const res = await apiClient(getOrderDetailEndpoint(order), {
      method: "PUT",
      body: payload,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Không thể cập nhật đơn hàng");
    }
    return data;
  },

  async deleteOrder(order: OrderReference): Promise<{ success: boolean; id: string | number }> {
    const res = await apiClient(getOrderDetailEndpoint(order), {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Không thể xóa đơn hàng");
    }
    return data;
  },

  async processOrder(id: number | string): Promise<Order> {
    const res = await apiClient(apiEndpoints.orderProcess(id), {
      method: "POST",
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Không thể chuyển trạng thái đang xử lý");
    }
    return data;
  },

  async completeOrder(id: number | string): Promise<Order> {
    const res = await apiClient(apiEndpoints.orderComplete(id), {
      method: "POST",
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Không thể hoàn thành đơn hàng");
    }
    return data;
  },

  async renewOrder(order: OrderReference, payload?: Partial<Order> | Record<string, any>): Promise<Order> {
    const endpoint = isPurchaseOrder(order)
      ? apiEndpoints.purchaseOrderRenew(order.id)
      : apiEndpoints.orderRenew(order.id);
    const res = await apiClient(endpoint, {
      method: "POST",
      body: payload || {},
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Không thể gia hạn đơn hàng");
    }
    return data;
  },

  async payOrderWithCredit(
    id: number | string,
    creditNoteIds: number | string | Array<number | string>,
    options?: { waiveSuffix?: boolean },
  ): Promise<Order> {
    const ids = Array.isArray(creditNoteIds) ? creditNoteIds : [creditNoteIds];
    const res = await apiClient(apiEndpoints.orderPayCredit(id), {
      method: "POST",
      body: {
        credit_note_id: ids[0],
        credit_note_ids: ids,
        waive_suffix: Boolean(options?.waiveSuffix),
      },
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Không thể thanh toán bằng credit");
    }
    return data;
  },

  async issueOrderActivationKey(id: number | string): Promise<{ key_code: string }> {
    const res = await apiClient(`/api/orders/${id}/issue-activation-key`, {
      method: "POST",
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Không thể cấp mã kích hoạt cho đơn hàng");
    }
    return data.data;
  },
};

