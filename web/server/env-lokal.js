/**
 * Pfad zu web/.env.local (Bunny-Zugang, nur auf dem Mac, nicht im Repo).
 * Git-Worktrees (~/allmedia-wt/…) haben die Datei oft nicht: dann die des
 * Hauptordners nehmen, auf den die `.git`-Datei des Worktrees zeigt
 * (`gitdir: <haupt>/.git/worktrees/<name>`). Render hat beides nicht → null.
 * Henrik, 08.12.2026.
 */
const fs = require('fs');
const path = require('path');

function envLokalPfad(wurzel = path.join(__dirname, '..', '..')) {
  const eigen = path.join(wurzel, 'web', '.env.local');
  if (fs.existsSync(eigen)) return eigen;
  let zeiger;
  try {
    const git = path.join(wurzel, '.git');
    if (!fs.statSync(git).isFile()) return null;
    zeiger = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(git, 'utf8'))?.[1];
  } catch {
    return null;
  }
  if (!zeiger) return null;
  const gitdir = path.resolve(wurzel, zeiger);
  if (path.basename(path.dirname(gitdir)) !== 'worktrees') return null;
  const haupt = path.join(path.dirname(path.dirname(path.dirname(gitdir))), 'web', '.env.local');
  return fs.existsSync(haupt) ? haupt : null;
}

module.exports = { envLokalPfad };
