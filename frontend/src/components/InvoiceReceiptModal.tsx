import { Link } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import type { Invoice } from "../types";
import { InvoiceReceipt } from "./InvoiceReceipt";
import { Modal } from "./Modal";

export function InvoiceReceiptModal({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const { hasPermission } = useAuth();
  return <Modal className="shipping-invoice-preview-modal" title={`Hóa đơn ${invoice.code}`} onClose={onClose}
    titleContent={<>Hóa đơn {hasPermission("invoices.view") ? <Link className="invoice-preview-detail-link" to={`/invoices/${invoice.id}`} target="_blank" rel="noopener noreferrer" title="Mở chi tiết đơn trong tab mới">{invoice.code}</Link> : invoice.code}</>}>
    <div className="shipping-invoice-preview-content"><InvoiceReceipt invoice={invoice}/></div>
  </Modal>;
}
