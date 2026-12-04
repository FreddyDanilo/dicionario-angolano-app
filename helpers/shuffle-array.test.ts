import { shuffleArray } from './shuffle-array';
describe('shuffleArray', () => {
  it('returns an array of the same length', () => {
    const array = ['a', 'b', 'c', 'd'];
    const result = shuffleArray([...array]);
    expect(result).toHaveLength(4);
  });
  it('contains all the original elements', () => {
    const array = ['a', 'b', 'c', 'd'];
    const result = shuffleArray([...array]);
    array.forEach(item => {
      expect(result).toContain(item);
    });
  });
  it('mutates the original array', () => {
    const array = ['a', 'b', 'c', 'd'];
    const result = shuffleArray(array);
    expect(result).toBe(array);
  });
});
