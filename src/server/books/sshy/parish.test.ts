import { describe, expect, test } from 'bun:test';

import { parishOf } from './parish';

describe('the parish of an archive', () => {
  const parishes = [
    'Haukivuori',
    'Joroinen',
    'Kauhava',
    'Juva - Jockas',
    'Mikkeli - S:t Michel',
    'Mikkelin tuomiokirkkosrk',
    'Pieksämäki'
  ].map((name, i) => ({ id: String(i + 1), name }));

  function found(title: string | null, spellings: string[] = []) {
    return parishOf({ title, spellings }, parishes)?.name ?? null;
  }

  test('is found by a spelling', () => {
    expect(found(null, ['Mikkelin maaseurakunta', 'Mikkeli'])).toBe(
      'Mikkeli - S:t Michel'
    );
    expect(found(null, ['Pieksamaki'])).toBe('Pieksämäki');
    expect(found(null, ['Jockas'])).toBe('Juva - Jockas');
  });

  test('is found by the title of the archive', () => {
    expect(found('Haukivuoren seurakunnan arkisto')).toBe('Haukivuori');
    expect(found('Joroisten seurakunnan arkisto')).toBe('Joroinen');
    expect(found('Juvan seurakunnan arkisto')).toBe('Juva - Jockas');
    expect(found('Pieksämäen seurakunnan arkisto')).toBe('Pieksämäki');
  });

  test.each([
    ['Keksitty', 'Keksityn'],
    ['Lappi', 'Lapin'],
    ['Leppävirta', 'Leppävirran'],
    ['Mikkeli', 'Mikkelin'],
    ['Kiuruvesi', 'Kiuruveden'],
    ['Nurmes', 'Nurmeksen'],
    ['Savitaipale', 'Savitaipaleen'],
    ['Suonenjoki', 'Suonenjoen'],
    ['Sääminki', 'Säämingin'],
    ['Virolahti', 'Virolahden']
  ])('knows the genitive of %s', (name, genitive) => {
    const title = `${genitive} seurakunnan arkisto`;
    expect(parishOf({ title, spellings: [] }, [{ id: '1', name }])?.name).toBe(
      name
    );
  });

  test('is not guessed', () => {
    expect(found('Mikkelin maaseurakunnan arkisto')).toBeNull();
    expect(found('Haukiputaan seurakunnan arkisto')).toBeNull();
    expect(found('Kauhajoen seurakunnan arkisto')).toBeNull();
    expect(found(null)).toBeNull();
  });
});
