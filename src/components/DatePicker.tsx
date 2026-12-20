import { useContext, type ReactNode } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from '@untitledui/icons';
import { getLocalTimeZone, now, parseDate, parseDateTime, toCalendarDateTime, today, type CalendarDate, type DateValue } from '@internationalized/date';
import {
  Button as AriaButton,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  CalendarStateContext,
  DateInput,
  DatePicker as AriaDatePicker,
  DatePickerStateContext,
  DateSegment,
  Dialog,
  Group,
  Heading,
  Popover,
} from 'react-aria-components';
import { HintText } from '@/components/base/input/hint-text';
import { floatVars } from '@/components/base/input/input';
import { Label } from '@/components/base/input/label';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';
import { FormatLocale } from './FormatLocale';
import { TimeColumns } from './TimePicker';

/** "YYYY-MM-DD" (or "YYYY-MM-DDTHH:mm" with time) as a picker value; anything else is empty. */
export function toValue(value: string, withTime: boolean): DateValue | null {
  if (!value) return null;
  try {
    return withTime ? parseDateTime(value.slice(0, 16)) : parseDate(value.slice(0, 10));
  } catch {
    return null;
  }
}

/** A picker value back as "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm", the way the forms keep dates. */
export function toText(value: DateValue | null, withTime: boolean): string {
  if (!value) return '';
  return withTime ? toCalendarDateTime(value).toString().slice(0, 16) : value.toString().slice(0, 10);
}

/**
 * A date (or date and time) typed into segments or picked from a calendar (and, with time, hour
 * and minute columns beside it; picking a date then keeps it open until Done). Values go in and
 * out as strings, like a native date input's, so forms keep their state as text.
 */
export function DatePicker({
  label,
  'aria-label': ariaLabel,
  value,
  onChange,
  withTime = false,
  size = 'md',
  isRequired,
  isInvalid,
  hint,
  min,
  max,
}: {
  label?: string;
  'aria-label'?: string;
  value: string;
  onChange: (value: string) => void;
  withTime?: boolean;
  size?: 'sm' | 'md';
  isRequired?: boolean;
  isInvalid?: boolean;
  hint?: string;
  /** The earliest and latest that can be picked, in the same shape as value (render/dateLimits). */
  min?: string;
  max?: string;
}) {
  return (
    <AriaDatePicker
      aria-label={ariaLabel}
      value={toValue(value, withTime)}
      onChange={(v) => onChange(toText(v, withTime))}
      granularity={withTime ? 'minute' : 'day'}
      shouldCloseOnSelect={!withTime}
      minValue={min ? (toValue(min, withTime) ?? undefined) : undefined}
      maxValue={max ? (toValue(max, withTime) ?? undefined) : undefined}
      isRequired={isRequired}
      isInvalid={isInvalid}
      shouldForceLeadingZeros
      className={cx('group flex w-full flex-col gap-1.5', label && 'float-room')}
    >

      <Group
        data-empty={(label && !value) || undefined}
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
          // Inside the outline: rests over the empty date, rises into its top edge (styles/floating-label.css).
          <Label floating isRequired={isRequired}>
            {label}
          </Label>
        )}
        <FormatLocale>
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
        </FormatLocale>
        <AriaButton
          aria-label={t('Open calendar')}
          className="mr-1 flex size-8 shrink-0 items-center justify-center rounded-md text-fg-quaternary outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2"
        >
          <CalendarIcon className="size-4 stroke-[2.25px]" />
        </AriaButton>
      </Group>

      {hint && (
        <HintText isInvalid={isInvalid} className={cx(size === 'sm' && 'text-xs')}>
          {hint}
        </HintText>
      )}

      <Popover
        placement="bottom start"
        offset={4}
        className={({ isEntering, isExiting }) =>
          cx(
            'rounded-xl bg-primary tabular-nums shadow-lg dark:shadow-[0_8px_24px_-6px_rgb(255_255_255/0.09)] outline-hidden',
            isEntering && 'duration-150 ease-out animate-in fade-in placement-bottom:slide-in-from-top-0.5 placement-top:slide-in-from-bottom-0.5',
            isExiting && 'duration-100 ease-in animate-out fade-out',
          )
        }
      >
        <Dialog className="outline-hidden">
          <div className="flex">
            <Calendar className="w-72 p-3">
              <header className="flex items-center justify-between pb-2">
                <AriaButton slot="previous" aria-label={t('Previous month')} className={navButton}>
                  <ChevronLeft className="size-4 stroke-[2.25px]" />
                </AriaButton>
                <Heading className="text-sm font-semibold text-secondary" />
                <AriaButton slot="next" aria-label={t('Next month')} className={navButton}>
                  <ChevronRight className="size-4 stroke-[2.25px]" />
                </AriaButton>
              </header>
              <CalendarGrid className="w-full border-collapse">
                <CalendarGridHeader>{(day) => <CalendarHeaderCell className="pb-1 text-xs font-medium text-tertiary">{day}</CalendarHeaderCell>}</CalendarGridHeader>
                <CalendarGridBody>
                  {(date) => (
                    <CalendarCell
                      date={date}
                      className={({ isSelected, isToday, isOutsideMonth, isDisabled, isFocusVisible }) =>
                        cx(
                          'mx-auto flex size-9 cursor-pointer items-center justify-center rounded-full text-sm tabular-nums outline-hidden transition duration-100 ease-linear',
                          isOutsideMonth ? 'text-tertiary' : 'text-secondary',
                          !isSelected && 'hover:bg-primary_hover',
                          isToday && !isSelected && 'font-semibold text-brand-secondary',
                          isSelected && 'bg-brand-solid font-semibold text-white',
                          // React Aria disables the next and previous month's days; they can still be picked (OutsideMonthDay).
                          isDisabled && !isOutsideMonth && 'cursor-not-allowed opacity-50',
                          isFocusVisible && 'outline-2 outline-offset-2 outline-focus-ring',
                        )
                      }
                    >
                      {({ formattedDate, isOutsideMonth }) => (isOutsideMonth ? <OutsideMonthDay date={date}>{formattedDate}</OutsideMonthDay> : formattedDate)}
                    </CalendarCell>
                  )}
                </CalendarGridBody>
              </CalendarGrid>
            </Calendar>
            {withTime && <PickerTime />}
          </div>
          <PickerFooter withTime={withTime} onChange={onChange} />
        </Dialog>
      </Popover>
    </AriaDatePicker>
  );
}

