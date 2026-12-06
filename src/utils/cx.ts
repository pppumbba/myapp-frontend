import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
    extend: {
        theme: {
            text: ["display-xs", "display-sm", "display-md", "display-lg", "display-xl", "display-2xl"],
            // The theme's own shadows (styles/theme.css), so e.g. shadow-none given to a button replaces its shadow-xs-skeuomorphic
            // instead of both staying on it.
            shadow: [
                "skeuomorphic",
                "xs-skeuomorphic",
                "3xl",
                "modern-mockup-inner-sm",
                "modern-mockup-inner-md",
                "modern-mockup-inner-lg",
                "modern-mockup-outer-md",
                "modern-mockup-outer-lg",
            ],
        },
    },
});

/**
 * This function is a wrapper around the twMerge function.
 * It is used to merge the classes inside style objects.
 */
export const cx = twMerge;

/**
 * This function does nothing besides helping us to be able to
 * sort the classes inside style objects which is not supported
 * by the Tailwind IntelliSense by default.
 */
export function sortCx<T extends Record<string, string | number | Record<string, string | number | Record<string, string | number>>>>(classes: T): T {
    return classes;
}
