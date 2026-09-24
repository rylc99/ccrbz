import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { formatInventorySummary, inventoryDirectory, isWithin } from '../src/lib/inventory.ts';

test('inventoryDirectory fingerprints only valid root markdown files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'corpus-inventory-'));
  try {
    await writeFile(join(dir, '2026标题：甲--财经.md'), 'alpha');
    await writeFile(join(dir, '2027标题：乙--财经.md'), 'beta');
    await writeFile(join(dir, 'README.md'), 'not corpus');
    await writeFile(join(dir, 'notes.txt'), 'ignored');
    const result = await inventoryDirectory(dir);
    assert.equal(result.files.length, 2);
    assert.equal(result.countsByYear['2026'], 1);
    assert.equal(result.countsByYear['2027'], 1);
    assert.equal(result.totalBytes, 5 + 4);
    assert.equal(result.files[0].targetPath, 'raw/2026/2026标题：甲--财经.md');
    assert.equal(result.files[0].sha256.length, 64);
    assert.match(formatInventorySummary(result), /Markdown files: 2/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('inventoryDirectory rejects malformed corpus markdown names', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'corpus-inventory-bad-'));
  try {
    await writeFile(join(dir, 'random.md'), 'bad');
    await assert.rejects(() => inventoryDirectory(dir), /four-digit year/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('isWithin guards against path escapes', () => {
  assert.equal(isWithin('/a/b', '/a/b/c'), true);
  assert.equal(isWithin('/a/b', '/a/b'), false);
  assert.equal(isWithin('/a/b', '/a/bc'), false);
  assert.equal(isWithin('/a/b', '/a'), false);
});
