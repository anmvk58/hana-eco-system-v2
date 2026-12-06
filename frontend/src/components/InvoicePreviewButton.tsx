import { useState } from "react";
import { createPortal } from "react-dom";

import type { Invoice } from "../types";
import { InvoiceReceiptModal } from "./InvoiceReceiptModal";

export function InvoicePreviewButton({ invoice, code = invoice?.code ?? "", loadInvoice, className = "code-cell order-reconciliation-invoice-link" }: {
  invoice?: Invoice;
  code?: string;
  loadInvoice?: () => Promise<Invoice>;
  className?: string;
}) {
  const [preview, setPreview] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function open() {
    if (loading) return;
    setError("");
    if (invoice) { setPreview(invoice); return; }
    if (!loadInvoice) return;
    setLoading(true);
    try { setPreview(await loadInvoice()); }
    catch (err) { setError(err instanceof Error ? err.message : "Không tải được hóa đơn"); }
    finally { setLoading(false); }
  }

  return <>
    <button className={`shipping-invoice-preview-button ${className}`} type="button" disabled={loading} onClick={() => void open()} aria-label={`Xem hóa đơn ${code}`}>{code}</button>
    {error ? <small className="field-error" role="alert">{error}</small> : null}
    {preview ? createPortal(<InvoiceReceiptModal invoice={preview} onClose={() => setPreview(null)}/>, document.body) : null}
  </>;
}
