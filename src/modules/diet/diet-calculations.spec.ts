import { calculateBmi, classifyBmi } from './diet-calculations';

describe('diet calculations', () => {
  it('computes BMI and WHO category labels', () => {
    expect(calculateBmi(165, 68)).toBe(25);
    expect(classifyBmi(18.4)).toBe('underweight');
    expect(classifyBmi(22)).toBe('normal');
    expect(classifyBmi(27)).toBe('overweight');
    expect(classifyBmi(32)).toBe('obesity');
  });
});
