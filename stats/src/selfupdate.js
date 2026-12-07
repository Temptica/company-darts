// Self-update: every few minutes, check GitHub for new commits. If this app (stats/) changed,
// pull them, run the tests, and exit so systemd (Restart=always) starts the new code.
// GitHub can't reach the laptop, so this polls instead of waiting for a push notification.
//
// Safety:
// - local edits (players.json) are kept (git pull --autostash) and unpushed local commits stay on top (--rebase);
// - if the pull conflicts, it's aborted and the running code stays as it is;
// - if the tests fail on the new code, the repo goes back to the previous commit and that commit is skipped;
// - it never restarts in the middle of a publish.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { ROOT } from './config.js';

const run = promisify(execFile);
const git = async (...args) => (await run('git', args, { cwd: ROOT })).stdout.trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {object} o
 * @param {number} o.minutes  check interval; 0 disables
 * @param {(…a:any)=>void} o.log
 * @param {() => boolean} o.isBusy  true while something must not be interrupted (a publish)
 * @param {(why:string) => void} [o.restart]  default: exit(0) so systemd restarts the service
 */
export function startAutoUpdate({ minutes, log, isBusy, restart = () => process.exit(0) }) {
  if (!(minutes > 0)) return;
  let skip = null; // commit whose tests failed: don't try it again
  let running = false;

  async function check() {
    if (running) return;
    running = true;
    try {
      await git('fetch', '--quiet');
      const head = await git('rev-parse', 'HEAD');
      const upstream = await git('rev-parse', '@{u}');
      if (upstream === skip) return;
      // Up to date, or only local commits ahead of GitHub: nothing to pull.
      try { await git('merge-base', '--is-ancestor', upstream, 'HEAD'); return; } catch { /* behind */ }

      // Paths relative to this app; changes elsewhere in the repo (other apps) don't need a restart.
      const changed = (await git('diff', '--name-only', '--relative', 'HEAD', upstream, '--', '.')).split('\n').filter(Boolean);
      log(`update: new commits on GitHub (${upstream.slice(0, 7)}), pulling`);
      try {
        await git('pull', '--rebase', '--autostash', '--quiet');
      } catch (e) {
        await git('rebase', '--abort').catch(() => {});
        log(`update: git pull failed, staying on the current code. Fix by hand (bash deploy/update.sh). ${e.stderr || e.message}`);
        skip = upstream;
        return;
      }
      if (!changed.length) { log('update: pulled, nothing changed for this app'); return; }

      if (changed.some((f) => f === 'package.json' || f === 'package-lock.json')) {
        log('update: dependencies changed, running npm install');
        await run('npm', ['install', '--no-audit', '--no-fund'], { cwd: ROOT });
      }

      const tests = fs.readdirSync(path.join(ROOT, 'test')).filter((f) => f.endsWith('.test.js')).map((f) => path.join('test', f));
      try {
        await run(process.execPath, ['--test', ...tests], { cwd: ROOT });
      } catch (e) {
        // --keep keeps uncommitted local edits (players.json); refuses instead of overwriting them.
        await git('reset', '--keep', head);
        skip = upstream;
        log(`update: tests FAILED on ${upstream.slice(0, 7)}, went back to ${head.slice(0, 7)} and will skip it.\n${(e.stdout || '').split('\n').filter((l) => /^not ok|# fail/.test(l)).join('\n')}`);
        return;
      }

      if (changed.includes('deploy/teal-darts-collector.service')) {
        log('update: the service template changed; run  bash deploy/install-service.sh  once to apply it');
      }
      while (isBusy()) await sleep(1000); // let a running publish finish
      log(`update: ${head.slice(0, 7)} -> ${(await git('rev-parse', 'HEAD')).slice(0, 7)} (${changed.join(', ')}), restarting`);
      restart('updated');
    } catch (e) {
      log(`update check failed: ${e.stderr || e.message}`); // e.g. no network; try again next round
    } finally {
      running = false;
    }
  }

  log(`auto-update: checking GitHub every ${minutes} min`);
  setInterval(check, minutes * 60 * 1000);
  setTimeout(check, 60 * 1000); // first check a minute after start
  return check;
}
