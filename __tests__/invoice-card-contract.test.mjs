import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
    canMarkInvoicePaid,
    formatInvoiceChips,
    invoiceCopySummary,
    invoiceHeadline,
    invoicePromoOffsetSummary,
    invoiceStatusDisplay,
    invoiceViewerHeadline,
    remainingAmount,
} from '../src/lib/invoiceDisplay.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

describe('Cross-client invoice card contract (World Hub Messenger <-> fn_messenger_invoice_row)', () => {
    it('handles union-owes-club direction, promo credit offset, and carryover display cleanly', () => {
        const kingsRow = {
            id: 'eddbe869-827f-41d9-9a86-6114a73841c6',
            number: 'MIDWAY-2026-000076',
            kind: 'union',
            status: 'unpaid',
            payer_name: 'Midway Union',
            payee_name: 'KINGS CLUB',
            viewer_side: 'payee',
            owed: 1854.38,
            paid: 0,
            remaining: 1854.38,
            can_mark_paid: true,
            can_carry: false,
            nothing_owed: false,
            calculation: {
                issued_amount: 1854.38,
                weekly_collection: {
                    version: 1,
                    player_win_loss: -5643.22,
                    rakeback_credit: 2394.06,
                    union_promo_credit: 5103.54,
                    promo_credit_carried: 0,
                    prior_advance_to_union: 0,
                    net_before_advances: -1854.38,
                    net_after_advances: -1854.38,
                },
            },
        };

        assert.equal(invoiceHeadline(kingsRow), 'Midway Union Owes KINGS CLUB');
        assert.equal(invoiceViewerHeadline(kingsRow), "You're Owed 1,854.38 Chips");
        assert.deepEqual(invoiceStatusDisplay(kingsRow), { key: 'unpaid', label: 'Unpaid', tone: 'warning' });
        assert.equal(canMarkInvoicePaid(kingsRow), true);
        assert.equal(remainingAmount(kingsRow), 1854.38);
        assert.deepEqual(invoicePromoOffsetSummary(kingsRow), { promoCredit: 5103.54, promoCarried: 0 });
        assert.equal(invoiceCopySummary(kingsRow), 'MIDWAY-2026-000076 · Midway Union Owes KINGS CLUB · 1,854.38 Chips');
    });

    it('handles carried-over balance and cancelled historical invoices without collection actions', () => {
        const cancelledRow = {
            id: '00000000-0000-4000-8000-000000000073',
            status: 'cancelled',
            payer_name: 'KINGS CLUB',
            payee_name: 'Midway Union',
            owed: 3249.16,
            remaining: 0,
            can_mark_paid: false,
        };
        assert.deepEqual(invoiceStatusDisplay(cancelledRow), { key: 'cancelled', label: 'Cancelled', tone: 'muted' });
        assert.equal(canMarkInvoicePaid(cancelledRow), false);
        assert.equal(invoiceViewerHeadline(cancelledRow), null);

        const carriedRow = {
            calculation: {
                weekly_collection: {
                    version: 1,
                    union_promo_credit: 100.0,
                    promo_credit_carried: 42.5,
                },
            },
        };
        assert.deepEqual(invoicePromoOffsetSummary(carriedRow), { promoCredit: 100, promoCarried: 42.5 });
        assert.equal(formatInvoiceChips(42.5), '42.50 Chips');
    });

    it('AccountingInvoiceCard surfaces promo credit offsets and Print / Save action', () => {
        const src = readFileSync(resolve(__dirname, '../src/components/messenger/AccountingInvoiceCard.js'), 'utf8');
        assert.ok(src.includes('invoicePromoOffsetSummary'));
        assert.ok(src.includes('invoiceCopySummary'));
        assert.ok(src.includes('data-invoice-promo-offsets'));
        assert.ok(src.includes('data-invoice-action="copy-summary"'));
        assert.ok(src.includes('Promo Credit:'));
        assert.ok(src.includes('Carried Over:'));
        assert.ok(src.includes('Copy Summary'));
        assert.ok(src.includes('<DocumentActions theme={C} load={() => invoiceDocument(row)} />') && readFileSync('src/components/messenger/DocumentActions.jsx', 'utf8').includes('Print / Save PDF'));
    });
});
