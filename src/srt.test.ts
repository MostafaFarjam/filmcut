import { describe, expect, it } from 'vitest';
import { parseSrt, toSrt } from './srt';

const sample = '\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\nHello <i>world</i>\r\n\r\n2\r\n00:00:03.000 --> 00:00:04.250\r\nline one\r\nline two\r\n\r\nbad block\r\n';

describe('srt', () => {
  it('parses BOM, CRLF, dot separators and multi-line cues', () => {
    const cues = parseSrt(sample);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({ start: 1, end: 2.5, text: 'Hello world' });
    expect(cues[1].text).toBe('line one\nline two');
    expect(cues[1].end).toBe(4.25);
  });
  it('round-trips', () => {
    const cues = parseSrt(sample);
    expect(parseSrt(toSrt(cues))).toEqual(cues);
  });
  it('keeps right-to-left text intact', () => {
    const fa = '1\n00:00:00,000 --> 00:00:01,000\nسلام دنیا\n';
    expect(parseSrt(fa)[0].text).toBe('سلام دنیا');
  });
});
