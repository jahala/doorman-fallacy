import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changedCaseFiles, gitEnv, setAside } from '../../desk/git.ts';

// A throwaway repository, made and removed by this test: a case already committed, then one
// changed and one new, as a weekly run leaves them.
let repo = '';
// Inside a git hook (the pre-push hook runs these tests) GIT_DIR and its kin point at the real
// repository and override cwd; with them, this test once rewrote the real repository's config.
const ownEnv = gitEnv(process.env);
const git = (...args: string[]): void => {
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd: repo, stdio: 'ignore', env: ownEnv });
};

beforeEach(() => {
  repo = mkdtempSync(path.join(os.tmpdir(), 'desk-git-'));
  git('init', '-q');
  // Its own identity, since a CI machine has none, and setAside commits without one of its own.
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  mkdirSync(path.join(repo, 'src/content/cases'), { recursive: true });
  writeFileSync(path.join(repo, 'src/content/cases/abn-amro-2025.md'), 'first\n');
  git('add', 'src/content/cases/abn-amro-2025.md');
  git('commit', '-q', '-m', 'first');
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe('changedCaseFiles', () => {
  it('lists every changed and new case file with its whole path, the first one too', async () => {
    writeFileSync(path.join(repo, 'src/content/cases/abn-amro-2025.md'), 'reviewed\n');
    writeFileSync(path.join(repo, 'src/content/cases/new-case-2026.md'), 'new\n');
    writeFileSync(path.join(repo, 'notes.txt'), 'not a case\n');
    expect((await changedCaseFiles(repo)).sort()).toEqual(['src/content/cases/abn-amro-2025.md', 'src/content/cases/new-case-2026.md']);
  });

  it('lists nothing when the run changed no case', async () => {
    expect(await changedCaseFiles(repo)).toEqual([]);
  });
});

describe('setAside', () => {
  it('commits the changed cases on a branch of their own and leaves the checkout clean at its start', async () => {
    const start = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8', env: ownEnv }).trim();
    git('checkout', '-q', '--detach');
    writeFileSync(path.join(repo, 'src/content/cases/abn-amro-2025.md'), 'reviewed\n');
    writeFileSync(path.join(repo, 'src/content/cases/new-case-2026.md'), 'new\n');
    const result = await setAside(repo, 'desk-unlanded-2026-11-16', await changedCaseFiles(repo), 'Set aside', start);
    expect(result).toEqual({ ok: true });
    expect(await changedCaseFiles(repo)).toEqual([]);
    expect(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8', env: ownEnv }).trim()).toBe(start);
    const kept = execFileSync('git', ['show', '--name-only', '--format=', 'desk-unlanded-2026-11-16'], { cwd: repo, encoding: 'utf8', env: ownEnv }).split('\n').filter(Boolean).sort();
    expect(kept).toEqual(['src/content/cases/abn-amro-2025.md', 'src/content/cases/new-case-2026.md']);
  });
});

describe('inside a git hook', () => {
  it('works on the folder it is given, never the repository GIT_DIR points at', async () => {
    const other = mkdtempSync(path.join(os.tmpdir(), 'desk-git-other-'));
    execFileSync('git', ['init', '-q'], { cwd: other, env: ownEnv });
    const before = execFileSync('git', ['config', '--list', '--local'], { cwd: other, encoding: 'utf8', env: ownEnv });
    const saved = process.env['GIT_DIR'];
    process.env['GIT_DIR'] = path.join(other, '.git');
    try {
      writeFileSync(path.join(repo, 'src/content/cases/abn-amro-2025.md'), 'reviewed\n');
      expect(await changedCaseFiles(repo)).toEqual(['src/content/cases/abn-amro-2025.md']);
      const start = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8', env: ownEnv }).trim();
      expect(await setAside(repo, 'desk-unlanded-hook', ['src/content/cases/abn-amro-2025.md'], 'Set aside', start)).toEqual({ ok: true });
    } finally {
      if (saved === undefined) delete process.env['GIT_DIR'];
      else process.env['GIT_DIR'] = saved;
    }
    expect(execFileSync('git', ['config', '--list', '--local'], { cwd: other, encoding: 'utf8', env: ownEnv })).toBe(before);
    expect(execFileSync('git', ['branch', '--list'], { cwd: other, encoding: 'utf8', env: ownEnv })).toBe('');
    rmSync(other, { recursive: true, force: true });
  });

  it('drops the variables that say where a repository is, and keeps the rest', () => {
    expect(gitEnv({ GIT_DIR: '/x', GIT_WORK_TREE: '/y', GIT_INDEX_FILE: '/z', GIT_SSH_COMMAND: 'ssh', PATH: '/bin' })).toEqual({ GIT_SSH_COMMAND: 'ssh', PATH: '/bin' });
  });
});
