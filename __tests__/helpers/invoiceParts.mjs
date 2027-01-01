// The small components and builders the invoice and statement cards share,
// compiled from source for the tests that load a card on their own. `resolve`
// still supplies React and the network client, so a mocked React reaches them.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as display from '../../src/lib/invoiceDisplay.mjs';
import * as documents from '../../src/lib/accountingDocument.mjs';
import * as skin from '../../src/lib/invoiceSkin.mjs';
import * as week from '../../src/lib/invoiceWeek.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const PARTS = new Set(['InvoiceReceiptDetails', 'PaymentReport', 'WeekComparison', 'DocumentActions', 'InvoiceWeek']);

export function withInvoiceParts(resolve, jsx = ts.JsxEmit.React) {
    const load = name => {
        const base = name.split('/').at(-1);
        if (name.startsWith('.') && base === 'accountingDocument.mjs') return documents;
        if (name.startsWith('.') && base === 'invoiceDisplay.mjs') return display;
        if (name.startsWith('.') && base === 'invoiceSkin.mjs') return skin;
        if (name.startsWith('.') && base === 'invoiceWeek.mjs') return week;
        if (!name.startsWith('.') || !PARTS.has(base)) {
            try { return resolve(name); } catch (error) {
                if (base !== 'invoiceReceivablesClient') throw error;
                return { receivablesRequest: async () => { throw new Error('no network in tests'); } };
            }
        }
        const code = ts.transpileModule(fs.readFileSync(new URL(`../../src/components/messenger/${base}.jsx`, import.meta.url), 'utf8'), {
            fileName: 'part.jsx', compilerOptions: { jsx, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
        }).outputText;
        const module = { exports: {} };
        new Function('require', 'module', 'exports', code)(load, module, module.exports);
        return module.exports;
    };
    return load;
}
