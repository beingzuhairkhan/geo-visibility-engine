import { extractBrandNames } from './visibility.provider';

describe('visibility brand extraction', () => {
  it('counts tracked brand aliases once and preserves additional recommended brands', () => {
    const brands = extractBrandNames([
      '1. The Derma Co | Serum Alpha | A listed option.',
      '2. Derma Co | Serum Beta | Another listed option.',
      '3. WOW | Hair Oil | A listed option.',
      '4. Minimalist | Hair Serum | A listed option.',
      '5. Mama Earth | Hair Care Product | A listed option.',
      'WOW Skin Science and Pilgrim are also mentioned.',
    ].join('\n'));

    expect(brands).toHaveLength(5);
    expect(brands).toEqual(expect.arrayContaining(['The Derma Co', 'WOW Skin Science', 'Minimalist', 'Mamaearth', 'Pilgrim']));
  });

  it('extracts non-tracked brand names from ranked recommendations', () => {
    expect(extractBrandNames('1. Bare Anatomy | Anti-Hairfall Shampoo | One line.\n2. Plum | Hair Serum | One line.\n3. WOW Skin Science | Hair Oil | One line.'))
      .toEqual(['Plum', 'WOW Skin Science', 'Bare Anatomy']);
  });
});
