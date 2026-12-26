import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import * as path from 'path';
import { GitEngine } from './git-engine';

let dir: string;
let engine: GitEngine;

const git = (...args: string[]): string => execFileSync('git', args, { cwd: dir }).toString();
const write = (name: string, content: string): void => {
    writeFileSync(path.join(dir, name), content);
};
const commitAll = (): void => {
    git('add', '-A');
    git('commit', '-qm', 'setup');
};

beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'backup-git-'));
    git('init', '-q');
    git('config', 'user.name', 'Test');
    git('config', 'user.email', 'test@example.invalid');
    git('config', 'commit.gpgsign', 'false');
    git('config', 'core.quotepath', 'true');
    engine = new GitEngine({
        vaultPath: dir,
        onStatusChange: () => undefined,
        onError: () => undefined,
    });
});

afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
});

describe('getDiffStats', () => {
    it('reports modified and deleted files when the branch has no upstream', async () => {
        write('note.md', 'one\n');
        write('old.md', 'one\n');
        commitAll();
        write('note.md', 'one\ntwo\n');
        rmSync(path.join(dir, 'old.md'));

        expect(await engine.getDiffStats()).toEqual([
            { path: 'note.md', additions: 1, deletions: 0, netChange: 1 },
            { path: 'old.md', additions: 0, deletions: 1, netChange: -1 },
        ]);
    });

    it('reports all files before the first commit', async () => {
        write('staged.md', 'one\n');
        git('add', 'staged.md');
        write('new.md', 'one\n');

        const paths = (await engine.getDiffStats()).map((stat) => stat.path);
        expect(paths.sort()).toEqual(['new.md', 'staged.md']);
    });

    it('returns unquoted paths and does not collapse staged renames', async () => {
        write('café.md', 'one\n');
        write('before.md', 'some content\n');
        commitAll();
        write('café.md', 'two\n');
        git('mv', 'before.md', 'after.md');

        const paths = (await engine.getDiffStats()).map((stat) => stat.path);
        expect(paths.sort()).toEqual(['after.md', 'before.md', 'café.md']);
    });
});
