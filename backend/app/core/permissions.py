from dataclasses import dataclass


@dataclass(frozen=True)
class PermissionDefinition:
    code: str
    name: str
    module: str


SYSTEM_ADMIN_ROLE_NAME = "Quản trị hệ thống"
INTERNAL_SHIPPER_ROLE_NAME = "Shipper nội bộ"


PERMISSIONS = [
    PermissionDefinition("supplier_debts.view", "Xem công nợ nhà cung cấp", "Công nợ nhà cung cấp"),
    PermissionDefinition("supplier_debts.manage", "Quản lý nhà cung cấp và phiếu công nợ", "Công nợ nhà cung cấp"),
    PermissionDefinition("supplier_debts.pay", "Thanh toán và hoàn tác công nợ nhà cung cấp", "Công nợ nhà cung cấp"),
    PermissionDefinition("dashboard.view", "Xem tổng quan", "Tổng quan"),
    PermissionDefinition("customers.view", "Xem khách hàng", "Khách hàng"),
    PermissionDefinition("customers.create", "Thêm khách hàng", "Khách hàng"),
    PermissionDefinition("customers.update", "Sửa khách hàng", "Khách hàng"),
    PermissionDefinition("customers.delete", "Xóa khách hàng", "Khách hàng"),
    PermissionDefinition("products.view", "Xem sản phẩm", "Sản phẩm"),
    PermissionDefinition("products.create", "Thêm sản phẩm", "Sản phẩm"),
    PermissionDefinition("products.update", "Sửa sản phẩm", "Sản phẩm"),
    PermissionDefinition("products.delete", "Xóa sản phẩm", "Sản phẩm"),
    PermissionDefinition("product_categories.view", "Xem nhóm sản phẩm", "Nhóm sản phẩm"),
    PermissionDefinition("product_categories.create", "Thêm nhóm sản phẩm", "Nhóm sản phẩm"),
    PermissionDefinition("product_categories.update", "Sửa nhóm sản phẩm", "Nhóm sản phẩm"),
    PermissionDefinition("product_categories.delete", "Xóa nhóm sản phẩm", "Nhóm sản phẩm"),
    PermissionDefinition("invoices.view", "Xem hóa đơn", "Hóa đơn"),
    PermissionDefinition("invoices.create", "Tạo hóa đơn", "Hóa đơn"),
    PermissionDefinition("invoices.update", "Sửa hóa đơn", "Hóa đơn"),
    PermissionDefinition("invoices.delete", "Xóa hóa đơn", "Hóa đơn"),
    PermissionDefinition("invoices.cancel", "Hủy hóa đơn", "Hóa đơn"),
    PermissionDefinition("invoices.history", "Xem lịch sử hóa đơn", "Hóa đơn"),
    PermissionDefinition("invoices.print", "In hóa đơn", "Hóa đơn"),
    PermissionDefinition("invoices.audit", "Gán nhãn audit hóa đơn", "Hóa đơn"),
    PermissionDefinition("shipping.claim", "Nhận đơn ship trong ngày", "Giao hàng"),
    PermissionDefinition("ahamove.manage", "Quản lý và bàn giao đơn AHAMOVE", "AHAMOVE"),
    PermissionDefinition("retail_orders.manage", "Quản lý Đơn khách lẻ (chuyển khoản và gán Khách lẻ)", "AHAMOVE"),
    PermissionDefinition("shipping.manage", "Quản lý và bàn giao đơn ship", "Giao hàng"),
    PermissionDefinition("shipping.recall", "Thu hồi đơn ship nội bộ", "Giao hàng"),
    PermissionDefinition("internal_cod_collections.manage", "Thu tiền Ship Nội Bộ và xem lịch sử thu COD", "Quản lý tiền COD"),
    PermissionDefinition("order_reconciliation.manage", "Kiểm kê đơn và thu tiền", "Quản lý tiền COD"),
    PermissionDefinition("shippers.view", "Xem shipper nội bộ", "Giao hàng"),
    PermissionDefinition("shippers.create", "Thêm shipper nội bộ", "Giao hàng"),
    PermissionDefinition("shippers.update", "Sửa shipper nội bộ", "Giao hàng"),
    PermissionDefinition("shippers.delete", "Khóa shipper nội bộ", "Giao hàng"),
    PermissionDefinition("reports.view", "Xem báo cáo", "Báo cáo"),
    PermissionDefinition("reports.sold_products.view", "Xem báo cáo hàng hóa bán được", "Báo cáo"),
    PermissionDefinition("extra_charges.view", "Xem cấu hình phụ phí", "Phụ phí"),
    PermissionDefinition("extra_charges.update", "Sửa cấu hình phụ phí", "Phụ phí"),
    PermissionDefinition("users.view", "Xem người dùng", "Người dùng & phân quyền"),
    PermissionDefinition("users.create", "Thêm người dùng", "Người dùng & phân quyền"),
    PermissionDefinition("users.update", "Sửa người dùng", "Người dùng & phân quyền"),
    PermissionDefinition("users.reset_password", "Reset mật khẩu người dùng", "Người dùng & phân quyền"),
    PermissionDefinition("users.delete", "Xóa người dùng", "Người dùng & phân quyền"),
    PermissionDefinition("roles.view", "Xem role", "Người dùng & phân quyền"),
    PermissionDefinition("roles.create", "Thêm role", "Người dùng & phân quyền"),
    PermissionDefinition("roles.update", "Sửa role và phân quyền", "Người dùng & phân quyền"),
    PermissionDefinition("roles.delete", "Xóa role", "Người dùng & phân quyền"),
]

ALL_PERMISSION_CODES = {permission.code for permission in PERMISSIONS}
