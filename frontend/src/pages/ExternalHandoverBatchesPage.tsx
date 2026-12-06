import { InvoicePreviewButton } from "../components/InvoicePreviewButton";
import { Banknote, Boxes, CheckCircle2, Edit2, Eye, HandCoins, RefreshCw, RotateCcw, Truck } from "lucide-react";
import { useEffect, useState } from "react";

import { ExternalHandoverBatchEditModal } from "../components/ExternalHandoverBatchEditModal";
import { api } from "../api/client";
import { DateRangePicker } from "../components/DateRangePicker";
import { EmptyState } from "../components/EmptyState";
import { Modal } from "../components/Modal";
import { ToastNotification } from "../components/ToastNotification";
import type { ExternalHandoverBatch } from "../types";
import { money, numberText, todayInputValue, utcDateTime } from "../utils/format";

export function ExternalHandoverBatchesPage() {
  const today = todayInputValue();
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [batches, setBatches] = useState<ExternalHandoverBatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<ExternalHandoverBatch | null>(null);
  const [viewing, setViewing] = useState<ExternalHandoverBatch | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  async function load(from = fromDate, to = toDate) {
    setLoading(true);
    setError("");
    try {
      setBatches(await api.shipManagement.externalBatches(from, to));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được danh sách bảng kê");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(fromDate, toDate); }, []);

  function changeDateRange(selectedFromDate: string, selectedToDate: string) {
    setFromDate(selectedFromDate);
    setToDate(selectedToDate);
    const rangeIsComplete = Boolean(selectedFromDate && selectedToDate);
    const rangeWasCleared = !selectedFromDate && !selectedToDate;
    if (rangeIsComplete || rangeWasCleared) void load(selectedFromDate, selectedToDate);
  }

  function openEdit(batch: ExternalHandoverBatch) {
    setError("");
    setEditing(batch);
  }

  async function openView(batch: ExternalHandoverBatch) {
    setError("");
    try {
      setViewing(await api.shipManagement.externalBatch(batch.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được chi tiết bảng kê");
    }
  }

  async function cancelBatch(batch: ExternalHandoverBatch) {
    if (batch.is_reconciled) {
      setError("Bảng kê đã kiểm kê và nhận tiền, không thể hủy");
      return;
    }
    if (!window.confirm(`Hủy bàn giao ${batch.code}? Toàn bộ đơn trong bảng kê sẽ trở lại danh sách chưa audit.`)) return;
    setSaving(true);
    setError("");
    try {
      await api.shipManagement.cancelExternalBatch(batch.id);
      setToast(`Đã hủy bàn giao ${batch.code}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không hủy được bảng kê");
    } finally {
      setSaving(false);
    }
  }

  const viewingSummaryItems = viewing
    ? (viewing.items.some((item) => item.is_active) ? viewing.items.filter((item) => item.is_active) : viewing.items)
    : [];
  const viewingGoodsTotal = viewingSummaryItems.reduce((sum, item) => sum + Number(item.invoice.total_amount), 0);
  const viewingActualAdvance = viewing ? Number(viewing.transfer_amount) + Number(viewing.cash_amount) : 0;

  return <div className="page-stack shipping-claim-page external-batches-page">
    <section className="toolbar shipping-toolbar">
      <div className="shipping-toolbar-copy"><h2 className="toolbar-title"><Truck size={20}/>Bảng kê Ship Ngoài</h2><span className="field-hint">Xem và điều chỉnh các phiên đã bàn giao cho ship ngoài.</span></div>
      <span className="toolbar-spacer"/>
      <DateRangePicker from={fromDate} to={toDate} onChange={changeDateRange}/>
      <button className="secondary-button" disabled={loading || saving} onClick={() => void load()}><RefreshCw size={17}/>Làm mới</button>
    </section>
    {error ? <div className="alert error">{error}</div> : null}
    <section className="table-panel">
      <table className="data-table external-batches-table"><thead><tr><th>Mã bảng kê</th><th>Thời điểm bàn giao</th><th>Người bàn giao</th><th>Số đơn</th><th>Hình thức ứng</th><th className="numeric">Tiền ship ứng</th><th className="numeric">Tiền ứng thực tế</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
        <tbody>{batches.map((batch) => {
          const activeCount = batch.items.filter((item) => item.is_active).length;
          const actual = Number(batch.transfer_amount) + Number(batch.cash_amount);
          return <tr key={batch.id}>
            <td className="code-cell">{batch.code}</td><td>{utcDateTime(batch.handed_over_at)}</td><td>{batch.created_by_name || "—"}</td><td>{activeCount}</td>
            <td>{batch.advance_method === "transfer" ? "Chuyển khoản" : batch.advance_method === "cash" ? "Tiền mặt" : "Kết hợp"}</td>
            <td className="numeric">{numberText(batch.advance_amount)}</td><td className="numeric">{numberText(actual)}</td>
            <td>{batch.is_reconciled ? <span className="status-badge active"><CheckCircle2 size={14}/>Đã kiểm kê</span> : <span className={`status-badge ${batch.status}`}>{batch.status === "active" ? "Đang hiệu lực" : "Đã hủy"}</span>}</td>
            <td className="row-actions"><button className="icon-button" onClick={() => void openView(batch)} aria-label={`Xem ${batch.code}`}><Eye size={16}/></button>{batch.status === "active" && !batch.is_reconciled ? <><button className="icon-button" onClick={() => void openEdit(batch)} aria-label={`Sửa ${batch.code}`}><Edit2 size={16}/></button><button className="icon-button danger" disabled={saving} onClick={() => void cancelBatch(batch)} aria-label={`Hủy ${batch.code}`}><RotateCcw size={16}/></button></> : null}</td>
          </tr>;
        })}</tbody>
      </table>
      {!loading && batches.length === 0 ? <EmptyState title="Chưa có bảng kê Ship Ngoài" description="Không có phiên bàn giao trong khoảng ngày đã chọn."/> : null}
      {loading ? <EmptyState title="Đang tải bảng kê"/> : null}
    </section>

    {viewing ? <Modal title={`Chi tiết ${viewing.code}`} className="external-batch-detail-modal" onClose={() => setViewing(null)}>
      <div className="page-stack external-batch-detail">
        <div className="external-batch-detail-meta"><span>Bàn giao lúc <strong>{utcDateTime(viewing.handed_over_at)}</strong></span><span>Người bàn giao <strong>{viewing.created_by_name || "Không rõ"}</strong></span>{viewing.is_reconciled ? <span className="status-badge active"><CheckCircle2 size={14}/>Đã kiểm kê · đã khóa</span> : <span className={`status-badge ${viewing.status}`}>{viewing.status === "active" ? "Đang hiệu lực" : "Đã hủy"}</span>}</div>
        <section className="external-batch-detail-summary">
          <article><span className="detail-summary-icon"><Boxes size={22}/></span><small>Tổng số đơn</small><strong>{viewingSummaryItems.length} đơn</strong></article>
          <article><span className="detail-summary-icon"><Banknote size={22}/></span><small>Tổng tiền hàng</small><strong>{money(viewingGoodsTotal)}</strong></article>
          <article><span className="detail-summary-icon"><Truck size={22}/></span><small>Tiền ship thực tế</small><strong>{money(viewing.shipping_fee)}</strong></article>
          <article className="highlight"><span className="detail-summary-icon"><HandCoins size={22}/></span><small>Tiền ship ứng</small><strong>{money(viewing.advance_amount)}</strong></article>
          <article><span className="detail-summary-icon"><HandCoins size={22}/></span><small>Tiền ứng thực tế</small><strong>{money(viewingActualAdvance)}</strong><em>{viewing.advance_method === "transfer" ? "Chuyển khoản" : viewing.advance_method === "cash" ? "Tiền mặt" : "Chuyển khoản & Tiền mặt"}</em></article>
        </section>
        <div className="external-batch-detail-table"><table className="data-table"><thead><tr><th>Mã hóa đơn</th><th>Khách hàng</th><th>Địa chỉ giao hàng</th><th>Thanh toán</th><th className="numeric">Tổng tiền</th><th>Trạng thái trong phiên</th></tr></thead><tbody>{viewing.items.map((item) => <tr key={item.id} className={!item.is_active ? "removed-batch-item" : ""}><td><InvoicePreviewButton invoice={item.invoice}/></td><td>{item.invoice.customer?.name || "Khách lẻ"}</td><td className="external-batch-address">{item.invoice.customer?.address || "Chưa có địa chỉ"}</td><td>{item.invoice.is_paid_by_transfer ? <span className="invoice-payment-badge">Đã chuyển khoản</span> : <span className="invoice-cod-badge">COD</span>}</td><td className="numeric">{numberText(item.invoice.total_amount)}</td><td><span className={`status-badge ${item.is_active ? "active" : "cancelled"}`}>{item.is_active ? "Đang trong bảng kê" : "Đã bỏ / hủy"}</span></td></tr>)}</tbody></table></div>
        <div className="form-actions"><button className="secondary-button" onClick={() => setViewing(null)}>Đóng</button></div>
      </div>
    </Modal> : null}

    {editing ? <ExternalHandoverBatchEditModal key={editing.id} batchId={editing.id} batchApi={api.shipManagement} onClose={() => setEditing(null)} onSaved={() => {
      setEditing(null);
      setToast("Đã cập nhật bảng kê bàn giao");
      void load();
    }}/> : null}
    {toast ? <ToastNotification title="Thành công" message={toast} variant="success" duration={3600} onClose={() => setToast(null)}/> : null}
  </div>;
}
