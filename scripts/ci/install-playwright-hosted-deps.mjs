import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export function installHostedPlaywrightDependencies(browsers, {
  ubuntuSources = '/etc/apt/sources.list.d/ubuntu.sources',
  temporaryRoot = process.env.RUNNER_TEMP || tmpdir(),
  root = projectRoot,
  run = spawnSync,
} = {}) {
  if (!browsers.length || browsers.some(browser => !['chromium', 'webkit', 'firefox'].includes(browser))) {
    throw new Error('Specify supported Playwright browsers for dependency installation.');
  }
  // GitHub's unrelated Microsoft product repository has returned HTTP 403 and
  // aborted apt-get update before any browser test. Keep the runner's Ubuntu
  // source and its existing signing key, as the PostgreSQL CI gate already does.
  const source = readFileSync(ubuntuSources, 'utf8');
  const stanzas = source.replace(/^[ \t]*#.*$/gm, '').trim().split(/\r?\n\s*\r?\n/)
    .filter(stanza => stanza.trim() && !/^Enabled:\s*no\s*$/im.test(stanza));
  if (!stanzas.length || stanzas.some(stanza =>
    !/^Types:[ \t].*\bdeb\b/im.test(stanza) ||
    !/^URIs:[ \t]+\S+/im.test(stanza) ||
    !/^Suites:[ \t]+\S+/im.test(stanza) ||
    !/^Signed-By:[ \t]+\/usr\/share\/keyrings\/ubuntu-archive-keyring\.gpg[ \t]*\r?$/im.test(stanza) ||
    /^(?:Trusted|Allow-Insecure|Allow-Weak|Allow-Downgrade-To-Insecure):[ \t]*(?:yes|true|1)\b/im.test(stanza))) {
    throw new Error('A usable Ubuntu source signed by the existing Ubuntu archive keyring is required.');
  }

  const directory = mkdtempSync(join(temporaryRoot, 'playwright-apt-'));
  try {
    chmodSync(directory, 0o755);
    const sources = join(directory, 'sources');
    mkdirSync(sources, { mode: 0o755 });
    writeFileSync(join(sources, 'ubuntu.sources'), source, { mode: 0o644 });
    const config = join(directory, 'apt.conf');
    writeFileSync(config, `Dir::Etc::sourcelist "/dev/null";\nDir::Etc::sourceparts ${JSON.stringify(sources)};\n`);
    const result = run('sudo', ['--', 'env', `APT_CONFIG=${config}`, process.execPath,
      join(root, 'node_modules/playwright/cli.js'), 'install-deps', ...browsers], { stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      const error = new Error(`Playwright dependency installation failed (${result.signal || result.status}).`);
      error.exitCode = Number.isInteger(result.status) && result.status > 0 ? result.status : 1;
      throw error;
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    installHostedPlaywrightDependencies(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = error.exitCode || 1;
  }
}
