// Isolated PostgreSQL qualification for the weekly agent statement and its Monday delivery.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..');
const bin = process.env.PHASE6_POSTGRES_BIN || '/opt/homebrew/opt/postgresql@17/bin';
const parent = process.env.RUNNER_TEMP || os.tmpdir();
const dir = mkdtempSync(path.join(parent, 'aws-pg-'));
const socket = path.join(dir, 's'), data = path.join(dir, 'data'); mkdirSync(socket);
const run = (name, args) => execFileSync(path.join(bin, name), args, { cwd: root, stdio: 'inherit' });
const port = '55497'; let started = false;
try {
    const version = execFileSync(path.join(bin, 'postgres'), ['--version'], { encoding: 'utf8' });
    if (!/\b1[67]\./.test(version)) throw new Error('PostgreSQL 16 or 17 required');
    run('initdb', ['-D', data, '-A', 'trust', '--no-locale']);
    run('pg_ctl', ['-D', data, '-l', path.join(dir, 'server.log'), '-o', `-k ${socket} -p ${port} -h ''`, 'start']); started = true;
    run('psql', ['-h', socket, '-p', port, '-X', '-v', 'ON_ERROR_STOP=1', '-d', 'postgres', '-f', '__tests__/sql/agent-weekly-statement.sql']);
    run('createdb', ['-h', socket, '-p', port, 'issuer']);
    run('psql', ['-h', socket, '-p', port, '-X', '-v', 'ON_ERROR_STOP=1', '-d', 'issuer', '-f', '__tests__/sql/issuer-marks-paid.sql']);
    run('createdb', ['-h', socket, '-p', port, 'undone']);
    run('psql', ['-h', socket, '-p', port, '-X', '-v', 'ON_ERROR_STOP=1', '-d', 'undone', '-f', '__tests__/sql/invoice-payment-undone.sql']);
    run('createdb', ['-h', socket, '-p', port, 'weekbook']);
    run('psql', ['-h', socket, '-p', port, '-X', '-v', 'ON_ERROR_STOP=1', '-d', 'weekbook', '-f', '__tests__/sql/invoice-week-book.sql']);
} finally { if (started) run('pg_ctl', ['-D', data, '-m', 'fast', 'stop']); rmSync(dir, { recursive: true, force: true }); }
