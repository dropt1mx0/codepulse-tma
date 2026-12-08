import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CodeSlotEditor } from './CodeScaffoldEditor';

describe('CodeSlotEditor component', () => {
  it('renders scaffold, auto-pairs brackets/quotes, and switches slots', () => {
    const onChange = vi.fn();
    render(
      <CodeSlotEditor
        stepId="step-test"
        languageId="rust"
        template={'fn main() {\n    let a = {{slot_1}};\n    println!("{}", {{slot_2}});\n}'}
        slots={[
          { id: 'slot_1', placeholder: '10' },
          { id: 'slot_2', placeholder: 'a' },
        ]}
        onChange={onChange}
      />,
    );

    expect(screen.getByTestId('mobile-accessory-bar')).toBeInTheDocument();
    expect(screen.getByTestId('next-slot-btn')).toBeInTheDocument();

    // Auto-pair '(' inserts '()' and places cursor inside; then '!' inserts inside -> '(!)'
    fireEvent.click(screen.getByTestId('acc-key-('));
    fireEvent.click(screen.getByTestId('acc-key-!'));

    let lastCall = onChange.mock.calls[onChange.mock.calls.length - 1];
    expect(lastCall[0].slot_1).toBe('(!)');

    // Switch to slot_2 and insert '_'
    fireEvent.click(screen.getByTestId('next-slot-btn'));
    fireEvent.click(screen.getByTestId('acc-key-_'));

    lastCall = onChange.mock.calls[onChange.mock.calls.length - 1];
    expect(lastCall[0].slot_2).toBe('_');
  });

  it('mounts cleanly when locked lines appear between and after editable slots', () => {
    const onChange = vi.fn();
    render(
      <CodeSlotEditor
        stepId="js-interleaved"
        languageId="javascript"
        template={'function clampZero(n) {\n  if ({{slot_1}}) {\n    return 0;\n  }\n  return {{slot_2}};\n}'}
        slots={[
          { id: 'slot_1', placeholder: 'n < 0' },
          { id: 'slot_2', placeholder: 'n' },
        ]}
        onChange={onChange}
      />,
    );

    expect(screen.getByTestId('code-scaffold-editor')).toBeInTheDocument();
  });
});
