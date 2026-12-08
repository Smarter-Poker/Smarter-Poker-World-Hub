// Isolated PostgreSQL qualification, using the same exact PG17 provisioning as other CI fixtures.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..');
const bin = process.env.PHASE6_POSTGRES_BIN || '/opt/homebrew/opt/postgresql@17/bin';
const parent = process.platform === 'darwin' ? execFileSync('python3', ['/Users/smarter.poker/Documents/ssd-tools/ssd-paths.py', 'work'], { encoding: 'utf8' }).trim() : process.env.RUNNER_TEMP;
if (!parent || (process.platform === 'darwin' && statSync(parent).dev === statSync('/').dev)) throw new Error('Verified external/runner scratch required');
const dir = mkdtempSync(path.join(parent, 'ms-pg-'));
const socket = path.join(dir, 's'), data = path.join(dir, 'data'); mkdirSync(socket);
const run = (name, args) => execFileSync(path.join(bin, name), args, { cwd: root, stdio: 'inherit' });
const connection = ['-h', socket, '-p', '55489']; let started = false;
try {
    const version = execFileSync(path.join(bin, 'postgres'), ['--version'], { encoding: 'utf8' });
    if (!/\b17\./.test(version)) throw new Error('PostgreSQL 17 required');
    run('initdb', ['-D', data, '-A', 'trust', '--no-locale']);
    run('pg_ctl', ['-D', data, '-l', path.join(dir, 'server.log'), '-o', `-k ${socket} -p 55489 -h ''`, 'start']); started = true;
    run('psql', [...connection, '-X', '-v', 'ON_ERROR_STOP=1', '-d', 'postgres', '-f', '__tests__/sql/messenger-statements.sql']);
    run('createdb', [...connection, 'payments']);
    run('psql', [...connection, '-X', '-v', 'ON_ERROR_STOP=1', '-d', 'payments', '-f', '__tests__/sql/messenger-payments.sql']);
    run('createdb', [...connection, 'markpaid']);
    run('psql', [...connection, '-X', '-v', 'ON_ERROR_STOP=1', '-d', 'markpaid', '-f', '__tests__/sql/messenger-mark-paid.sql']);
    run('createdb', [...connection, 'balanceboard']);
    run('psql', [...connection, '-X', '-v', 'ON_ERROR_STOP=1', '-d', 'balanceboard', '-f', '__tests__/sql/messenger-balance-board.sql']);
    run('createdb', [...connection, 'reminders']);
    run('psql', [...connection, '-X', '-v', 'ON_ERROR_STOP=1', '-d', 'reminders', '-f', '__tests__/sql/invoice-reminders.sql']);
    const invoice = '00000000-0000-4000-8000-000000000060';
    const actor = '00000000-0000-4000-8000-000000000001';
    const sql = query => execFileSync(path.join(bin, 'psql'), [...connection, '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-d', 'payments', '-c', query], { encoding: 'utf8' }).trim();
    sql(`INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,breakdown) VALUES('${invoice}','00000000-0000-4000-8000-000000000010','RACE','union_weekly_squareup',300,'generated','{"union_id":"00000000-0000-4000-8000-000000000099"}');`);
    const runPayment = query => new Promise((resolve, reject) => {
        const args = [...connection, '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-d', 'payments', '-c', query];
        const child = spawn(path.join(bin, 'psql'), args);
        let out = '';
        child.stdout.on('data', value => { out += value; });
        child.stderr.on('data', value => { out += value; });
        child.once('error', reject);
        child.once('close', code => resolve({ code, out }));
    });
    const race = (operation, expected, reference) => runPayment(
        `SET test.service='true'; SELECT fn_accounting_record_received_payment('${actor}','${invoice}','${operation}',100,${expected},'${reference}');`
    );
    const same=await Promise.all([race('00000000-0000-4000-8000-000000000070',300,'race-1'),race('00000000-0000-4000-8000-000000000070',300,'race-1')]);
    if(same.some(r=>r.code!==0)||sql(`SELECT count(*) FROM accounting_received_payments WHERE invoice_id='${invoice}'`)!=='1') throw new Error('Concurrent retry duplicated: '+JSON.stringify(same));
    const different=await Promise.all([race('00000000-0000-4000-8000-000000000071',200,'race-2'),race('00000000-0000-4000-8000-000000000072',200,'race-3')]);
    if(different.filter(r=>r.code===0).length!==1||!different.some(r=>r.out.includes('Invoice changed'))||sql(`SELECT sum(amount) FROM accounting_received_payments WHERE invoice_id='${invoice}'`)!=='200.00') throw new Error('Concurrent balance protection failed: '+JSON.stringify(different));
    console.log('Concurrent operation replay and stale-balance race passed');
    const readerPath='supabase/migrations/20261117190800_union_readers_include_received_payments.sql';
    const readerSql=readFileSync(path.join(root,readerPath),'utf8');
    const readerOriginal=path.join(dir,'reader-original.sql');
    const rollback=readerSql.split('/*\n')[1].split('*/')[0];
    writeFileSync(readerOriginal,rollback.slice(rollback.indexOf('CREATE OR REPLACE FUNCTION'),rollback.lastIndexOf('COMMIT;')));
    run('psql',[...connection,'-X','-v','ON_ERROR_STOP=1','-d','payments','-f','__tests__/sql/messenger-balance-readers.sql','-f',readerOriginal,'-f',readerPath,'-f','__tests__/sql/messenger-balance-readers-assert.sql']);
    const sharedPath='supabase/migrations/20261203210509_union_statements_share_messenger_receipts.sql';
    const conflictPath='supabase/migrations/20261203212655_stale_invoice_payments_return_conflict.sql';
    const sharedSource=readFileSync(path.join(root,sharedPath),'utf8');
    const legacySource=sharedSource.slice(sharedSource.lastIndexOf('CREATE OR REPLACE FUNCTION public.ca_union_set_statement_paid'),sharedSource.lastIndexOf('COMMIT;'));
    const legacy=path.join(dir,'statement-legacy.sql');
    writeFileSync(legacy,legacySource);
    run('psql',[...connection,'-X','-v','ON_ERROR_STOP=1','-d','payments','-f',legacy,
        '-f','supabase/migrations/20261202232200_invoice_outstanding_reader_and_one_tap_mark_paid.sql',
        '-f','supabase/migrations/20261203162500_messenger_payment_requires_receiving_side.sql',
        '-f','__tests__/sql/union-shared-receipts-setup.sql','-f',sharedPath,'-f',conflictPath,'-f','__tests__/sql/union-shared-receipts.sql']);
    const sharedInvoice='00000000-0000-4000-8000-000000000084';
    const concurrent=await Promise.all([
        runPayment(`SET test.actor='${actor}'; SELECT ca_union_set_statement_paid('${sharedInvoice}',true);`),
        runPayment(`SET test.service='true'; SELECT fn_accounting_record_received_payment('${actor}','${sharedInvoice}',gen_random_uuid(),58,58,'Marked Paid In Messenger');`),
    ]);
    if (concurrent.some(r=>r.code!==0 && !r.out.includes('Invoice changed')) ||
        sql(`SELECT count(*)||':'||sum(amount) FROM accounting_received_payments WHERE invoice_id='${sharedInvoice}'`)!=='1:58.00')
        throw Error('Concurrent cross-surface receipts failed: '+JSON.stringify(concurrent));
    const conflictRollback=path.join(dir,'receipt-conflict-rollback.sql');
    const conflictSource=readFileSync(path.join(root,conflictPath),'utf8');
    writeFileSync(conflictRollback,conflictSource.split('-- Rollback as a new migration.')[1].split('/*')[1].split('*/')[0]);
    run('psql',[...connection,'-X','-v','ON_ERROR_STOP=1','-d','payments','-f',conflictRollback]);
    const restored=path.join(dir,'shared-receipt-rollback.sql');
    writeFileSync(restored,sharedSource.split('-- Rollback as a new migration.')[1].split('/*')[1].split('*/')[0]);
    run('psql',[...connection,'-X','-v','ON_ERROR_STOP=1','-d','payments','-f',restored]);
    const predecessors = {
        'ca_union_set_statement_paid(uuid,boolean,numeric,text)': '6757f25eb339e15002c8cf378f181c8e',
        'fn_accounting_record_received_payment(uuid,uuid,uuid,numeric,numeric,text)': '1e4aa528822039c496d0429265ab0431',
        'ca_union_statement_board(uuid,date,integer)': '87441deb01b0b79c2429f2e873b59747',
        'ca_club_union_invoices(uuid,integer)': 'fed55cf298a68537e3a484712345c429',
    };
    for (const [signature, expectedHash] of Object.entries(predecessors)) {
        if (sql(`SELECT md5(pg_get_functiondef('${signature}'::regprocedure))`) !== expectedHash)
            throw Error('Rollback did not restore ' + signature);
    }
    run('createdb', [...connection, 'delivery']);
    const migration = readFileSync(path.join(root, 'supabase/migrations/20261117190600_weekly_statement_messenger_delivery.sql'), 'utf8');
    const prior = migration.split('/*\n')[1].split('*/')[0];
    const original = path.join(dir, 'original.sql'); writeFileSync(original, prior);
    run('psql', [...connection, '-X', '-v', 'ON_ERROR_STOP=1', '-d', 'delivery', '-f', '__tests__/sql/messenger-delivery.sql', '-f', original, '-f', 'supabase/migrations/20261117190600_weekly_statement_messenger_delivery.sql', '-f', '__tests__/sql/messenger-delivery-assert.sql']);
} finally { if (started) run('pg_ctl', ['-D', data, '-m', 'fast', 'stop']); rmSync(dir, { recursive: true, force: true }); }