/**
 * A day of the previous or next month shown around this one. React Aria always disables those
 * cells; a click picks the day anyway (and turns to its month), unless it is outside min/max.
 */
export function OutsideMonthDay({ date, children }: { date: CalendarDate; children: ReactNode }) {
  const state = useContext(CalendarStateContext);
  const blocked = !state || state.isInvalid(date) || state.isDisabled || state.isReadOnly;
  return (
    <span
      className={cx('flex size-full items-center justify-center rounded-[inherit]', blocked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer')}
      onClick={() => {
        if (blocked) return;
        state.setFocusedDate(date);
        state.selectDate(date);
      }}
    >
      {children}
    </span>
  );
}

const navButton =
  'flex size-8 items-center justify-center rounded-md text-fg-quaternary outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2';

/** The time columns beside the calendar: a time picked before the date waits for it. */
function PickerTime() {
  const state = useContext(DatePickerStateContext);
  const time = state?.timeValue && 'hour' in state.timeValue ? state.timeValue : null;
  return (
    <div className="border-l border-secondary">
      <TimeColumns value={time} onChange={(v) => state?.setTimeValue(v)} />
    </div>
  );
}

/** Today (Now) and Clear under the calendar, and Done when it has a time. */
function PickerFooter({ withTime, onChange }: { withTime: boolean; onChange: (value: string) => void }) {
  const state = useContext(DatePickerStateContext);
  const pick = (value: string) => {
    onChange(value);
    state?.close();
  };
  const footButton = 'rounded-md px-2 py-1 text-sm font-semibold outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2';

  return (
    <div className="flex items-center justify-between border-t border-secondary px-3 py-2">
      <AriaButton
        className={cx(footButton, 'text-brand-secondary hover:bg-brand-primary_alt')}
        onPress={() => pick(withTime ? toText(now(getLocalTimeZone()), true) : today(getLocalTimeZone()).toString())}
      >
        {withTime ? t('Now') : t('Today')}
      </AriaButton>
      <div className="flex items-center gap-1">
        <AriaButton className={cx(footButton, 'text-tertiary hover:bg-primary_hover')} onPress={() => pick('')}>
          {t('Clear')}
        </AriaButton>
        {withTime && (
          <AriaButton className={cx(footButton, 'text-brand-secondary hover:bg-brand-primary_alt')} onPress={() => state?.setOpen(false)}>
            {t('Done')}
          </AriaButton>
        )}
      </div>
    </div>
  );
}
