import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { inventoryDirectory } from '../src/lib/inventory.ts';
import { runMigration, verifyMigration } from '../src/lib/migrate.ts';

async function makeWorkspace() {
  const root = await mkdtemp(join(tmpdir(), 'corpus-migrate-'));
  const name = '2026样本：迁移--财经.md';
  await writeFile(join(root, name), '内容-α', 'utf8');
  const contentRoot = join(root, 'content');
  return { root, contentRoot, name, manifestPath: join(contentRoot, 'manifest.json') };
}

test('runMigration moves files, writes manifest, and verifies cleanly', async () => {
  const ws = await makeWorkspace();
  try {
    const inventory = await inventoryDirectory(ws.root);
    const report = await runMigration(inventory.files, ws.contentRoot, ws.manifestPath, {
      generatedAt: '2026-10-21T00:00:00.000Z',
    });
    assert.equal(report.mode, 'move');
    assert.equal(report.moved, 1);
    assert.equal(report.skipped, 0);
    assert.equal(await readFile(join(ws.contentRoot, 'raw/2026', ws.name), 'utf8'), '内容-α');
    await assert.rejects(() => readFile(join(ws.root, ws.name)));
    const verification = await verifyMigration(ws.contentRoot, ws.manifestPath);
    assert.equal(verification.ok, true);
    assert.equal(verification.checked, 1);
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('runMigration is idempotent on repeated invocations', async () => {
  const ws = await makeWorkspace();
  try {
    const inventory = await inventoryDirectory(ws.root);
    const first = await runMigration(inventory.files, ws.contentRoot, ws.manifestPath, {
      copy: true,
      generatedAt: '2026-10-21T00:00:00.000Z',
    });
    assert.equal(first.moved, 1);
    const second = await runMigration(inventory.files, ws.contentRoot, ws.manifestPath, {
      copy: true,
      generatedAt: '2026-10-21T00:00:00.000Z',
    });
    assert.equal(second.moved, 0);
    assert.equal(second.skipped, 1);
    assert.equal(await readFile(join(ws.root, ws.name), 'utf8'), '内容-α');
    assert.equal((await verifyMigration(ws.contentRoot, ws.manifestPath)).ok, true);
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('runMigration refuses to overwrite a divergent target', async () => {
  const ws = await makeWorkspace();
  try {
    const inventory = await inventoryDirectory(ws.root);
    const targetDir = join(ws.contentRoot, 'raw/2026');
    await import('node:fs/promises').then((fs) => fs.mkdir(targetDir, { recursive: true }));
    await writeFile(join(targetDir, ws.name), 'different', 'utf8');
    await assert.rejects(
      () => runMigration(inventory.files, ws.contentRoot, ws.manifestPath),
      /different content/,
    );
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('verifyMigration reports missing, modified, and extra files', async () => {
  const ws = await makeWorkspace();
  try {
    const inventory = await inventoryDirectory(ws.root);
    await runMigration(inventory.files, ws.contentRoot, ws.manifestPath, {
      generatedAt: '2026-10-21T00:00:00.000Z',
    });
    const target = join(ws.contentRoot, 'raw/2026', ws.name);
    await writeFile(target, 'tampered', 'utf8');
    await writeFile(join(ws.contentRoot, 'raw/2026', '2026额外：文件--财经.md'), 'x', 'utf8');
    const report = await verifyMigration(ws.contentRoot, ws.manifestPath);
    assert.equal(report.ok, false);
    assert.equal(report.mismatched.length, 1);
    assert.match(report.mismatched[0], /size|Checksum/);
    assert.equal(report.extra.length, 1);
    assert.equal(report.missing.length, 0);

    await rm(target);
    const missingReport = await verifyMigration(ws.contentRoot, ws.manifestPath);
    assert.equal(missingReport.missing.length, 1);
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});
