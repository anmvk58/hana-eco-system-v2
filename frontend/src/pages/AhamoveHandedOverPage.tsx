import { CheckCircle2, Columns3, Edit2, LoaderCircle, PackageCheck, RefreshCw, RotateCcw, Truck } from "lucide-react";
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";

import { ExternalHandoverBatchEditModal } from "../components/ExternalHandoverBatchEditModal";
import { api } from "../api/client";
import { DateRangePicker } from "../components/DateRangePicker";
import { ToastNotification } from "../components/ToastNotification";
import { EmptyState } from "../components/EmptyState";
import { InvoiceReceipt } from "../components/InvoiceReceipt";
import { Modal } from "../components/Modal";
import type { ExternalHandoverBatch } from "../types";
import { money, numberText, todayInputValue } from "../utils/format";
import "./AhamoveHandedOverPage.css";

type CompletionProps = {
  transferNote: string;
  cashNote: string;
  completed: boolean;
  disabled: boolean;
  saving: boolean;
  error: string;
  onTransferChange: (value: string) => void;
  onCashChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onMissingNote: () => void;
};

export function AhamoveBatchCompletionForm(props: CompletionProps) {
  function changeNote(event: ChangeEvent<HTMLInputElement>, onChange: (value: string) => void) {
    const input = event.currentTarget;
    const value = input.value;
    // These fields also accept free-text notes; only group whole-number amounts.
    if (!/^\d[\d,]*$/.test(value)) {
      onChange(value);
      return;
    }
    const digits = value.replace(/,/g, "");
    const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const digitsBeforeCaret = value.slice(0, input.selectionStart ?? value.length).replace(/,/g, "").length;
    let caret = 0;
    let count = 0;
    while (caret < formatted.length && count < digitsBeforeCaret) {
      if (formatted[caret] !== ",") count += 1;
      caret += 1;
    }
    onChange(formatted);
    requestAnimationFrame(() => {
      if (document.activeElement === input) input.setSelectionRange(caret, caret);
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (props.disabled || props.completed || props.saving) return;
    if (!(props.transferNote.trim() || props.cashNote.trim())) {
      props.onMissingNote();
      return;
    }
    props.onSubmit(event);
  }
  return <form className="ahamove-inline-completion" onSubmit={submit}>
    <div className="ahamove-payment-note-fields">
      <input type="text" placeholder="Chuyển khoản" aria-label="Ghi chú Chuyển khoản" autoComplete="off" maxLength={1000} value={props.transferNote} onFocus={event => event.currentTarget.select()} onChange={event => changeNote(event, props.onTransferChange)} readOnly={props.completed} disabled={props.disabled}/>
      <input type="text" placeholder="Tiền mặt" aria-label="Ghi chú Tiền mặt" autoComplete="off" maxLength={1000} value={props.cashNote} onFocus={event => event.currentTarget.select()} onChange={event => changeNote(event, props.onCashChange)} readOnly={props.completed} disabled={props.disabled}/>
    </div>
    <button className="primary-button" type="submit" disabled={props.disabled || props.completed || props.saving}>{props.saving ? <LoaderCircle size={15} className="loading-spinner"/> : <CheckCircle2 size={15}/>}Hoàn thành</button>
    {props.error ? <p className="ahamove-completion-error" role="alert">{props.error}</p> : null}
  </form>;
}

export function AhamoveBatchColumn({ batch, disabled = false, onComplete, onMissingNote, onCancel, onPreviewInvoice, onEdit, onCopyPhone }: { batch: ExternalHandoverBatch; disabled?: boolean; onMissingNote: () => void; onPreviewInvoice: (invoiceId: number) => void; onCopyPhone: (phone: string) => void; onEdit: (batch: ExternalHandoverBatch) => void; onCancel: (batch: ExternalHandoverBatch) => Promise<void>; onComplete: (batch: ExternalHandoverBatch, transferNote: string, cashNote: string) => Promise<void> }) {
  const items = batch.items.filter(item => item.is_active && !item.invoice.deleted_at);
  const [transferNote, setTransferNote] = useState(batch.transfer_note ?? (batch.handover_status === "completed" ? "" : numberText(batch.advance_amount)));
  const [cashNote, setCashNote] = useState(batch.cash_note || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const completed = batch.handover_status === "completed";

  useEffect(() => {
    setTransferNote(batch.transfer_note ?? (completed ? "" : numberText(batch.advance_amount)));
    setCashNote(batch.cash_note || "");
  }, [batch.transfer_note, batch.cash_note, batch.advance_amount, completed]);

  async function complete(event: FormEvent) {
    event.preventDefault();
    if (disabled || saving || completed || !(transferNote.trim() || cashNote.trim())) return;
    setSaving(true);
    setError("");
    try { await onComplete(batch, transferNote.trim(), cashNote.trim()); }
    catch (err) { setError(err instanceof Error ? err.message : "Không hoàn thành được tập bàn giao"); }
    finally { setSaving(false); }
  }

  return <section className="ahamove-batch-column" aria-labelledby={`ahamove-batch-${batch.id}`}>
    <header className="ahamove-batch-heading">
      <div className="ahamove-batch-title"><span className="ahamove-batch-icon"><Truck size={18}/></span><h2 id={`ahamove-batch-${batch.id}`}>{batch.code} <span className="ahamove-batch-order-count">({items.length} Đơn)</span></h2><span className={`ahamove-batch-status ${batch.handover_status || "created"}`}>{completed ? "Hoàn thành" : "Tạo mới"}</span></div>
      <div className="ahamove-batch-finance"><span>Tiền ship<strong>{money(batch.shipping_fee)}</strong></span><span>Số tiền cần ứng<strong>{money(batch.advance_amount)}</strong></span></div>
      <div className="ahamove-batch-note-preview"><AhamoveBatchCompletionForm transferNote={transferNote} cashNote={cashNote} completed={completed} disabled={disabled || saving} saving={saving} error={error} onMissingNote={onMissingNote} onTransferChange={setTransferNote} onCashChange={setCashNote} onSubmit={event => void complete(event)}/></div>
      {batch.note ? <p className="ahamove-legacy-note">{batch.note}</p> : null}
      {batch.is_reconciled ? <span className="ahamove-batch-reconciled"><CheckCircle2 size={13}/>Đã kiểm kê</span> : null}
    </header>
    <div className="ahamove-batch-addresses" role="region" aria-label={`Thông tin đơn hàng tập ${batch.code}`} tabIndex={0}>
      {items.length > 0 ? <ul>{items.map(({ id, invoice }, index) => <li key={id}>
        <span className="ahamove-batch-order-number" aria-label={`Đơn thứ ${index + 1}`}>{index + 1}</span>
        <div className="ahamove-batch-order-info">
          <div className="ahamove-batch-order-address"><span>{invoice.customer?.address || "-"}</span></div>
          <div className="ahamove-batch-order-customer"><span>{invoice.customer?.name ?? "Khách lẻ"}</span>{invoice.customer?.phone ? <><span className="ahamove-batch-customer-separator" aria-hidden="true">|</span><button type="button" className="ahamove-batch-customer-phone" title="Bấm để sao chép số điện thoại" aria-label={`Sao chép SĐT ${invoice.customer.phone}`} onClick={() => onCopyPhone(invoice.customer?.phone ?? "")}>{invoice.customer.phone}</button></> : null}</div>
          <div className="ahamove-batch-order-badges">
            <button className="shipping-invoice-preview-button ship-management-order-code ahamove-batch-invoice-code" type="button" onClick={() => onPreviewInvoice(invoice.id)} aria-label={`Xem hóa đơn ${invoice.code}`}>{invoice.code}</button>
            <span className="ahamove-batch-amount">{numberText(invoice.total_amount).replace(/,/g, ".")}đ</span>
            {invoice.is_paid_by_transfer ? <span className="ahamove-batch-transfer" title="Đã chuyển khoản">CK</span> : null}
          </div>
        </div>
      </li>)}</ul> : <EmptyState title="Không còn đơn trong tập" description="Các đơn đã được gỡ hoặc xóa khỏi danh sách."/>}
    </div>
    <footer className="ahamove-batch-footer"><button type="button" className="secondary-button" disabled={disabled || saving || batch.is_reconciled || batch.status !== "active"} title={batch.is_reconciled ? "Tập đã kiểm kê và nhận tiền, không thể chỉnh sửa" : "Chỉnh sửa đơn và tiền thực tế"} aria-label={`Chỉnh sửa tập ${batch.code}`} onClick={() => onEdit(batch)}><Edit2 size={16}/>Chỉnh sửa</button><button type="button" className="secondary-button danger-button" disabled={disabled || saving || batch.is_reconciled || batch.status !== "active"} title={batch.is_reconciled ? "Tập đã kiểm kê và nhận tiền, không thể hủy" : "Hủy bàn giao và đưa các đơn về trạng thái chưa audit"} aria-label={`Hủy tập ${batch.code}`} onClick={() => void onCancel(batch)}><RotateCcw size={16}/>Hủy</button></footer>
  </section>;
}

export function AhamoveHandedOverPage() {
  const today = todayInputValue();
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [batches, setBatches] = useState<ExternalHandoverBatch[]>([]);
  const [editingBatchId, setEditingBatchId] = useState<number | null>(null);
  const [receiptInvoiceId, setReceiptInvoiceId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "completed" | "created">("created");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingBatchId, setSavingBatchId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ title: string; message: string; variant: "success" | "warning" } | null>(null);
  const requestVersion = useRef(0);

  async function load() {
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    try {
      const data = await api.ahamove.externalBatches(fromDate, toDate);
      if (version === requestVersion.current) setBatches(data.filter(batch => batch.status === "active"));
    } catch (err) {
      if (version === requestVersion.current) {
        setBatches([]);
        setError(err instanceof Error ? err.message : "Không tải được các tập đơn đã bàn giao");
      }
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  useEffect(() => {
    if ((fromDate && toDate) || (!fromDate && !toDate)) void load();
    return () => { requestVersion.current += 1; };
  }, [fromDate, toDate]);

  async function completeBatch(batch: ExternalHandoverBatch, transferNote: string, cashNote: string) {
    setSavingBatchId(batch.id);
    try {
      const updated = await api.ahamove.completeBatch(batch.id, transferNote, cashNote, batch.note ?? null);
      setBatches(current => current.map(item => item.id === updated.id ? updated : item));
      setToast({ title: "Đã hoàn thành tập bàn giao", message: "Ghi chú chuyển khoản và tiền mặt đã được lưu.", variant: "success" });
    } finally { setSavingBatchId(null); }
  }

  async function cancelBatch(batch: ExternalHandoverBatch) {
    if (savingBatchId !== null || batch.is_reconciled || batch.status !== "active") return;
    if (!window.confirm(`Hủy tập bàn giao ${batch.code}? Toàn bộ đơn trong tập sẽ quay về trạng thái chưa audit.`)) return;
    setSavingBatchId(batch.id);
    setError("");
    try {
      await api.ahamove.cancelBatch(batch.id);
      setBatches(current => current.filter(item => item.id !== batch.id));
      setToast({ title: "Đã hủy tập bàn giao", message: `Các đơn trong tập ${batch.code} đã quay về trạng thái chưa audit.`, variant: "success" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không hủy được tập bàn giao");
    } finally { setSavingBatchId(null); }
  }

  async function copyPhone(phone: string) {
    if (!phone) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(phone);
      } else {
        const input = document.createElement("textarea");
        input.value = phone;
        input.style.position = "fixed";
        input.style.opacity = "0";
        const previousFocus = document.activeElement;
        document.body.appendChild(input);
        try {
          input.focus();
          input.select();
          if (!document.execCommand("copy")) throw new Error("Không sao chép được");
        } finally {
          input.remove();
          if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
        }
      }
      setToast({ title: "Đã sao chép SĐT", message: phone, variant: "success" });
    } catch {
      setToast({ title: "Không sao chép được SĐT", message: "Vui lòng thử lại.", variant: "warning" });
    }
  }

  const visibleBatches = batches.filter(batch => statusFilter === "all" || (batch.handover_status || "created") === statusFilter);
  const receiptInvoice = visibleBatches.flatMap(batch => batch.items).find(item => item.is_active && !item.invoice.deleted_at && item.invoice.id === receiptInvoiceId)?.invoice;
  const orderCount = visibleBatches.reduce((sum, batch) => sum + batch.items.filter(item => item.is_active && !item.invoice.deleted_at).length, 0);
  return <div className="page-stack ahamove-handed-over-page">
    <section className="toolbar ahamove-board-toolbar">
      <div className="ahamove-status-filters" role="group" aria-label="Lọc trạng thái tập bàn giao">
        {([{ value: "all", label: "Tất cả" }, { value: "completed", label: "Hoàn thành" }, { value: "created", label: "Tạo mới" }] as const).map(filter => <button key={filter.value} type="button" aria-pressed={statusFilter === filter.value} className={statusFilter === filter.value ? "active" : ""} disabled={savingBatchId !== null} onClick={() => setStatusFilter(filter.value)}>{filter.label}<span>{batches.filter(batch => filter.value === "all" || (batch.handover_status || "created") === filter.value).length}</span></button>)}
      </div>
      <div className="ahamove-board-summary" aria-live="polite"><span><Columns3 size={15}/><strong>{visibleBatches.length}</strong> tập bàn giao</span><span><PackageCheck size={15}/><strong>{orderCount}</strong> đơn</span></div>
      <div className="ahamove-board-controls"><DateRangePicker disabled={savingBatchId !== null} from={fromDate} to={toDate} onChange={(from, to) => { setFromDate(from); setToDate(to); }}/><button className="secondary-button" disabled={savingBatchId !== null || loading || Boolean(fromDate) !== Boolean(toDate)} onClick={() => void load()}><RefreshCw size={16} className={loading ? "loading-spinner" : undefined}/>Làm mới</button></div>
    </section>
    {error ? <div role="alert" className="alert error">{error}</div> : null}
    <small className="ahamove-board-hint">Kéo ngang để xem các tập · Cuộn trong mỗi cột để xem đơn</small>
    {loading ? <EmptyState title="Đang tải các tập đơn đã bàn giao..."/> : visibleBatches.length === 0 ? <EmptyState title={statusFilter === "created" ? "Không có tập bàn giao Tạo mới" : statusFilter === "completed" ? "Chưa có tập bàn giao Hoàn thành" : "Chưa có tập đơn đã bàn giao"} description={error ? "Hãy thử làm mới danh sách." : "Không có tập bàn giao phù hợp với trạng thái và khoảng ngày đã chọn."}/> : <div className="ahamove-batch-board" role="region" aria-label="Các tập đơn đã bàn giao" tabIndex={0}>{visibleBatches.map(batch => <AhamoveBatchColumn key={`${batch.id}:${batch.updated_at}:${batch.completed_at || "created"}`} batch={batch} disabled={savingBatchId !== null || editingBatchId !== null} onComplete={completeBatch} onCancel={cancelBatch} onPreviewInvoice={setReceiptInvoiceId} onCopyPhone={phone => void copyPhone(phone)} onEdit={batch => setEditingBatchId(batch.id)} onMissingNote={() => setToast({ title: "Chưa có ghi chú", message: "Vui lòng nhập ghi chú Chuyển khoản hoặc Tiền mặt", variant: "warning" })}/>)}</div>}
    {editingBatchId !== null ? <ExternalHandoverBatchEditModal key={editingBatchId} batchId={editingBatchId} batchApi={api.ahamove} onClose={() => setEditingBatchId(null)} onSaved={updated => {
      setBatches(current => current.map(batch => batch.id === updated.id ? updated : batch));
      setEditingBatchId(null);
      setToast({ title: "Đã cập nhật tập bàn giao", message: "Danh sách đơn và tiền thực tế đã được lưu.", variant: "success" });
    }}/> : null}
    {receiptInvoice ? <Modal className="shipping-invoice-preview-modal" title={`Hóa đơn ${receiptInvoice.code}`} onClose={() => setReceiptInvoiceId(null)}>
      <div className="shipping-invoice-preview-content"><InvoiceReceipt invoice={receiptInvoice}/></div>
    </Modal> : null}
    {toast ? <ToastNotification {...toast} onClose={() => setToast(null)}/> : null}
  </div>;
}
