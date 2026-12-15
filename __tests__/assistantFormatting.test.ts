/// <reference types="jest" />
import {
  parseAssistantBlocks,
  parseInlineSegments,
} from '@/utils/assistantMessageFormat';

describe('AssistantMessageText formatting parser', () => {
  test('parses headings, bullets, numbered questions, paragraphs, and callouts cleanly', () => {
    const sample = [
      'Your Italy plan is **doable** with a net cost of **$800**.',
      '',
      'Breakdown:',
      '- **Trip budget:** $1,500 in July',
      '- **Laptop sale:** +$700 this month',
      '',
      'Before I lock in the plan:',
      '1. Are flights already booked?',
      '2. Do you want to keep savings untouched?',
      '',
      'Next step: Sell the laptop before paying for non-refundable flights.',
    ].join('\n');

    const blocks = parseAssistantBlocks(sample);
    expect(blocks.map((b) => b.type)).toEqual([
      'paragraph',
      'heading',
      'bullets',
      'heading',
      'numbered',
      'callout',
    ]);

    expect(blocks[1]).toEqual({ type: 'heading', text: 'Breakdown' });
    expect(blocks[2]).toEqual({
      type: 'bullets',
      items: ['**Trip budget:** $1,500 in July', '**Laptop sale:** +$700 this month'],
    });
    expect(blocks[4]).toEqual({
      type: 'numbered',
      items: [
        { index: '1', text: 'Are flights already booked?' },
        { index: '2', text: 'Do you want to keep savings untouched?' },
      ],
    });
    expect(blocks[5]).toEqual({
      type: 'callout',
      label: 'Next step',
      text: 'Sell the laptop before paying for non-refundable flights.',
    });
  });

  test('parses inline bold, italic, and code segments without leaving raw asterisks', () => {
    const segments = parseInlineSegments('Spend **$1,200** in `USD` *after* bills.');
    expect(segments).toEqual([
      { text: 'Spend ' },
      { text: '$1,200', bold: true },
      { text: ' in ' },
      { text: 'USD', code: true },
      { text: ' ' },
      { text: 'after', italic: true },
      { text: ' bills.' },
    ]);
  });
});
