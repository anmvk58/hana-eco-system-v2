"""AHAMOVE batch edits through the authorized API, using isolated SQLite."""
import os
import unittest
from decimal import Decimal
from unittest.mock import patch

os.environ["DATABASE_URL"] = "sqlite:///:memory:"

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.api.routers import access_control, ahamove
from app.core.security import hash_password
from app.database import get_db
from app.models import Base, Invoice, InvoiceHistory, Permission, Product, Role, User
from app.models.enums import InvoiceAuditLabel, ExternalAdvanceMethod
from app.models.external_handover_reconciliation import ExternalHandoverBatchReconciliation
from app.schemas.invoice import InvoiceBulkAuditAssign
from app.services import ship_management_service


class AhamoveBatchEditTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.user = User(username="ahamove", display_name="AHAMOVE", password_hash=hash_password("test-password"),
                         roles=[Role(name="AHAMOVE", permissions=[Permission(code="ahamove.manage", name="AHAMOVE", module="AHAMOVE")])])
        self.other = User(username="other", display_name="Other", password_hash=hash_password("test-password"))
        self.product = Product(code="P", name="Sản phẩm", unit="kg", stock_quantity=20, sale_price=100000)
        self.invoices = [Invoice(code=f"HD-TEST-{i}", subtotal=100000, total_amount=100000) for i in range(4)]
        self.db.add_all([self.user, self.other, self.product, *self.invoices])
        self.db.commit()
        self.ids = [invoice.id for invoice in self.invoices]
        ship_management_service.handover_invoices(self.db, InvoiceBulkAuditAssign(
            invoice_ids=self.ids[:2], audit_label="external_shipper",
            external_handoff={"advance_method": "transfer", "shipping_fee": 10000, "transfer_amount": 190000},
        ), self.user)
        self.batch = ship_management_service.list_batches(self.db, None, None)[0]
        self.path = f"/api/ahamove/external-handover-batches/{self.batch['id']}"
        app = FastAPI()
        app.include_router(access_control.router, prefix="/api")
        app.include_router(ahamove.router, prefix="/api")
        app.dependency_overrides[get_db] = lambda: self.db
        self.client = TestClient(app)
        self.headers = self.login("ahamove")

    def login(self, username):
        response = self.client.post("/api/auth/login", json={"username": username, "password": "test-password"})
        self.assertEqual(response.status_code, 200)
        return {"Authorization": "Bearer " + response.json()["access_token"]}

    def tearDown(self):
        self.client.close()
        self.db.close()
        self.engine.dispose()

    def payload(self, ids=None):
        return {"invoice_ids": ids if ids is not None else [self.ids[1], self.ids[2]],
                "external_handoff": {"advance_method": "mixed", "shipping_fee": "10000", "transfer_amount": "120000", "cash_amount": "70000"}}

    def test_ahamove_only_can_get_edit_and_readd_removed_invoice(self):
        self.assertEqual(self.client.get(self.path, headers=self.headers).status_code, 200)
        lookup = self.client.get('/api/ahamove/unaudited-invoice-by-code', params={'code': self.invoices[2].code}, headers=self.headers)
        self.assertEqual(lookup.status_code, 200)
        self.assertEqual(lookup.json()['id'], self.ids[2])
        response = self.client.put(self.path, headers=self.headers, json=self.payload())
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertEqual({item['invoice_id'] for item in result['items'] if item['is_active']}, {self.ids[1], self.ids[2]})
        self.assertEqual(Decimal(result['advance_amount']), Decimal('190000'))
        self.assertEqual(Decimal(result['transfer_amount']), Decimal('120000'))
        self.assertEqual(Decimal(result['cash_amount']), Decimal('70000'))
        self.assertEqual(result['transfer_note'], '120,000')
        self.assertEqual(result['cash_note'], '70,000')
        self.assertIsNone(self.db.get(Invoice, self.ids[0]).audit_label)
        for invoice_id in self.ids[1:3]:
            invoice = self.db.get(Invoice, invoice_id)
            self.assertEqual(invoice.audit_label, InvoiceAuditLabel.external_shipper)
            self.assertEqual(invoice.external_cash_amount, Decimal('70000'))
        self.assertEqual(self.db.get(Product, self.product.id).stock_quantity, Decimal('20'))
        histories = self.db.scalars(select(InvoiceHistory)).all()
        self.assertEqual(len(histories), 5)  # Two handovers plus three edit snapshots.
        response = self.client.put(self.path, headers=self.headers, json=self.payload(self.ids[:2]))
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(len(response.json()['items']), 3)  # Reactivate membership instead of duplicating it.

    def test_unavailable_added_invoice_rejects_entire_edit(self):
        self.invoices[2].audit_label = InvoiceAuditLabel.retail
        self.db.commit()
        response = self.client.put(self.path, headers=self.headers, json=self.payload())
        self.assertEqual(response.status_code, 409)
        result = self.client.get(self.path, headers=self.headers).json()
        self.assertEqual({item['invoice_id'] for item in result['items'] if item['is_active']}, set(self.ids[:2]))
        self.assertEqual(Decimal(result['transfer_amount']), Decimal('190000'))

    def test_reconciled_batch_is_locked(self):
        self.db.add(ExternalHandoverBatchReconciliation(batch_id=self.batch['id'], batch_code=self.batch['code'],
                    invoice_count=2, expected_amount=190000, received_amount=190000, advance_method=ExternalAdvanceMethod.transfer))
        self.db.commit()
        self.assertEqual(self.client.put(self.path, headers=self.headers, json=self.payload()).status_code, 409)

    def test_cancelled_batch_is_locked(self):
        ship_management_service.cancel_batch(self.db, self.batch['id'], self.user)
        self.assertEqual(self.client.put(self.path, headers=self.headers, json=self.payload()).status_code, 409)

    def test_history_failure_rolls_back_membership_and_money(self):
        with patch.object(ship_management_service, 'add_invoice_history', side_effect=RuntimeError('history failure')):
            with self.assertRaises(RuntimeError):
                self.client.put(self.path, headers=self.headers, json=self.payload())
        result = self.client.get(self.path, headers=self.headers).json()
        self.assertEqual({item['invoice_id'] for item in result['items'] if item['is_active']}, set(self.ids[:2]))
        self.assertEqual(Decimal(result['transfer_amount']), Decimal('190000'))
        self.assertIsNone(self.db.get(Invoice, self.ids[2]).audit_label)

    def test_permissions_and_invalid_money_or_empty_batch(self):
        for headers, status in [({}, 401), (self.login('other'), 403)]:
            self.assertEqual(self.client.get(self.path, headers=headers).status_code, status)
            self.assertEqual(self.client.put(self.path, headers=headers, json=self.payload()).status_code, status)
            self.assertEqual(self.client.get('/api/ahamove/unaudited-invoice-by-code', params={'code': self.invoices[2].code}, headers=headers).status_code, status)
        self.assertEqual(self.client.put(self.path, headers=self.headers, json=self.payload([])).status_code, 422)
        payload = self.payload()
        payload['external_handoff']['cash_amount'] = '-1'
        self.assertEqual(self.client.put(self.path, headers=self.headers, json=payload).status_code, 422)

    def test_combined_editor_allows_zero_cash_and_syncs_board_fields(self):
        payload = self.payload(self.ids[:2])
        payload['external_handoff']['cash_amount'] = '0'
        response = self.client.put(self.path, headers=self.headers, json=payload)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()['advance_method'], 'mixed')
        self.assertEqual(response.json()['transfer_note'], '120,000')
        self.assertEqual(response.json()['cash_note'], '0')
        payload['external_handoff']['transfer_amount'] = '0'
        response = self.client.put(self.path, headers=self.headers, json=payload)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()['transfer_note'], '0')
        self.assertEqual(response.json()['cash_note'], '0')
