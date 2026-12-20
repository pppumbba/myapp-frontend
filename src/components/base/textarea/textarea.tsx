import type { CSSProperties, ReactNode, Ref } from "react";
import type { TextAreaProps as AriaTextAreaProps, TextFieldProps as AriaTextFieldProps } from "react-aria-components";
import { TextArea as AriaTextArea, TextField as AriaTextField } from "react-aria-components";
import { HintText } from "@/components/base/input/hint-text";
import { Label } from "@/components/base/input/label";
import { cx } from "@/utils/cx";

interface TextAreaBaseProps extends AriaTextAreaProps {
    /** Ref for the underlying textarea element. */
    ref?: Ref<HTMLTextAreaElement>;
    /** Controls the padding and text size of the textarea. */
    size?: "sm" | "md";
}

export const TextAreaBase = ({ className, size = "md", ...props }: TextAreaBaseProps) => {
    return (
        <AriaTextArea
            {...props}
            className={(state) =>
                cx(
                    "w-full scroll-py-3 rounded-lg bg-primary text-primary shadow-xs ring-1 ring-primary transition duration-100 ease-linear ring-inset placeholder:text-placeholder autofill:rounded-lg autofill:text-primary focus:outline-hidden",

                    size === "sm" && "p-3 text-sm",
                    size === "md" && "px-3.5 py-3 text-md",

                    // Resize handle
                    "[&::-webkit-resizer]:bg-(image:--resize-handle-bg) [&::-webkit-resizer]:bg-contain dark:[&::-webkit-resizer]:bg-(image:--resize-handle-bg-dark)",

                    state.isFocused && !state.isDisabled && "ring-2 ring-brand",
                    state.isDisabled && "cursor-not-allowed opacity-50",
                    state.isInvalid && "ring-error_subtle",
                    state.isInvalid && state.isFocused && "ring-2 ring-error",

                    typeof className === "function" ? className(state) : className,
                )
            }
        />
    );
};

TextAreaBase.displayName = "TextAreaBase";

interface TextFieldProps extends AriaTextFieldProps {
    /** Label text for the textarea */
    label?: string;
    /** Helper text displayed below the textarea */
    hint?: ReactNode;
    /** Tooltip message displayed after the label. */
    tooltip?: string;
    /** Textarea size. */
    size?: TextAreaBaseProps["size"];
    /** Class name for the textarea wrapper */
    textAreaClassName?: TextAreaBaseProps["className"];
    /** Ref for the textarea wrapper */
    ref?: Ref<HTMLDivElement>;
    /** Ref for the textarea */
    textAreaRef?: TextAreaBaseProps["ref"];
    /** Whether to hide required indicator from label. */
    hideRequiredIndicator?: boolean;
    /** Shows "(optional)" after the label. */
    isOptional?: boolean;
    /** Placeholder text. */
    placeholder?: string;
    /** Visible height of textarea in rows. */
    rows?: number;
    /** Visible width of textarea in columns. */
    cols?: number;
}

/** Where a floating label rests in a text area: its first line, after the padding (styles/floating-label.css). */
const textAreaFloat: Record<"sm" | "md", CSSProperties> = {
    sm: { "--float-x": "calc(var(--spacing) * 3)", "--float-y": "calc(var(--spacing) * 3 + var(--text-sm--line-height) / 2)", "--float-rest-size": "var(--text-sm)", "--float-rest-leading": "var(--text-sm--line-height)" } as CSSProperties,
    md: { "--float-x": "calc(var(--spacing) * 3.5)", "--float-y": "calc(var(--spacing) * 3 + var(--text-md--line-height) / 2)" } as CSSProperties,
};

export const TextArea = ({
    label,
    hint,
    tooltip,
    textAreaRef,
    hideRequiredIndicator,
    isOptional,
    textAreaClassName,
    placeholder,
    className,
    rows,
    cols,
    size = "md",
    ...props
}: TextFieldProps) => {
    return (
        <AriaTextField
            {...props}
            className={(state) =>
                cx("group flex h-max w-full flex-col items-start justify-start gap-1.5", label && "float-room", typeof className === "function" ? className(state) : className)
            }
        >
            {({ isInvalid, isRequired }) => {
                const area = (
                    <TextAreaBase
                        // A floating label rests inside only while a placeholder shows: an empty field needs one.
                        placeholder={label ? placeholder || " " : placeholder}
                        className={textAreaClassName}
                        ref={textAreaRef}
                        rows={rows}
                        cols={cols}
                        size={size}
                    />
                );
                return (
                    <>
                        {label ? (
                            // The label floats in the outline; resting, it sits on the first line of text.
                            <div className="float-field flex w-full" style={textAreaFloat[size]}>
                                <Label floating isRequired={hideRequiredIndicator ? !hideRequiredIndicator : isRequired} tooltip={tooltip} isOptional={isOptional}>
                                    {label}
                                </Label>
                                {area}
                            </div>
                        ) : (
                            area
                        )}

                        {hint && (
                            <HintText isInvalid={isInvalid} size={size}>
                                {hint}
                            </HintText>
                        )}
                    </>
                );
            }}
        </AriaTextField>
    );
};

TextArea.displayName = "TextArea";
