import { InvoicePreviewButton } from "./InvoicePreviewButton";
import { Banknote, Boxes, Edit2, HandCoins, LoaderCircle, Search, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";

import type { ExternalHandoverBatch, ExternalHandoverBatchUpdatePayload, Invoice } from "../types";
import { formatNumberInput, money, normalizeInvoiceCodeSearch, normalizeNumberInput, numberText } from "../utils/format";
import { Modal } from "./Modal";

type BatchEditApi = {
  externalBatch: (id: number) => Promise<ExternalHandoverBatch>;
  unauditedInvoiceByCode: (code: string) => Promise<Invoice>;
  updateExternalBatch: (id: number, payload: ExternalHandoverBatchUpdatePayload) => Promise<ExternalHandoverBatch>;
};

export function ExternalHandoverBatchEditModal({ batchId, batchApi, onClose, onSaved }: {
  batchId: number;
  batchApi: BatchEditApi;
  onClose: () => void;
  onSaved: (batch: ExternalHandoverBatch) => void;
}) {
  const [addingInvoice, setAddingInvoice] = useState(false);
  const [editing, setEditing] = useState<ExternalHandoverBatch | null>(null);
  const [availableInvoices, setAvailableInvoices] = useState<Invoice[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [invoiceCode, setInvoiceCode] = useState("");
  const [invoiceCodeError, setInvoiceCodeError] = useState("");
  const [shippingFee, setShippingFee] = useState("");
  const [transferAmount, setTransferAmount] = useState<string | null>(null);
  const [cashAmount, setCashAmount] = useState("");
  const [error, setError] = useState("");

  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void batchApi.externalBatch(batchId).then(detail => {
      if (!active) return;
      if (detail.is_reconciled || detail.status !== "active") throw new Error("Bảng kê đã hủy hoặc đã kiểm kê và nhận tiền, không thể chỉnh sửa");
      const currentInvoices = detail.items.filter(item => item.is_active).map(item => item.invoice);
      setEditing(detail);
      setAvailableInvoices(currentInvoices);
      setSelectedIds(currentInvoices.map(invoice => invoice.id));
      setShippingFee(String(detail.shipping_fee));
      setTransferAmount(detail.transfer_note != null ? String(detail.transfer_amount) : null);
      setCashAmount(String(detail.cash_amount));
    }).catch(err => { if (active) setError(err instanceof Error ? err.message : "Không tải được bảng kê"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [batchId, batchApi]);

  async function addInvoiceByCode() {
    const normalizedCode = normalizeInvoiceCodeSearch(invoiceCode).toUpperCase();
    setInvoiceCode(normalizedCode);
    if (!normalizedCode) {
      setInvoiceCodeError("Vui lòng nhập mã hóa đơn");
      return;
    }
    const knownInvoice = availableInvoices.find((invoice) => invoice.code.toUpperCase() === normalizedCode);
    if (knownInvoice && selectedIds.includes(knownInvoice.id)) {
      setInvoiceCodeError("Hóa đơn đã nằm trong bảng kê");
      return;
    }
    if (knownInvoice) {
      setSelectedIds((ids) => [...ids, knownInvoice.id]);
      setInvoiceCode("");
      setInvoiceCodeError("");
      return;
    }
    setAddingInvoice(true);
    setInvoiceCodeError("");
    try {
      const invoice = await batchApi.unauditedInvoiceByCode(normalizedCode);
      setAvailableInvoices((items) => [...items, invoice]);
      setSelectedIds((ids) => [...ids, invoice.id]);
      setInvoiceCode("");
    } catch (err) {
      setInvoiceCodeError(err instanceof Error ? err.message : "Không thêm được hóa đơn");
    } finally {
      setAddingInvoice(false);
    }
  }

  function removeInvoice(invoiceId: number) {
    setSelectedIds((ids) => ids.filter((id) => id !== invoiceId));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!editing || saving || addingInvoice || selectedIds.length === 0) return;
    setSaving(true);
    setError("");
    try {
      const updated = await batchApi.updateExternalBatch(editing.id, {
        invoice_ids: selectedIds,
        external_handoff: {
          advance_method: "mixed",
          shipping_fee: String(Number(shippingFee || 0)),
          transfer_amount: String(Number(effectiveTransferAmount || 0)),
          cash_amount: String(Number(cashAmount || 0)),
        },
      });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không cập nhật được bảng kê");
    } finally {
      setSaving(false);
    }
  }

  const selectedInvoices = availableInvoices.filter((invoice) => selectedIds.includes(invoice.id));
  const selectedGoodsTotal = selectedInvoices.reduce((sum, invoice) => sum + Number(invoice.total_amount), 0);
  const codTotal = selectedInvoices.reduce((sum, invoice) => sum + (invoice.is_paid_by_transfer ? 0 : Number(invoice.total_amount)), 0);
  const calculatedAdvance = codTotal - Number(shippingFee || 0);
  const effectiveTransferAmount = transferAmount ?? String(calculatedAdvance);
  function changeShippingFee(value: string) {
    const normalized = normalizeNumberInput(value, false);
    setShippingFee(normalized);
  }

  if (!editing) return <Modal title="Cập nhật bảng kê" className="external-batch-edit-modal" onClose={onClose}>
    <div className="external-batch-edit-form-wide">{loading ? <p role="status">Đang tải bảng kê...</p> : <div className="alert error" role="alert">{error}</div>}</div>
  </Modal>;
  return (
    <Modal title={`Cập nhật ${editing.code}`} className="external-batch-edit-modal" onClose={() => !saving && !addingInvoice && onClose()}>
      <form className="external-batch-edit-form-wide" onSubmit={(event) => void submit(event)}>
        {error ? <div className="alert error" role="alert">{error}</div> : null}
        <fieldset disabled={saving || addingInvoice} style={{ display: "grid", gap: 10, border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <section className="external-batch-detail-summary external-batch-edit-summary">
          <article><span className="detail-summary-icon"><Boxes size={22}/></span><small>Tổng số đơn</small><strong>{selectedIds.length} đơn</strong></article>
          <article><span className="detail-summary-icon"><Banknote size={22}/></span><small>Tổng tiền hàng</small><strong>{money(selectedGoodsTotal)}</strong></article>
          <article><span className="detail-summary-icon"><Banknote size={22}/></span><small>Tổng tiền COD</small><strong>{money(codTotal)}</strong></article>
          <article className="highlight"><span className="detail-summary-icon"><HandCoins size={22}/></span><small>Tiền ship ứng</small><strong>{money(calculatedAdvance)}</strong></article>
        </section>
        <div className="external-batch-edit-workspace">
          <section className="external-batch-orders-panel">
            <header><span><strong>Danh sách hóa đơn</strong><small>{selectedIds.length} đơn đang trong bảng kê</small></span></header>
            <label>Thêm hóa đơn bằng mã<div className="external-batch-code-entry"><Search size={17}/><input value={invoiceCode} onChange={(event) => { setInvoiceCode(event.target.value); setInvoiceCodeError(""); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void addInvoiceByCode(); } }} placeholder="Nhập hoặc quét mã rồi nhấn Enter" autoComplete="off"/><button className="secondary-button" type="button" disabled={addingInvoice} onClick={() => void addInvoiceByCode()}>{addingInvoice ? <LoaderCircle className="loading-spinner" size={16}/> : "Thêm"}</button></div>{invoiceCodeError ? <span className="field-error">{invoiceCodeError}</span> : null}</label>
            <div className="external-batch-order-columns" aria-hidden="true"><span>Mã đơn</span><span>Khách hàng</span><span>Địa chỉ</span><span>Thanh toán</span><span>Thành tiền</span><span/></div>
            <div className="external-batch-invoice-picker">
              {selectedInvoices.map((invoice) => <article key={invoice.id} className="batch-invoice-row selected"><strong className="batch-invoice-code"><InvoicePreviewButton invoice={invoice} className="order-reconciliation-invoice-link"/></strong><span className="batch-invoice-customer">{invoice.customer?.name || "Khách lẻ"}</span><small className="batch-invoice-address">{invoice.customer?.address || "Chưa có địa chỉ"}</small><span className="batch-invoice-payment">{invoice.is_paid_by_transfer ? <span className="invoice-payment-badge">Đã chuyển khoản</span> : <span className="invoice-cod-badge">COD</span>}</span><strong className="batch-invoice-amount">{numberText(invoice.total_amount)}</strong><button className="icon-button danger" type="button" onClick={() => removeInvoice(invoice.id)} aria-label={`Bỏ ${invoice.code}`}><X size={16}/></button></article>)}
            </div>
          </section>
          <section className="external-batch-finance-panel">
            <header><span><strong>Thông tin tiền bàn giao</strong><small>Điều chỉnh phí ship và tiền ứng thực tế</small></span></header>
            <div className="external-batch-finance-fields">
              <label>Phí ship thực tế<input required inputMode="numeric" value={formatNumberInput(shippingFee, false)} onChange={(event) => changeShippingFee(event.target.value)}/></label>
              <label>Hình thức ứng<select value="mixed" disabled><option value="mixed">Chuyển khoản &amp; Tiền mặt</option></select></label>
              <label>Tiền chuyển khoản<input required inputMode="numeric" value={formatNumberInput(effectiveTransferAmount, false)} onChange={(event) => setTransferAmount(normalizeNumberInput(event.target.value, false))}/></label>
              <label>Tiền mặt<input required inputMode="numeric" value={formatNumberInput(cashAmount, false)} onChange={(event) => setCashAmount(normalizeNumberInput(event.target.value, false))}/></label>
            </div>
            <div className="external-batch-advance-result"><small>Tiền ship ứng sau điều chỉnh</small><strong>{money(calculatedAdvance)}</strong></div>
          </section>
        </div>
        {selectedIds.length === 0 ? <div className="alert error">Bảng kê phải còn ít nhất một đơn. Nếu muốn bỏ toàn bộ, hãy dùng chức năng Hủy bàn giao.</div> : null}
        </fieldset>
        <div className="form-actions external-batch-edit-actions"><button type="button" className="secondary-button" disabled={saving || addingInvoice} onClick={onClose}>Đóng</button><button className="primary-button" disabled={saving || addingInvoice || selectedIds.length === 0}>{saving ? <LoaderCircle className="loading-spinner" size={17}/> : <Edit2 size={17}/>}Lưu thay đổi</button></div>
      </form>
    </Modal>
  );
}
