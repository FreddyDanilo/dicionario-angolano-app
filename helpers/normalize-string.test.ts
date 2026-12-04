import { normalizeString } from './normalize-string';
describe('normalizeString', () => {
  it('converts to lowercase and trims whitespace', () => {
    expect(normalizeString('  Kamba  ')).toBe('kamba');
  });
  it('returns empty string if only whitespace is provided', () => {
    expect(normalizeString('   ')).toBe('');
  });
  it('does not affect already normalized strings', () => {
    expect(normalizeString('kamba')).toBe('kamba');
  });
  it('handles empty string', () => {
    expect(normalizeString('')).toBe('');
  });
});
