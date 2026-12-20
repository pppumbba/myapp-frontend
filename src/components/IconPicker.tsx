import { useEffect, useId, useMemo, useRef, useState, type FC } from 'react';
import { ChevronDown, SearchLg } from '@untitledui/icons';
import { Button as AriaButton, Dialog, DialogTrigger } from 'react-aria-components';
import { floatVars } from '@/components/base/input/input';
import { Label } from '@/components/base/input/label';
import { HintText } from '@/components/base/input/hint-text';
import { Input } from '@/components/base/input/input';
import { Popover } from '@/components/base/select/popover';
import { sizes } from '@/components/base/select/select-shared';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

type IconSet = Record<string, FC<{ className?: string }>>;

interface IconPickerProps {
  label?: string;
  tooltip?: string;
  isOptional?: boolean;
  /** The icons to pick from, by the name that is saved. */
  icons: IconSet;
  /** The saved name; empty or null for none. */
  value: string | null | undefined;
  /** Gets null for none. */
  onChange: (name: string | null) => void;
  /** What none means, e.g. "Usual for this kind". Default: None. */
  noneLabel?: string;
  hint?: string;
  isInvalid?: boolean;
  /** Matches the select field of the same size. */
  size?: 'sm' | 'md';
}

/** "shield" → "Shield": the saved names read as labels. */
const nameOf = (key: string) => key.charAt(0).toUpperCase() + key.slice(1).replace(/[_-]/g, ' ');

/**
 * A field like a select: it shows the picked icon and its name, and opens a grid of icon tiles
 * to choose from (None first), with a search above them. Choosing closes it. A saved name that isn't in the set is kept and
 * noted, not lost. Animated icons play when their tile is pressed.
 */
export function IconPicker({ label, tooltip, isOptional, icons, value, onChange, noneLabel, hint, isInvalid, size = 'md' }: IconPickerProps) {
  const labelId = useId();
  const [isOpen, setOpen] = useState(false);
  const none = noneLabel ?? t('None');
  const Current = value ? icons[value] : undefined;
  const unknown = value && !Current ? value : null;
  const pick = (name: string | null) => {
    onChange(name);
    setOpen(false);
  };
  return (
    <div className={cx('flex flex-col gap-1.5', label && 'float-room')}>
      {/* The label sits in the button's outline: resting while no icon is picked, risen once one is (styles/floating-label.css). */}
      <div className={cx('flex', label && 'float-field')} data-empty={(label && !value) || undefined} data-open={isOpen || undefined} style={label ? floatVars(size === 'sm' ? 'sm' : 'md') : undefined}>
      {label && (
        <Label floating id={labelId} tooltip={tooltip} isOptional={isOptional}>
          {label}
        </Label>
      )}
      <DialogTrigger isOpen={isOpen} onOpenChange={setOpen}>
        <AriaButton
          aria-labelledby={label ? labelId : undefined}
          aria-label={label ? undefined : t('Icon')}
          className={({ isFocusVisible }) =>
            cx(
              'relative flex w-full cursor-pointer items-center justify-start rounded-lg bg-primary text-left shadow-xs ring-1 ring-primary outline-hidden transition duration-100 ease-linear ring-inset',
              sizes[size].root,
              (isFocusVisible || isOpen) && 'ring-2 ring-brand',
              isInvalid && 'ring-error_subtle',
            )
          }
        >
          {Current && <Current className={cx('shrink-0 text-fg-quaternary', size === 'sm' ? 'size-4' : 'size-5')} />}
          <span className={cx('truncate', sizes[size].text, value ? 'font-medium text-primary' : 'text-placeholder', label && 'float-rest-hide')}>{value ? nameOf(value) : none}</span>
          <ChevronDown aria-hidden="true" className="ml-auto size-4 shrink-0 stroke-[2.25px] text-fg-quaternary" />
        </AriaButton>
        <Popover size="lg" placement="bottom start" className="w-auto! max-w-[calc(100vw-2rem)] p-2">
          <Dialog aria-label={label ?? t('Icon')} className="outline-hidden">
            <IconGrid icons={icons} value={value} none={none} onPick={pick} />
          </Dialog>
        </Popover>
      </DialogTrigger>
      </div>
      {(hint || unknown) && (
        <HintText isInvalid={isInvalid}>{hint ?? t('Saved as “{name}”, which is not one of these icons.', { name: unknown ?? '' })}</HintText>
      )}
    </div>
  );
}

