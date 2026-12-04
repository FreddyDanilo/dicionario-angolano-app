import { replaceVariants } from './replace-variants';
describe('replaceVariants', () => {
  it('returns the original query as the first element', () => {
    const result = replaceVariants('kamba');
    expect(result[0]).toBe('kamba');
  });
  it('replaces single occurrences based on the rules', () => {
    const result = replaceVariants('kamba');
    expect(result).toContain('camba');
  });
  it('handles words that trigger multiple replacement rules', () => {
    const result = replaceVariants('kwata');
    expect(result).toContain('cuata');
    expect(result).toContain('quata');
  });
  it('handles accents', () => {
    const result = replaceVariants('fuba');
    expect(result).toContain('foba');
    expect(result).toContain('fúba');
  });
});
