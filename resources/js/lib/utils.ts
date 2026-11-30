import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Utility for conditionally joining TailwindCSS class names.
 * Merges conflicting Tailwind classes intelligently.
 *
 * @example
 * cn('px-4 py-2', 'px-6') // => 'py-2 px-6'
 * cn('text-red-500', isActive && 'text-blue-500') // conditional
 */
export function cn(...inputs: ClassValue[]): string {
    return twMerge(clsx(inputs));
}

/**
 * Formats a date string or Date object to "23 Oct, 2026".
 * If includeTime is true, appends the time: "23 Oct, 2026, 1:47:39 PM".
 */
export function formatDate(dateInput?: string | Date | null, includeTime: boolean = false): string {
    if (!dateInput) return '';
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) return String(dateInput);

    const day = d.getDate();
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = months[d.getMonth()];
    const year = d.getFullYear();
    const dateFormatted = `${day} ${month}, ${year}`;

    if (!includeTime) {
        return dateFormatted;
    }

    const timeFormatted = d.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
    });

    return `${dateFormatted}, ${timeFormatted}`;
}

/**
 * Standard formatted As-On Date/Time for headers and reports (e.g. "28 Oct, 2026, 1:56:28 PM").
 */
export function formatAsOnDateTime(dateInput?: string | Date | null): string {
    return formatDate(dateInput || new Date(), true);
}

/**
 * Formats error message text for client UI, showing exception/error details
 * only when APP_DEBUG (appDebug) is enabled.
 */
export function formatClientError(
    genericMessage: string,
    error?: unknown,
    debug: boolean = false
): string {
    if (!debug) {
        return genericMessage;
    }

    const detail =
        error instanceof Error
            ? error.message
            : typeof error === 'string'
              ? error.trim()
              : '';

    return detail ? detail : genericMessage;
}
