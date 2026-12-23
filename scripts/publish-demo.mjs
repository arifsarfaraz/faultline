// Builds the demo and puts it on the `gh-pages` branch, which GitHub Pages
// serves. The branch only ever holds the latest build, so it is replaced.
//
//   npm run publish:demo
import { execFileSync, execSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const demo = resolve(root, 'packages/frontend/dist-demo');
const git = (args, options) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', ...options }).trim();
const push = (what) =>
  execFileSync('git', ['push', '--force', 'origin', what], {
    cwd: root,
    stdio: 'inherit',
  });

if (git(['status', '--porcelain', '--untracked-files=no'])) {
  console.error('Commit your changes first, so the demo matches a commit.');
  process.exit(1);
}
execSync('npm run build:demo', { cwd: root, stdio: 'inherit' });
// Without this file, Pages would pass the site through Jekyll.
writeFileSync(resolve(demo, '.nojekyll'), '');

// An index of its own leaves the working folder and its branch alone.
const index = resolve(root, git(['rev-parse', '--git-path', 'demo-index']));
const onDemo = {
  cwd: demo,
  env: {
    ...process.env,
    GIT_DIR: resolve(root, git(['rev-parse', '--git-dir'])),
    GIT_WORK_TREE: demo,
    GIT_INDEX_FILE: index,
  },
};
rmSync(index, { force: true });
git(['add', '--all', '--force', '.'], onDemo);
const tree = git(['write-tree'], onDemo);
rmSync(index, { force: true });

const source = git(['rev-parse', '--short', 'HEAD']);
const commit = git(['commit-tree', tree, '-m', `Demo built from ${source}`]);
push(`${commit}:refs/heads/gh-pages`);
console.log(`Published the demo of ${source}.`);
