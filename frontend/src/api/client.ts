import type {
  Supplier, SupplierPayload, SupplierDebtEntry, SupplierDebtEntryPayload, SupplierDebtEntryPage,
  SupplierDebtPayment, SupplierDebtPaymentPayload, SupplierDebtPage, SupplierDebtHistory,
  GeneralReport,
  Customer,
  CustomerPayload,
  DashboardCustomerSummary,
  DashboardOrderStatusCharts,
  DashboardProductMetric,
  DashboardProductSummary,
  DashboardSummary,
  ExtraChargeSetting,
  ExtraChargeSettingPayload,
  ExtraChargeType,
  Invoice,
  InvoiceAuditLabel,
  InvoiceHistory,
  InvoicePage,
  InvoicePayload,
  InvoiceStatus,
  Product,
  ProductCategory,
  ProductCategoryPayload,
  ProductPayload,
  Permission,
  Role,
  RolePayload,
  User,
  UserPayload,
  Shipper,
  ShipperPayload,
  LoginResponse,
  SoldProductReportRow,
  ShipHandoverPayload,
  AhamoveHandoverPayload,
  InternalShipperHandoverPayload,
  InternalShipperAssignment,
  InternalCodCollectionCreatePayload,
  InternalCodCollectionSession,
  InternalCodShipperSummary,
  ExternalHandoverBatch,
  ExternalHandoverBatchUpdatePayload,
  RetailInvoiceCollectPayload,
  RetailInvoiceReconciliation,
  ExternalHandoverReconcilePayload,
  ExternalHandoverReconciliationRow,
} from "../types";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || new URL("/api", window.location.origin).toString();

type QueryValue = string | number | boolean | null | undefined;

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

type InvoiceListFilters = {
  product_code?: string;
  status?: InvoiceStatus;
  exclude_cancelled?: boolean;
  customer_id?: number;
  code?: string;
  customer_phone?: string;
  customer_name?: string;
  without_customer?: boolean;
  from_date?: string;
  to_date?: string;
  page?: number;
  page_size?: number;
  audit_label?: InvoiceAuditLabel;
  unaudited?: boolean;
};

function buildUrl(path: string, query?: Record<string, QueryValue>) {
  const url = new URL(`${API_BASE_URL}${path}`);
  Object.entries(query ?? {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  });
  return url.toString();
}

