import { describe, expect, it } from 'vitest';
import { highlight, isEdited, move, restorePlaceholders } from './text';

describe('restorePlaceholders', () => {
  it('restores known placeholders and keeps unknown ones masked', () => {
    expect(restorePlaceholders('Hi [NAME_1], mail [EMAIL_1] or [PHONE_2]', { '[NAME_1]': 'Priya', '[EMAIL_1]': 'p@x.com' }))
      .toBe('Hi Priya, mail p@x.com or [PHONE_2]');
  });
  it('does not touch look-alike text', () => {
    expect(restorePlaceholders('[NAME_X] [name_1]', { '[NAME_1]': 'A' })).toBe('[NAME_X] [name_1]');
  });
});

describe('highlight', () => {
  const text = 'need a modern website, something simple';
  it('splits text into exact segments', () => {
    const segs = highlight(text, [{ start: 7, end: 13, key: 'design', tone: 'unclear' }]);
    expect(segs.map((s) => s.text).join('')).toBe(text);
    expect(segs[1]).toEqual({ text: 'modern', key: 'design', tone: 'unclear' });
  });
  it('drops overlapping and out-of-range spans', () => {
    const segs = highlight(text, [
      { start: 7, end: 21, key: 'a', tone: 'confirmed' },
      { start: 7, end: 13, key: 'b', tone: 'vague' },
      { start: 30, end: 999, key: 'c', tone: 'vague' },
    ]);
    expect(segs.filter((s) => s.key).map((s) => s.key)).toEqual(['a']);
    expect(segs.map((s) => s.text).join('')).toBe(text);
  });
});

describe('isEdited', () => {
  it('ignores line-ending and surrounding whitespace differences', () => {
    expect(isEdited('Hi,\n\n1. Q?', 'Hi,\r\n\r\n1. Q?  ')).toBe(false);
  });
  it('detects real edits (drives "Edited by you")', () => {
    expect(isEdited('Thank you!', 'Thanks so much!')).toBe(true);
  });
});

describe('move', () => {
  it('reorders and ignores out-of-range moves', () => {
    expect(move([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(move([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
  });
});
