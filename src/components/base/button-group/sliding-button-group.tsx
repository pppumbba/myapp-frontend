import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { cx } from "@/utils/cx";
import { ButtonGroup, ButtonGroupItem } from "./button-group";

interface SlidingButtonGroupProps<K extends string> {
    /** The picked option. */
    value: K;
    options: { id: K; label: string }[];
    onChange: (value: K) => void;
    "aria-label": string;
    className?: string;
}

/**
 * A one-pick button group with one highlight behind the picked button; a new pick slides it across
 * (left/width transition). The dashboard date ranges and the calendar views use it.
 */
export function SlidingButtonGroup<K extends string>({ value, options, onChange, className, ...aria }: SlidingButtonGroupProps<K>) {
    const group = useRef<HTMLDivElement>(null);
    const [place, setPlace] = useState<{ left: number; width: number } | null>(null);

    // Measured again when the group resizes (fonts loading, translated labels), so it never sits off.
    useLayoutEffect(() => {
        const el = group.current;
        if (!el) return;
        const measure = () => {
            const picked = el.querySelector<HTMLElement>(`[data-option="${value}"]`);
            setPlace(picked ? { left: picked.offsetLeft, width: picked.offsetWidth } : null);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [value]);

    return (
        <ButtonGroup
            ref={group}
            size="sm"
            aria-label={aria["aria-label"]}
            selectedKeys={[value]}
            disallowEmptySelection
            onSelectionChange={(keys) => {
                const [next] = [...keys];
                const option = options.find((o) => o.id === next);
                if (option) onChange(option.id);
            }}
            // A pill-shaped track with no lines: like the cards, a soft shadow in light mode and a faint light glow in dark mode.
            className={cx("gap-0.5 space-x-0 rounded-full bg-primary p-1 shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]", className)}
        >
            {place && (
                // The picked option sits in a pill that slides to the next pick. offsetLeft is measured inside the
                // track's padding, so top/bottom match it (inset-y-1).
                <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-1 rounded-full bg-tertiary transition-[left,width] duration-300 ease-out motion-reduce:transition-none"
                    style={{ left: place.left, width: place.width }}
                />
            )}
            {options.map((o, i) => (
                // See-through, so the sliding pill shows behind the picked one; rounded like it, so hover matches.
                <ButtonGroupItem
                    key={o.id}
                    id={o.id}
                    data-option={o.id}
                    style={{ "--i": i + 1 } as CSSProperties}
                    className="relative z-10 rounded-full first:rounded-full last:rounded-full bg-transparent py-1.5 shadow-none ring-0 not-last:pr-3.5 hover:bg-primary_hover/60 selected:bg-transparent selected:text-primary"
                >
                    {o.label}
                </ButtonGroupItem>
            ))}
        </ButtonGroup>
    );
}
