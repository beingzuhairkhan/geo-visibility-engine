import { csvCell, deduplicateShareOfVoiceRows, serializeCsv } from './exports.service';

describe('CSV serialization', () => {
  it('keeps one row per run, model, and brand while retaining same-day runs', () => {
    const deduplicated = deduplicateShareOfVoiceRows([
      { runId: 'run-a', values: ['2026-12-21', 'groq:model', 'Pilgrim', 1, 5] },
      { runId: 'run-a', values: ['2026-12-21', 'groq:model', 'Pilgrim', 2, 5] },
      { runId: 'run-a', values: ['2026-12-21', 'groq:model', 'Plum', 1, 5] },
      { runId: 'run-b', values: ['2026-12-21', 'groq:model', 'Pilgrim', 1, 5] },
    ]);
    expect(deduplicated).toEqual([
      ['2026-12-21', 'groq:model', 'Pilgrim', 2, 5],
      ['2026-12-21', 'groq:model', 'Plum', 1, 5],
      ['2026-12-21', 'groq:model', 'Pilgrim', 1, 5],
    ]);
  });
  it.each([
    [undefined, ''],
    [null, ''],
    [0, '0'],
    [false, 'false'],
    ['plain text', 'plain text'],
    ['a,b', '"a,b"'],
    ['a"b', '"a""b"'],
    ['a\rb', '"a\rb"'],
    ['a\nb', '"a\nb"'],
  ])('serializes a cell safely: %s', (value, expected) => {
    expect(csvCell(value)).toBe(expected);
  });

  it('quotes and escapes commas, quotes, and newlines', () => {
    expect(serializeCsv(['question'], [['why, "this"?\nnow']])).toBe('question\r\n"why, ""this""?\nnow"\r\n');
  });
  it('writes only the required header when there are no rows', () => {
    expect(serializeCsv(['a', 'b'], [])).toBe('a,b\r\n');
  });
});
