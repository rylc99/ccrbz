import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parseCorpusFilename } from '../src/lib/filename.ts';
import { inventoryDirectory } from '../src/lib/inventory.ts';
import {
  assertManifest,
  buildManifest,
  MANIFEST_SCHEMA_VERSION,
  readManifest,
  writeManifest,
  ManifestError,
} from '../src/lib/manifest.ts';

function entryFrom(rawName, body, id) {
  const parsed = parseCorpusFilename(rawName);
  return {
    ...parsed,
    id,
    sourcePath: rawName,
    targetPath: `raw/${parsed.year}/${rawName}`,
    bytes: Buffer.byteLength(body),
    sha256: 'a'.repeat(64),
  };
}

const SAMPLE_FILES = [
  entryFrom('2026甲：一--财经.md', 'hello', 'doc-00000001'),
  entryFrom('2026乙：二--财经.md', 'world!', 'doc-00000002'),
];

test('buildManifest produces a deterministic, validatable manifest', () => {
  const manifest = buildManifest(SAMPLE_FILES, '2026-10-21T00:00:00.000Z');
  assert.equal(manifest.schemaVersion, MANIFEST_SCHEMA_VERSION);
  assert.equal(manifest.generatedAt, '2026-10-21T00:00:00.000Z');
  assert.equal(manifest.countsByYear['2026'], 2);
  assert.equal(manifest.totalBytes, 11);
  assert.equal(manifest.files.length, 2);
  assert.deepEqual(assertManifest(manifest), manifest);
});

test('assertManifest rejects schema, checksum, and count corruption', () => {
  const manifest = buildManifest(SAMPLE_FILES, '2026-10-21T00:00:00.000Z');
  const cases = [
    { ...manifest, schemaVersion: 99 },
    { ...manifest, generatedAt: 'not-a-date' },
    { ...manifest, totalBytes: 999 },
    { ...manifest, countsByYear: { '2026': 1 } },
    { ...manifest, files: [{ ...manifest.files[0], sha256: 'bad' }] },
    { ...manifest, files: [{ ...manifest.files[0], path: 'raw/2027/other.md' }] },
    { ...manifest, files: [manifest.files[0], manifest.files[0]] },
    { ...manifest, files: [{ ...manifest.files[0], title: 'wrong' }] },
    null,
    [],
  ];
  for (const bad of cases) {
    assert.throws(() => assertManifest(bad), ManifestError);
  }
});

test('writeManifest and readManifest round-trip and surface bad JSON', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'corpus-manifest-'));
  try {
    const path = join(dir, 'manifest.json');
    const manifest = buildManifest(SAMPLE_FILES, '2026-10-21T00:00:00.000Z');
    await writeManifest(manifest, path);
    assert.deepEqual(await readManifest(path), manifest);
    const raw = await readFile(path, 'utf8');
    assert.ok(raw.endsWith('\n'));

    await writeFile(path, '{ broken', 'utf8');
    await assert.rejects(() => readManifest(path), /Invalid manifest JSON/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manifest built from real inventory uses actual sha256 digests', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'corpus-real-'));
  try {
    const name = '2026真实：样本--财经.md';
    await writeFile(join(dir, name), 'body', 'utf8');
    const inventory = await inventoryDirectory(dir);
    const manifest = buildManifest(inventory.files, '2026-10-21T00:00:00.000Z');
    assert.equal(manifest.files[0].sha256, inventory.files[0].sha256);
    assert.equal(manifest.files[0].id, inventory.files[0].id);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
