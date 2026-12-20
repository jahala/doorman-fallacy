/** The desk's reading of its own checkout. Git runs in the folder given; nothing else is touched. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * The variables that tell git which repository to use, overriding the folder a command runs in.
 * A git hook sets them, so a desk run started from one (the tests, under the pre-push hook) would
 * otherwise act on the hook's repository: once it rewrote the real repository's config.
 */
const locationVariables = new Set([
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR', 'GIT_NAMESPACE', 'GIT_PREFIX', 'GIT_CEILING_DIRECTORIES', 'GIT_DISCOVERY_ACROSS_FILESYSTEM', 'GIT_QUARANTINE_PATH',
]);

/** The environment without the variables that point git at another repository. */
export function gitEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !locationVariables.has(name)));
}

const run = (file: string, args: readonly string[], options: { cwd: string }): Promise<{ stdout: string; stderr: string }> =>
  execFileAsync(file, args, { ...options, env: gitEnv(process.env) });

/**
 * The case files a run changed or added, as paths from the checkout's root. `ls-files` prints bare
 * paths, so nothing is cut from a status prefix: reading `git status` and dropping three characters
 * a line once cut the first path to "rc/content/..." when the output was trimmed (2026-11-16).
 */
export async function changedCaseFiles(cwd: string): Promise<string[]> {
  const { stdout } = await run('git', ['ls-files', '--modified', '--others', '--exclude-standard', '--', 'src/content/cases'], { cwd });
  return [...new Set(stdout.split('\n').filter((line) => line !== ''))];
}

/**
 * When a weekly run cannot land its changes, they are committed on a branch of their own and the
 * checkout goes back to where the run started, so the next run can start. Before this, a failed
 * commit left the changes in the checkout and every later run refused to start (2026-11 to 12).
 * Returns the step that failed, if one did.
 */
export async function setAside(cwd: string, branch: string, files: readonly string[], message: string, back: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const steps: string[][] = [
    ['switch', '-q', '-c', branch],
    ['add', '--', ...files],
    ['commit', '-q', '--no-verify', '-m', message],
    ['switch', '-q', '--detach', back],
  ];
  for (const step of steps) {
    try {
      await run('git', step, { cwd });
    } catch (error) {
      return { ok: false, message: `git ${step[0] ?? ''}: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}` };
    }
  }
  return { ok: true };
}
