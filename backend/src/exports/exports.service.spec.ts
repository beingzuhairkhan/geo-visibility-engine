import { serializeCsv } from './exports.service';

describe('CSV serialization', () => {
  it('quotes and escapes commas, quotes, and newlines', () => {
    expect(serializeCsv(['question'], [['why, "this"?\nnow']])).toBe('question\r\n"why, ""this""?\nnow"\r\n');
  });
  it('writes only the required header when there are no rows', () => {
    expect(serializeCsv(['a', 'b'], [])).toBe('a,b\r\n');
  });
});
