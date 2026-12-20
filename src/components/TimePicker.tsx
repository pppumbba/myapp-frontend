import { useEffect, useRef } from 'react';
import { Clock } from '@untitledui/icons';
import { Time, getLocalTimeZone, now, parseTime } from '@internationalized/date';
import { Button as AriaButton, DateInput, DateSegment, Dialog, DialogTrigger, Group, Popover, TimeField, useLocale } from 'react-aria-components';
import { HintText } from '@/components/base/input/hint-text';
import { floatVars } from '@/components/base/input/input';
import { Label } from '@/components/base/input/label';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';
import { twelveHour, useDateFormats } from '@/lib/dateFormat';
import { FormatLocale } from './FormatLocale';

/** "HH:mm" (or "HH:mm:ss") as a picker value; anything else is empty. */
export function toTime(value: string): Time | null {
  if (!value) return null;
  try {
    return parseTime(value.slice(0, 5));
  } catch {
    return null;
  }
}

/** A time back as "HH:mm", the way the forms keep times. */
export const timeText = (time: { hour: number; minute: number } | null) => (time ? `${String(time.hour).padStart(2, '0')}:${String(time.minute).padStart(2, '0')}` : '');

/** Whether times have AM/PM: the profile's time format, else this locale's way. */
function useTwelveHour(): boolean {
  const { locale } = useLocale();
  return twelveHour(locale, useDateFormats());
}

/**
 * Hours, minutes (every five, plus the one set if it falls between) and AM/PM where times use it,
 * as columns to click: what the time picker shows, and the date picker beside its calendar for a
 * date and time.
 */
export function TimeColumns({
  value,
  onChange,
  onMinute,
}: {
  value: { hour: number; minute: number } | null;
  onChange: (time: Time) => void;
  /** After a minute is picked (the time picker closes then). */
  onMinute?: () => void;
}) {
  const twelve = useTwelveHour();
  const current = now(getLocalTimeZone());
  const hour = value?.hour;
  const minute = value?.minute;
  const pm = (hour ?? current.hour) >= 12;

  const hours = twelve ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => (h % 12) + (pm ? 12 : 0)) : Array.from({ length: 24 }, (_, h) => h);
  const minutes = Array.from({ length: 12 }, (_, i) => i * 5);
  if (minute !== undefined && !minutes.includes(minute)) minutes.splice(Math.ceil(minute / 5), 0, minute);

  const pick = (h: number, m: number) => onChange(new Time(h, m));
  const hourLabel = (h: number) => (twelve ? String(h % 12 || 12) : String(h).padStart(2, '0'));

  return (
    <div className="flex min-h-0 flex-1 gap-1 p-2" data-no-rubber-band>
      <Column label={t('Hour')} items={hours} selected={hour} text={hourLabel} onPick={(h) => pick(h, minute ?? 0)} />
      <Column label={t('Minute')} items={minutes} selected={minute} text={(m) => String(m).padStart(2, '0')} onPick={(m) => {
          pick(hour ?? current.hour, m);
          onMinute?.();
        }}
      />
      {twelve && (
        <Column
          label={t('AM/PM')}
          items={[0, 12]}
          selected={hour === undefined ? undefined : pm ? 12 : 0}
          text={(x) => (x ? 'PM' : 'AM')}
          onPick={(x) => pick(((hour ?? current.hour) % 12) + x, minute ?? 0)}
        />
      )}
    </div>
  );
}

/** One scrolling column of choices; the chosen one is scrolled into the middle when it opens. */
function Column({ label, items, selected, text, onPick }: { label: string; items: number[]; selected?: number; text: (n: number) => string; onPick: (n: number) => void }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = list.current;
    const chosen = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (box && chosen) box.scrollTop = chosen.offsetTop - box.clientHeight / 2 + chosen.clientHeight / 2;
    // Only when it opens: a click shouldn't jump the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={list} role="group" aria-label={label} className="relative flex max-h-72 min-h-0 w-20 flex-1 flex-col gap-0.5 overflow-y-auto [scrollbar-width:none]">
      {items.map((n) => (
        <AriaButton
          key={n}
          aria-pressed={n === selected}
          onPress={() => onPick(n)}
          className={cx(
            'flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-sm tabular-nums outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
            n === selected ? 'bg-brand-solid font-semibold text-white' : 'text-secondary hover:bg-primary_hover',
          )}
        >
          {text(n)}
        </AriaButton>
      ))}
    </div>
  );
}

/**
 * A time typed into segments or picked from columns, built like DatePicker. Values go in and out
 * as "HH:mm" strings, like a native time input's. Written 12- or 24-hour as the profile says.
 */
