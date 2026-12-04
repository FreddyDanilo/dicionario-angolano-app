import { capitalizeFirst } from './capitalize-first';
describe('capitalizeFirst', () => {
  it('capitalizes the first letter of a lowercase string', () => {
    expect(capitalizeFirst('kamba')).toBe('Kamba');
  });
  it('keeps the first letter capitalized if it already is', () => {
    expect(capitalizeFirst('Mwangole')).toBe('Mwangole');
  });
  it('returns an empty string if an empty string is provided', () => {
    expect(capitalizeFirst('')).toBe('');
  });
  it('handles single character strings', () => {
    expect(capitalizeFirst('a')).toBe('A');
    expect(capitalizeFirst('Z')).toBe('Z');
  });
});
