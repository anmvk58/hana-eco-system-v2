"""Collection history snapshots, using an isolated SQLite database."""
import os
import unittest
from datetime import date, datetime
from decimal import Decimal
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

os.environ["DATABASE_URL"] = "sqlite://"

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.models import Base, Customer, Invoice, Permission, Role, Shipper, User
from app.models.enums import InvoiceAuditLabel
from app.schemas.internal_cod_collection import InternalCodCollectionCreate, InternalCodCollectionSessionRead
from app.services.internal_cod_collection_service import create_session, get_session, list_sessions, get_invoice_receipt


class InternalCodHistoryTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.user = User(username="collector", display_name="Thu ngân")
        self.shipper = Shipper(user=self.user)
        self.customer = Customer(code="KH1", name="Khách hàng", address="12 Nguyễn Huệ")
        self.invoice = Invoice(code="HD-261031-001", customer=self.customer,
                               assigned_shipper=self.shipper, audit_label=InvoiceAuditLabel.internal_shipper,
                               audited_at=datetime(2026, 10, 31, 3), total_amount=150000,
                               subtotal=140000, total_extra_charges=10000)
        self.db.add(self.invoice)
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def collect(self, expression=None):
        return create_session(self.db, InternalCodCollectionCreate(
            shipper_id=self.shipper.id, collection_date=date(2026, 10, 31),
            invoice_ids=[self.invoice.id], amount_expression=expression,
        ), self.user)

    def test_history_preserves_collection_values_after_source_changes(self):
        session = self.collect("  100000 + 50000  ")
        self.customer.address = "Địa chỉ mới"
        self.invoice.total_extra_charges = 20000
        self.db.commit()
        self.db.expire_all()
        for data in [get_session(self.db, session["id"]), *list_sessions(self.db, None, None, None)]:
            result = InternalCodCollectionSessionRead.model_validate(data)
            self.assertEqual(result.amount_expression, "100000 + 50000")
            self.assertEqual(result.items[0].customer_address, "12 Nguyễn Huệ")
            self.assertEqual(result.items[0].total_extra_charges, Decimal("10000"))
            self.assertEqual(result.total_amount, Decimal("150000"))

    def test_expression_is_optional_and_does_not_change_collected_amount(self):
        result = InternalCodCollectionSessionRead.model_validate(self.collect("  "))
        self.assertIsNone(result.amount_expression)
        self.assertEqual(result.total_amount, Decimal("150000"))

    def test_expression_is_informational(self):
        result = InternalCodCollectionSessionRead.model_validate(self.collect("1 + 2"))
        self.assertEqual(result.amount_expression, "1 + 2")
        self.assertEqual(result.total_amount, Decimal("150000"))

    def test_receipt_available_for_internal_invoice_and_collected_history_only(self):
        self.assertEqual(get_invoice_receipt(self.db, self.invoice.id).code, self.invoice.code)
        self.collect()
        self.invoice.audit_label = None
        self.db.commit()
        self.assertEqual(get_invoice_receipt(self.db, self.invoice.id).id, self.invoice.id)
        unrelated = Invoice(code='UNRELATED', subtotal=10, total_amount=10)
        self.db.add(unrelated)
        self.db.commit()
        with self.assertRaises(HTTPException) as caught:
            get_invoice_receipt(self.db, unrelated.id)
        self.assertEqual(caught.exception.status_code, 404)

    def test_deleted_invoice_receipt_is_unavailable(self):
        self.invoice.deleted_at = datetime(2026, 12, 6)
        self.db.commit()
        with self.assertRaises(HTTPException) as caught:
            get_invoice_receipt(self.db, self.invoice.id)
        self.assertEqual(caught.exception.status_code, 404)

    def test_receipt_route_requires_cod_permission(self):
        from app.api.deps import get_current_user
        from app.api.routers.internal_cod_collections import router
        from app.database import get_db
        app = FastAPI()
        app.include_router(router, prefix='/api')
        # Missing permission is denied before DB access.
        app.dependency_overrides[get_current_user] = lambda: self.user
        app.dependency_overrides[get_db] = lambda: self.db
        with TestClient(app) as client:
            response = client.get(f'/api/internal-cod-collections/invoices/{self.invoice.id}/receipt')
            self.assertEqual(response.status_code, 403)
            self.user.roles = [Role(name='COD', permissions=[Permission(code='internal_cod_collections.manage', name='COD', module='COD')])]
            self.db.commit()
            response = client.get(f'/api/internal-cod-collections/invoices/{self.invoice.id}/receipt')
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()['id'], self.invoice.id)
