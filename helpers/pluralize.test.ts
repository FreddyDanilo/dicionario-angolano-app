import { pluralize } from './pluralize';
describe('pluralize', () => {
  it('returns plural if size is greater than 1', () => {
    expect(pluralize({ value: 'palavra', size: 2 })).toBe('palavras');
    expect(pluralize({ value: 'item', size: 10 })).toBe('items');
  });
  it('returns singular if size is 1', () => {
    expect(pluralize({ value: 'palavra', size: 1 })).toBe('palavra');
  });
  it('returns singular if size is 0', () => {
    expect(pluralize({ value: 'palavra', size: 0 })).toBe('palavra');
  });
});