/** Everyday words each icon answers to in the search, besides its own name. */
const WORDS: Record<string, string> = {
  cart: 'shop buy order purchase sale',
  plus: 'add new create',
  file: 'document page text',
  receipt: 'invoice bill payment money',
  database: 'data table storage backup',
  folder: 'group directory',
  grid: 'apps dashboard tiles layout',
  home: 'start main house',
  package: 'box product stock inventory item',
  chart: 'report stats analytics graph',
  calendar: 'date schedule event booking',
  users: 'people team clients customers staff',
  truck: 'delivery shipping transport',
  search: 'find look',
  settings: 'setup gear config options',
  tool: 'wrench maintenance repair',
  trash: 'delete remove bin',
  zap: 'fast quick action lightning',
  star: 'favourite favorite sparkles',
  clock: 'time history recent',
  share: 'send',
  globe: 'web world website internet',
  link: 'url chain',
  mail: 'email message letter',
  shield: 'security admin permission',
  edit: 'pencil change',
  copy: 'duplicate',
  eye: 'view show preview',
  check: 'done approve tick',
  upload: 'import',
  briefcase: 'work job business portfolio',
  boxes: 'warehouse stock inventory',
  archive: 'store old box',
  bookmark: 'save saved',
  book: 'manual guide docs learn',
  clipboard: 'task checklist audit',
  done: 'complete check approved',
  money: 'dollar price sales revenue invoice',
  wallet: 'payment balance cash',
  card: 'payment credit pay',
  coins: 'cash payment payroll salary',
  handshake: 'deal partner contract agreement',
  pie: 'report share chart',
  trending: 'growth up sales trend',
  gauge: 'meter speed performance kpi',
  activity: 'pulse monitor log',
  user: 'person profile account',
  user_plus: 'invite add person signup',
  id_card: 'badge identity employee',
  message: 'chat comment talk',
  phone: 'call contact',
  map: 'location place address pin',
  route: 'trip path delivery',
  car: 'vehicle fleet',
  plane: 'travel flight trip',
  ship: 'shipping sea freight',
  school: 'education student course class',
  health: 'doctor medical clinic patient',
  heart: 'like love favourite',
  coffee: 'cafe break',
  food: 'kitchen menu restaurant recipe',
  ticket: 'event support booking',
  party: 'event celebrate',
  lock: 'security private password',
  key: 'access password',
  fingerprint: 'identity login security',
  layers: 'stack levels',
  workflow: 'process flow steps',
  kanban: 'board tasks project',
  download: 'export save',
  refresh: 'sync reload',
  history: 'log past recent',
  timer: 'stopwatch time',
  alarm: 'reminder clock alert',
  calendar_check: 'appointment booked schedule',
  bell: 'notification alert',
  bot: 'ai robot assistant automation',
  terminal: 'code console command',
  cloud: 'sync backup online',
  wifi: 'network internet',
  gallery: 'images photos pictures',
  stamp: 'approve seal',
  legal: 'law court contract',
  construction: 'build site project',
  lab: 'science test research',
  leaf: 'nature green eco',
  rocket: 'launch start',
  compass: 'explore navigate direction',
  languages: 'translate language',
  sliders: 'filter settings adjust',
};

const tile = (picked: boolean) =>
  cx(
    'flex size-9 items-center justify-center rounded-md outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
    picked ? 'bg-brand-solid text-white' : 'text-fg-quaternary ring-1 ring-secondary ring-inset hover:bg-primary_hover hover:text-fg-quaternary_hover',
  );

/**
 * The popup: a search over the icons' names (and WORDS), then the tiles. It opens with the search
 * focused, a frame late as the dialog first focuses itself; Enter picks the first icon shown.
 * None shows only while nothing is typed. Mounted afresh on each open, so the search starts empty.
 */
function IconGrid({ icons, value, none, onPick }: { icons: IconSet; value: string | null | undefined; none: string; onPick: (name: string | null) => void }) {
  const [query, setQuery] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => box.current?.querySelector<HTMLInputElement>('input')?.focus());
    return () => cancelAnimationFrame(id);
  }, []);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = Object.entries(icons);
    return q ? all.filter(([name]) => `${name} ${WORDS[name] ?? ''}`.toLowerCase().includes(q)) : all;
  }, [icons, query]);

  return (
    <div ref={box} className="flex w-[17.25rem] max-w-full flex-col gap-2 sm:w-[19.75rem]">
      {/* Stays in view while the tiles scroll under it. */}
      <div className="sticky -top-2 z-10 -mx-2 -mt-2 bg-primary px-2 pt-2 pb-0.5">
      <Input
        size="sm"
        icon={SearchLg}
        aria-label={t('Search icons')}
        placeholder={t('Search icons')}
        value={query}
        onChange={setQuery}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && shown[0]) {
            e.preventDefault();
            onPick(shown[0][0]);
          } else {
            // React Aria stops every key here unless passed on: Escape must reach the popup to close it.
            e.continuePropagation();
          }
        }}
      />
      </div>
      {shown.length === 0 ? (
        <p className="px-1 py-3 text-center text-sm text-tertiary">{t('No icons match “{query}”.', { query: query.trim() })}</p>
      ) : (
        <div className="grid grid-cols-7 gap-1 sm:grid-cols-8">
          {!query.trim() && (
            <button type="button" title={none} aria-label={none} aria-pressed={!value} onClick={() => onPick(null)} className={cx(tile(!value), 'text-xs font-semibold')}>
              —
            </button>
          )}
          {shown.map(([name, Icon]) => (
            <button key={name} type="button" title={nameOf(name)} aria-label={nameOf(name)} aria-pressed={value === name} onClick={() => onPick(name)} className={tile(value === name)}>
              <Icon className="size-4" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