export function TimePicker(props: {
  label?: string;
  'aria-label'?: string;
  value: string;
  onChange: (value: string) => void;
  size?: 'sm' | 'md';
  isRequired?: boolean;
  isInvalid?: boolean;
  hint?: string;
  /** The earliest and latest time, "HH:mm". */
  min?: string;
  max?: string;
}) {
  return (
    <FormatLocale>
      <TimeFieldPicker {...props} />
    </FormatLocale>
  );
}

function TimeFieldPicker({
  label,
  'aria-label': ariaLabel,
  value,
  onChange,
  size = 'md',
  isRequired,
  isInvalid,
  hint,
  min,
  max,
}: Parameters<typeof TimePicker>[0]) {
  const group = useRef<HTMLDivElement>(null);
  const time = toTime(value);
  const footButton = 'rounded-md px-2 py-1 text-sm font-semibold outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2';

  return (
    <TimeField
      aria-label={ariaLabel}
      value={time}
      onChange={(v) => onChange(timeText(v))}
      minValue={toTime(min ?? '') ?? undefined}
      maxValue={toTime(max ?? '') ?? undefined}
      isRequired={isRequired}
      isInvalid={isInvalid}
      shouldForceLeadingZeros
      className={cx('group flex w-full flex-col gap-1.5', label && 'float-room')}
    >
      <Group
        ref={group}
        data-empty={(label && !time) || undefined}
        style={label ? floatVars(size === 'sm' ? 'sm' : 'md') : undefined}
        className={({ isFocusWithin }) =>
          cx(
            'relative flex w-full items-center rounded-lg bg-primary shadow-xs ring-1 ring-primary transition-shadow duration-100 ease-linear ring-inset',
            label && 'float-field',
            isFocusWithin && 'ring-2 ring-brand',
            isInvalid && (isFocusWithin ? 'ring-2 ring-error' : 'ring-error_subtle'),
          )
        }
      >
        {label && (
          // Inside the outline: rests over the empty time, rises into its top edge (styles/floating-label.css).
          <Label floating isRequired={isRequired}>
            {label}
          </Label>
        )}
        <DateInput className={cx('flex min-w-0 flex-1 overflow-hidden transition-opacity duration-150', label && 'float-rest-hide', size === 'sm' ? 'py-2 pl-3 text-sm' : 'py-2 pl-3 text-md')}>
          {(segment) => (
            <DateSegment
              segment={segment}
              className={cx(
                'rounded px-0.5 text-primary tabular-nums caret-transparent focus:bg-brand-solid focus:font-medium focus:text-white focus:outline-hidden',
                segment.isPlaceholder && 'text-placeholder',
                segment.type === 'literal' && 'text-fg-quaternary',
              )}
            />
          )}
        </DateInput>
        <DialogTrigger>
          <AriaButton
            aria-label={t('Choose a time')}
            className="mr-1 flex size-8 shrink-0 items-center justify-center rounded-md text-fg-quaternary outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2"
          >
            <Clock className="size-4 stroke-[2.25px]" />
          </AriaButton>
          <Popover
            triggerRef={group}
            placement="bottom start"
            offset={4}
            className={({ isEntering, isExiting }) =>
              cx(
                // A column (columns, then Now and Clear) the columns shrink in when there is little room.
                'flex min-w-(--trigger-width) flex-col overflow-hidden rounded-xl bg-primary tabular-nums shadow-lg dark:shadow-[0_8px_24px_-6px_rgb(255_255_255/0.09)] outline-hidden',
                isEntering && 'duration-150 ease-out animate-in fade-in placement-bottom:slide-in-from-top-0.5 placement-top:slide-in-from-bottom-0.5',
                isExiting && 'duration-100 ease-in animate-out fade-out',
              )
            }
          >
            <Dialog className="flex min-h-0 flex-1 flex-col outline-hidden">
              {({ close }) => (
                <>
                  <TimeColumns value={time} onChange={(v) => onChange(timeText(v))} onMinute={close} />
                  <div className="flex shrink-0 items-center justify-between gap-4 border-t border-secondary px-3 py-2">
                    <AriaButton
                      className={cx(footButton, 'text-brand-secondary hover:bg-brand-primary_alt')}
                      onPress={() => {
                        onChange(timeText(now(getLocalTimeZone())));
                        close();
                      }}
                    >
                      {t('Now')}
                    </AriaButton>
                    <AriaButton
                      className={cx(footButton, 'text-tertiary hover:bg-primary_hover')}
                      onPress={() => {
                        onChange('');
                        close();
                      }}
                    >
                      {t('Clear')}
                    </AriaButton>
                  </div>
                </>
              )}
            </Dialog>
          </Popover>
        </DialogTrigger>
      </Group>

      {hint && (
        <HintText isInvalid={isInvalid} className={cx(size === 'sm' && 'text-xs')}>
          {hint}
        </HintText>
      )}
    </TimeField>
  );
}