async function request<T>(path: string, options: RequestInit = {}, query?: Record<string, QueryValue>): Promise<T> {
  const token = localStorage.getItem("hana-access-token");
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12_000);
  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      ...options,
      signal: options.signal ?? controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers ?? {}),
      },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("Máy chủ không phản hồi. Vui lòng thử lại.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const data = await response.json();
      message = typeof data.detail === "string" ? data.detail : message;
    } catch {
      // Keep the generic message when the response is not JSON.
    }
    if (response.status === 401 && token && path !== "/auth/login") {
      window.dispatchEvent(new Event("hana-auth-expired"));
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

async function listAllInvoices(filters?: Omit<InvoiceListFilters, "page" | "page_size">) {
  const firstPage = await request<InvoicePage>("/invoices", {}, { ...filters, page: 1, page_size: 100 });
  const invoices = [...firstPage.items];
  for (let page = 2; page <= firstPage.total_pages; page += 1) {
    const nextPage = await request<InvoicePage>("/invoices", {}, { ...filters, page, page_size: 100 });
    invoices.push(...nextPage.items);
  }
  return invoices;
}

async function listAllProducts(search?: string) {
  const pageSize = 200;
  const products: Product[] = [];
  let skip = 0;

  while (true) {
    const page = await request<Product[]>("/products", {}, { search, skip, limit: pageSize });
    products.push(...page);
    if (page.length < pageSize) break;
    skip += page.length;
  }

  return products;
}

export const api = {
  supplierDebts: {
    suppliers: (from_date?: string, to_date?: string) => request<Supplier[]>("/supplier-debts/suppliers", {}, { from_date, to_date }),
    saveSupplier: (payload: SupplierPayload, id?: number) => request<Supplier>(`/supplier-debts/suppliers${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", body: JSON.stringify(payload) }),
    entries: (supplier_id: number | undefined, state: string, page: number, from_date?: string, to_date?: string) => request<SupplierDebtEntryPage>("/supplier-debts/entries", {}, { supplier_id, state, page, from_date, to_date }),
    saveEntry: (payload: SupplierDebtEntryPayload, entry?: SupplierDebtEntry) => request<SupplierDebtEntry>(`/supplier-debts/entries${entry ? `/${entry.id}` : ""}`, { method: entry ? "PUT" : "POST", body: JSON.stringify({ ...payload, ...(entry ? { expected_revision: entry.revision } : {}) }) }),
    cancelEntry: (entry: SupplierDebtEntry, reason: string) => request<SupplierDebtEntry>(`/supplier-debts/entries/${entry.id}/cancel`, { method: "POST", body: JSON.stringify({ reason, expected_revision: entry.revision }) }),
    payments: (supplier_id: number, page: number, from_date?: string, to_date?: string) => request<SupplierDebtPage<SupplierDebtPayment>>("/supplier-debts/payments", {}, { supplier_id, page, from_date, to_date }),
    pay: (payload: SupplierDebtPaymentPayload) => request<SupplierDebtPayment>("/supplier-debts/payments", { method: "POST", body: JSON.stringify(payload) }),
    undoPayment: (id: number, reason: string) => request<SupplierDebtPayment>(`/supplier-debts/payments/${id}/undo`, { method: "POST", body: JSON.stringify({ reason }) }),
    history: (supplier_id: number, entry_id?: number, payment_id?: number) => request<SupplierDebtHistory[]>("/supplier-debts/history", {}, { supplier_id, entry_id, payment_id }),
  },
  auth: {
    login: (username: string, password: string) => request<LoginResponse>("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
    me: () => request<User>("/auth/me"),
    logout: () => request<void>("/auth/logout", { method: "POST" }),
    changePassword: (currentPassword: string, newPassword: string) =>
      request<void>("/auth/change-password", { method: "POST", body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }) }),
  },
  access: {
    permissions: () => request<Permission[]>("/permissions"),
    roles: () => request<Role[]>("/roles"),
    createRole: (payload: RolePayload) => request<Role>("/roles", { method: "POST", body: JSON.stringify(payload) }),
    updateRole: (id: number, payload: RolePayload) => request<Role>(`/roles/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
    removeRole: (id: number) => request<void>(`/roles/${id}`, { method: "DELETE" }),
    users: () => request<User[]>("/users"),
    createUser: (payload: UserPayload) => request<User>("/users", { method: "POST", body: JSON.stringify(payload) }),
    updateUser: (id: number, payload: Partial<UserPayload>) => request<User>(`/users/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
    resetUserPassword: (id: number, newPassword: string) =>
      request<void>(`/users/${id}/reset-password`, { method: "POST", body: JSON.stringify({ new_password: newPassword }) }),
    removeUser: (id: number) => request<void>(`/users/${id}`, { method: "DELETE" }),
  },
  shippers: {
    list: () => request<Shipper[]>("/shippers"),
    create: (payload: ShipperPayload) => request<Shipper>("/shippers", { method: "POST", body: JSON.stringify(payload) }),
    update: (id: number, payload: ShipperPayload) => request<Shipper>(`/shippers/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
    remove: (id: number) => request<void>(`/shippers/${id}`, { method: "DELETE" }),
  },
  shipping: {
    availableInvoices: () => request<Invoice[]>("/shipping/available-invoices"),
    claimedInvoices: (fromDate?: string, toDate?: string) => request<Invoice[]>("/shipping/claimed-invoices", {}, { from_date: fromDate, to_date: toDate }),
    claim: (invoiceIds: number[]) => request<Invoice[]>("/shipping/claim", { method: "POST", body: JSON.stringify({ invoice_ids: invoiceIds }) }),
    markDelivered: (invoiceId: number) => request<Invoice>(`/shipping/invoices/${invoiceId}/delivered`, { method: "POST" }),
  },
  ahamove: {
    unauditedInvoiceByCode: (code: string) => request<Invoice>("/ahamove/unaudited-invoice-by-code", {}, { code }),
    externalBatch: (id: number) => request<ExternalHandoverBatch>(`/ahamove/external-handover-batches/${id}`),
    updateExternalBatch: (id: number, payload: ExternalHandoverBatchUpdatePayload) =>
      request<ExternalHandoverBatch>(`/ahamove/external-handover-batches/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
    cancelBatch: (id: number) =>
      request<ExternalHandoverBatch>(`/ahamove/external-handover-batches/${id}/cancel`, { method: "POST" }),
    completeBatch: (id: number, transferNote: string, cashNote: string, expectedNote: string | null) =>
      request<ExternalHandoverBatch>(`/ahamove/external-handover-batches/${id}/complete`, { method: "POST", body: JSON.stringify({ transfer_note: transferNote, cash_note: cashNote, expected_note: expectedNote }) }),
    externalBatches: (fromDate?: string, toDate?: string) =>
      request<ExternalHandoverBatch[]>("/ahamove/external-handover-batches", {}, { from_date: fromDate, to_date: toDate }),
    unauditedInvoices: (fromDate?: string, toDate?: string) =>
      request<Invoice[]>("/ahamove/unaudited-invoices", {}, { from_date: fromDate, to_date: toDate }),
    handover: (payload: AhamoveHandoverPayload) => request<Invoice[]>("/ahamove/handover", { method: "POST", body: JSON.stringify(payload) }),
  },
  shipManagement: {
    unauditedInvoices: (fromDate?: string, toDate?: string) =>
      request<Invoice[]>("/ship-management/unaudited-invoices", {}, { from_date: fromDate, to_date: toDate }),
    unauditedInvoiceByCode: (code: string) =>
      request<Invoice>("/ship-management/unaudited-invoice-by-code", {}, { code }),
    handover: (payload: ShipHandoverPayload) => request<Invoice[]>("/ship-management/handover", { method: "POST", body: JSON.stringify(payload) }),
    internalShippers: () => request<Shipper[]>("/ship-management/internal-shippers"),
    handoverToInternalShipper: (payload: InternalShipperHandoverPayload) =>
      request<Invoice[]>("/ship-management/internal-handover", { method: "POST", body: JSON.stringify(payload) }),
    internalHandoverInvoices: (fromDate?: string, toDate?: string) =>
      request<InternalShipperAssignment[]>("/ship-management/internal-handover-invoices", {}, { from_date: fromDate, to_date: toDate }),
    recallInternalHandover: (invoiceId: number, reason?: string) =>
      request<Invoice>(`/ship-management/internal-handover-invoices/${invoiceId}/recall`, {
        method: "POST",
        body: JSON.stringify({ reason: reason || undefined }),
      }),
    externalBatches: (fromDate?: string, toDate?: string) =>
      request<ExternalHandoverBatch[]>("/ship-management/external-handover-batches", {}, { from_date: fromDate, to_date: toDate }),
    externalBatch: (id: number) => request<ExternalHandoverBatch>(`/ship-management/external-handover-batches/${id}`),
    updateExternalBatch: (id: number, payload: ExternalHandoverBatchUpdatePayload) =>
      request<ExternalHandoverBatch>(`/ship-management/external-handover-batches/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
    cancelExternalBatch: (id: number) =>
      request<ExternalHandoverBatch>(`/ship-management/external-handover-batches/${id}/cancel`, { method: "POST" }),
  },
  paymentNoteSettings: {
    get: () => request<{ notes: string[] }>("/payment-note-settings"),
    update: (notes: string[]) => request<{ notes: string[] }>("/payment-note-settings", { method: "PUT", body: JSON.stringify({ notes }) }),
  },
  internalCodCollections: {
    invoiceReceipt: (id: number) => request<Invoice>(`/internal-cod-collections/invoices/${id}/receipt`),
    summary: (collectionDate?: string) =>
      request<InternalCodShipperSummary[]>("/internal-cod-collections/summary", {}, { collection_date: collectionDate }),
    sessions: (fromDate?: string, toDate?: string, shipperId?: number) =>
      request<InternalCodCollectionSession[]>("/internal-cod-collections/sessions", {}, { from_date: fromDate, to_date: toDate, shipper_id: shipperId }),
    session: (id: number) => request<InternalCodCollectionSession>(`/internal-cod-collections/sessions/${id}`),
    createSession: (payload: InternalCodCollectionCreatePayload) =>
      request<InternalCodCollectionSession>("/internal-cod-collections/sessions", { method: "POST", body: JSON.stringify(payload) }),
  },
  orderReconciliation: {
    confirmUnauditedTransfer: (id: number, expectedTotalAmount: string | number, expectedRevision?: number, note?: string) =>
      request<Invoice>(`/order-reconciliation/unaudited-invoices/${id}/confirm-transfer`, { method: "POST", body: JSON.stringify({ expected_total_amount: expectedTotalAmount, expected_revision: expectedRevision, note }) }),
    unauditedInvoices: (fromDate?: string, toDate?: string) =>
      request<Invoice[]>("/order-reconciliation/unaudited-invoices", {}, { from_date: fromDate, to_date: toDate }),
    markRetail: (invoiceId: number, handoverNote?: string) =>
      request<Invoice>(`/order-reconciliation/unaudited-invoices/${invoiceId}/mark-retail`, {
        method: "POST", body: JSON.stringify({ handover_note: handoverNote }),
      }),
    retailInvoices: (fromDate?: string, toDate?: string) =>
      request<RetailInvoiceReconciliation[]>("/order-reconciliation/retail-invoices", {}, { from_date: fromDate, to_date: toDate }),
    collectRetailInvoice: (invoiceId: number, payload: RetailInvoiceCollectPayload) =>
      request<RetailInvoiceReconciliation>(`/order-reconciliation/retail-invoices/${invoiceId}/collect`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    externalHandoverBatches: (fromDate?: string, toDate?: string) =>
      request<ExternalHandoverReconciliationRow[]>("/order-reconciliation/external-handover-batches", {}, { from_date: fromDate, to_date: toDate }),
    confirmExternalTransfer: (batchId: number, invoiceId: number, expectedTotalAmount: string | number, expectedRevision?: number, note?: string) =>
      request<ExternalHandoverReconciliationRow>(`/order-reconciliation/external-handover-batches/${batchId}/invoices/${invoiceId}/payment/transfer`, {
        method: "POST", body: JSON.stringify({ expected_total_amount: expectedTotalAmount, expected_revision: expectedRevision, note }),
      }),
    reconcileExternalHandoverBatch: (batchId: number, payload: ExternalHandoverReconcilePayload) =>
      request<ExternalHandoverReconciliationRow>(`/order-reconciliation/external-handover-batches/${batchId}/reconcile`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  },
  customers: {
    list: (search?: string, skip = 0, limit = 50) => request<Customer[]>("/customers", {}, { search, skip, limit }),
    page: (search?: string, skip = 0, limit = 50) => request<{ items: Customer[]; total: number; skip: number; limit: number }>("/customers/page", {}, { search, skip, limit }),
    create: (payload: CustomerPayload) => request<Customer>("/customers", { method: "POST", body: JSON.stringify(payload) }),
    update: (id: number, payload: Partial<CustomerPayload>) =>
      request<Customer>(`/customers/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
    remove: (id: number) => request<void>(`/customers/${id}`, { method: "DELETE" }),
  },
  products: {
    list: (search?: string, skip = 0, limit = 50) => request<Product[]>("/products", {}, { search, skip, limit }),
    listAll: listAllProducts,
    create: (payload: ProductPayload) => request<Product>("/products", { method: "POST", body: JSON.stringify(payload) }),
    updateQuickSelection: (productIds: Array<number | null>) => request<Product[]>("/products/quick-selection", { method: "PUT", body: JSON.stringify({ product_ids: productIds }) }),
    update: (id: number, payload: Partial<ProductPayload>) =>
      request<Product>(`/products/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
    remove: (id: number) => request<void>(`/products/${id}`, { method: "DELETE" }),
  },
  productCategories: {
    list: () => request<ProductCategory[]>("/product-categories"),
    create: (payload: ProductCategoryPayload) =>
      request<ProductCategory>("/product-categories", { method: "POST", body: JSON.stringify(payload) }),
    update: (id: number, payload: Partial<ProductCategoryPayload>) =>
      request<ProductCategory>(`/product-categories/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
    remove: (id: number) => request<void>(`/product-categories/${id}`, { method: "DELETE" }),
  },
  extraChargeSettings: {
    list: () => request<ExtraChargeSetting[]>("/extra-charge-settings"),
    update: (chargeType: ExtraChargeType, payload: ExtraChargeSettingPayload) =>
      request<ExtraChargeSetting>(`/extra-charge-settings/${chargeType}`, { method: "PUT", body: JSON.stringify(payload) }),
  },
  reports: {
    summary: (filters?: { from_date?: string; to_date?: string }) => request<GeneralReport>("/reports/summary", {}, filters),
    soldProducts: (filters?: { from_date?: string; to_date?: string }) =>
      request<SoldProductReportRow[]>("/reports/sold-products", {}, filters),
  },
  dashboard: {
    summary: (fromDate: string, toDate: string) =>
      request<DashboardSummary>("/dashboard/summary", {}, { from_date: fromDate, to_date: toDate }),
    topProducts: (metric: DashboardProductMetric, fromDate: string, toDate: string) =>
      request<DashboardProductSummary[]>("/dashboard/top-products", {}, { metric, from_date: fromDate, to_date: toDate }),
    topCustomers: (fromDate: string, toDate: string) =>
      request<DashboardCustomerSummary[]>("/dashboard/top-customers", {}, { from_date: fromDate, to_date: toDate }),
    orderStatusCharts: (fromDate: string, toDate: string) =>
      request<DashboardOrderStatusCharts>("/dashboard/order-status-charts", {}, { from_date: fromDate, to_date: toDate }),
  },
  invoices: {
    confirmTransfer: (id: number, expectedTotalAmount: string | number, expectedRevision?: number, note?: string) =>
      request<Invoice>(`/invoices/${id}/payment/transfer`, { method: "POST", body: JSON.stringify({ expected_total_amount: expectedTotalAmount, expected_revision: expectedRevision, note }) }),
    list: (filters?: InvoiceListFilters) => request<InvoicePage>("/invoices", {}, filters),
    listAll: listAllInvoices,
    create: (payload: InvoicePayload) => request<Invoice>("/invoices", { method: "POST", body: JSON.stringify(payload) }),
    update: (id: number, payload: InvoicePayload) =>
      request<Invoice>(`/invoices/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
    get: (id: number) => request<Invoice>(`/invoices/${id}`),
    remove: (id: number, reason?: string) => request<void>(`/invoices/${id}`, { method: "DELETE" }, { reason }),
    cancel: (id: number, reason: string) => request<Invoice>(`/invoices/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) }),
    history: (id: number) => request<InvoiceHistory[]>(`/invoices/${id}/history`),
    print: (id: number) => request<Invoice>(`/invoices/${id}/print`),
    audit: (id: number, auditLabel: Exclude<InvoiceAuditLabel, "internal_shipper">) =>
      request<Invoice>(`/invoices/${id}/audit`, { method: "POST", body: JSON.stringify({ audit_label: auditLabel }) }),
    rollbackAudit: (id: number, reason: string) =>
      request<Invoice>(`/invoices/${id}/audit/rollback`, { method: "POST", body: JSON.stringify({ reason }) }),
  },
};
