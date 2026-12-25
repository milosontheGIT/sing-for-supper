// Commits public/ to the gh-pages branch: npm run deploy, then push that branch.
// The code is also served from a folder named after its contents, so a browser can never mix files from two versions.
import { execFileSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
const git = (args, env = {}) =>
  execFileSync('git', args, { encoding: 'utf8', env: { ...process.env, ...env } }).trim();
const root = git(['rev-parse', '--show-toplevel']),
  site = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
fs.cpSync(path.join(root, 'public'), site, { recursive: true });
const hash = crypto.createHash('sha256');
for (const f of fs.readdirSync(path.join(site, 'js')).sort())
  hash.update(fs.readFileSync(path.join(site, 'js', f)));
const js = `js-${hash.digest('hex').slice(0, 8)}`,
  page = path.join(site, 'index.html'),
  html = fs.readFileSync(page, 'utf8');
if (!html.includes('src="js/app.js"')) throw new Error('index.html does not load js/app.js');
fs.cpSync(path.join(site, 'js'), path.join(site, js), { recursive: true });
fs.writeFileSync(page, html.replace('src="js/app.js"', `src="${js}/app.js"`));
const env = { GIT_INDEX_FILE: path.join(os.tmpdir(), `index-${process.pid}`), GIT_WORK_TREE: site };
git(['-C', site, '--git-dir', path.join(root, '.git'), 'add', '-A', '.'], env);
const tree = git(['write-tree'], env),
  parent = git(['rev-parse', 'gh-pages']);
const commit = git([
  'commit-tree',
  tree,
  '-p',
  parent,
  '-m',
  `Publish ${git(['rev-parse', '--short', 'HEAD'])}`,
]);
git(['update-ref', 'refs/heads/gh-pages', commit]);
console.log(js, commit);
