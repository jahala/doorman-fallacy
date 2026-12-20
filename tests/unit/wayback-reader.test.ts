import { describe, expect, it } from 'vitest';
import { waybackReader } from '../../desk/checks.ts';

const archive = 'https://web.archive.org/web/20261128072420/https://e24.no/a';

/** A transport that answers with the given statuses in turn, and records what was asked. */
function answers(...statuses: (number | 'no-answer')[]): { fetcher: typeof fetch; asked: string[] } {
  const asked: string[] = [];
  const fetcher = ((url: string | URL | Request) => {
    asked.push(url instanceof Request ? url.url : url.toString());
    const status = statuses.shift() ?? 500;
    if (status === 'no-answer') return Promise.reject(new Error('socket hang up'));
    return Promise.resolve(new Response(status === 200 ? '<p>The page</p>' : 'busy', { status, headers: status === 429 ? { 'retry-after': '1' } : {} }));
  }) as typeof fetch;
  return { fetcher, asked };
}

const noWait = (): Promise<void> => Promise.resolve();

describe('waybackReader', () => {
  it('reads the copy as captured, without the toolbar', async () => {
    const { fetcher, asked } = answers(200);
    expect(await waybackReader(fetcher, noWait)(archive)).toBe('<p>The page</p>');
    expect(asked).toEqual(['https://web.archive.org/web/20261128072420id_/https://e24.no/a']);
  });

  it('waits and tries again when archive.org is busy or does not answer, since the copy is there (2026-12-20)', async () => {
    const { fetcher, asked } = answers(429, 503, 'no-answer', 200);
    expect(await waybackReader(fetcher, noWait)(archive)).toBe('<p>The page</p>');
    expect(asked).toHaveLength(4);
  });

  it('gives up after a few tries, and at once on a copy that is not there', async () => {
    expect(await waybackReader(answers(429, 429, 429, 429, 429, 429).fetcher, noWait)(archive)).toBeNull();
    const missing = answers(404, 200);
    expect(await waybackReader(missing.fetcher, noWait)(archive)).toBeNull();
    expect(missing.asked).toHaveLength(1);
  });
});

describe('waybackReader pacing', () => {
  it('waits between reads, so a run never sends archive.org a burst', async () => {
    const waits: number[] = [];
    const { fetcher } = answers(200, 200, 200);
    let now = 0;
    const read = waybackReader(fetcher, (ms) => { waits.push(ms); now += ms; return Promise.resolve(); }, 5, () => now, 5000);
    await read(archive);
    await read(archive);
    now += 2000;
    await read(archive);
    expect(waits).toEqual([5000, 3000]);
  });
});
