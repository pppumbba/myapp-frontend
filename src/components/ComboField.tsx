import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from '@untitledui/icons';
import { useFilter } from 'react-aria';
import { Button as AriaButton, ComboBox, Group, Input, ListBox } from 'react-aria-components';
import { HintText } from '@/components/base/input/hint-text';
import { floatVars } from '@/components/base/input/input';
import { Label } from '@/components/base/input/label';
import { Popover } from '@/components/base/select/popover';
import { SelectItem } from '@/components/base/select/select-item';
import { SelectContext } from '@/components/base/select/select-shared';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

export interface ComboOption {
  id: string;
  label: string;
}

/**
 * A searchable select: type to narrow the list, or open it with the chevron. Values are
 * strings, '' meaning nothing picked; emptying the text clears the value.
 * onSearch hears the typed text, for lists loaded from the server: then the caller narrows items,
 * otherwise the field does (React Aria leaves a controlled items list unfiltered). addon sits inside the
 * field before the chevron (a lookup's browse button).
 */
export function ComboField({
  label,
  'aria-label': ariaLabel,
  items,
  value,
  onChange,
  onSearch,
  isLoading,
  placeholder = t('Choose…'),
  size = 'md',
  isRequired,
  isInvalid,
  hint,
  labelTooltip,
  isOptional,
  addon,
  isDisabled,
}: {
  label?: string;
  'aria-label'?: string;
  items: ComboOption[];
  value: string;
  onChange: (value: string) => void;
  onSearch?: (text: string) => void;
  isLoading?: boolean;
  placeholder?: string;
  size?: 'sm' | 'md';
  isRequired?: boolean;
  isInvalid?: boolean;
  hint?: string;
  /** A help icon after the label, showing this on hover. */
  labelTooltip?: string;
  /** Shows "(optional)" after the label. */
  isOptional?: boolean;
  addon?: ReactNode;
  /** Shown but not changeable (e.g. a form script made it read-only). */
  isDisabled?: boolean;
}) {
  const { contains } = useFilter({ sensitivity: 'base' });
  const groupRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // What was typed, and whether the list was opened with the chevron (then it shows everything).
  const [text, setText] = useState('');
  const [showAll, setShowAll] = useState(false);
  const selectedLabel = items.find((i) => i.id === value)?.label;
  const shown = useMemo(
    // The picked value's own name in the box isn't a search.
    () => (onSearch || showAll || !text || text === selectedLabel ? items : items.filter((i) => contains(i.label, text))),
    [items, onSearch, showAll, text, selectedLabel, contains],
  );

  return (
    <SelectContext.Provider value={{ size }}>
      <ComboBox
        aria-label={ariaLabel}
        items={shown}
        selectedKey={value || null}
        onSelectionChange={(key) => key !== null && onChange(String(key))}
        onInputChange={(next) => {
          setText(next);
          setShowAll(false);
          onSearch?.(next);
          if (next === '' && value) onChange('');
        }}
        onOpenChange={(open, trigger) => open && trigger === 'manual' && setShowAll(true)}
        defaultFilter={contains}
        menuTrigger="input"
        allowsEmptyCollection
        isRequired={isRequired}
        isInvalid={isInvalid}
        isDisabled={isDisabled}
        className={cx('flex w-full flex-col gap-1.5', label && 'float-room')}
      >
        <Group
          ref={groupRef}
          style={label ? floatVars(size === 'sm' ? 'sm' : 'md') : undefined}
          // Enter after typing, with no choice highlighted by the arrows, picks the first match.
          onKeyDownCapture={(e) => {
            const typed = text !== '' && text !== selectedLabel;
            if (e.key !== 'Enter' || !typed || !shown.length || listRef.current?.querySelector('[data-focused]')) return;
            e.preventDefault();
            e.stopPropagation();
            onChange(shown[0].id);
          }}
          className={({ isFocusWithin }) =>
            cx(
              'relative flex w-full items-center rounded-lg bg-primary shadow-xs ring-1 ring-primary transition-shadow duration-100 ease-linear ring-inset',
              label && 'float-field',
              isFocusWithin && 'ring-2 ring-brand',
              isInvalid && (isFocusWithin ? 'ring-2 ring-error' : 'ring-error_subtle'),
              isDisabled && 'bg-secondary shadow-none',
            )
          }
        >
          {label && (
            // Inside the outline: rests over the empty field, rises into its top edge (styles/floating-label.css).
            <Label floating isRequired={isRequired} isOptional={isOptional} tooltip={labelTooltip}>
              {label}
            </Label>
          )}
          <Input
            placeholder={placeholder}
            className={cx(
              'min-w-0 flex-1 truncate bg-transparent py-2 pl-3 font-medium text-primary outline-hidden placeholder:font-normal placeholder:text-placeholder',
              size === 'sm' ? 'text-sm' : 'text-md',
            )}
          />
          {addon}
          <AriaButton
            aria-label={t('Show choices')}
            className="mr-1 flex size-8 shrink-0 items-center justify-center rounded-md text-fg-quaternary outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2"
          >
            <ChevronDown className="size-4 stroke-[2.25px]" />
          </AriaButton>
        </Group>

        {hint && (
          <HintText isInvalid={isInvalid} className={cx(size === 'sm' && 'text-xs')}>
            {hint}
          </HintText>
        )}

        <Popover size={size} triggerRef={groupRef} style={{ width: groupRef.current?.offsetWidth }}>
          <ListBox
            ref={listRef}
            className="outline-hidden"
            renderEmptyState={() => <p className="px-3 py-2 text-sm text-tertiary">{isLoading ? t('Loading…') : t('No matches')}</p>}
          >
            {(item: ComboOption) => <SelectItem id={item.id} label={item.label} />}
          </ListBox>
        </Popover>
      </ComboBox>
    </SelectContext.Provider>
  );
}
