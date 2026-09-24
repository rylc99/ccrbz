import assert from 'node:assert/strict';
import test from 'node:test';
import { corpusId, CorpusNameError, parseCorpusFilename } from '../src/lib/filename.ts';

const VALID = '2026 抖音电商洞察快﻿3三期必中口诀和技巧--新能源观.md';

test('parses a 2026 corpus filename with embedded BOM', () => {
  const parsed = parseCorpusFilename(VALID);
  assert.equal(parsed.rawName, VALID);
  assert.equal(parsed.year, '2026');
  assert.equal(parsed.title, '2026 抖音电商洞察快﻿3三期必中口诀和技巧');
  assert.equal(parsed.source, '新能源观');
});

test('uses last "--" as separator when title contains separators', () => {
  const parsed = parseCorpusFilename('2026官方--特刊：标题--财经.md');
  assert.equal(parsed.title, '2026官方--特刊：标题');
  assert.equal(parsed.source, '财经');
});

test('rejects invalid filenames with CorpusNameError', () => {
  const invalid = [
    '',
    '   ',
    ' 2026标题--来源.md',
    '2026标题--来源.md ',
    '2026 标题--来源.txt',
    '标题--来源.md',
    '2026标题.md',
    '2026标题--.md',
    '2026--来源.md',
    '../2026标题--来源.md',
    'sub/2026标题--来源.md',
    'sub\\2026标题--来源.md',
    '.',
    '..',
  ];
  for (const name of invalid) {
    assert.throws(() => parseCorpusFilename(name), CorpusNameError, `Expected failure for ${name}`);
  }
});

test('corpusId is deterministic and distinguishes format characters', () => {
  const clean = '2026快3技巧--财经.md';
  const withBom = '2026快﻿3技巧--财经.md';
  assert.match(corpusId(clean), /^doc-[0-9a-f]{8}$/);
  assert.equal(corpusId(clean), corpusId(clean));
  assert.notEqual(corpusId(clean), corpusId(withBom));
});
