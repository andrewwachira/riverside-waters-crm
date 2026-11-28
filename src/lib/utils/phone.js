// Kenyan mobile numbers are stored in the international "254XXXXXXXXX" format
// (12 digits, no "+") because that is the format the SMS gateway accepts.
// Safe to import from both client components and server code.

const KENYAN_MOBILE = /^254[17]\d{8}$/;

/**
 * Convert a Kenyan mobile number typed in any common format to "254XXXXXXXXX".
 * Accepts e.g. "0712345678", "0712-345-678", "0712 345 678", "+254712345678",
 * "254712345678", "712345678" (legacy records saved without the leading 0),
 * and the same for 01XX numbers.
 * Returns null when the input is not a valid Kenyan mobile number.
 */
export function normalizeKenyanPhone(input) {
    if (input === null || input === undefined) return null;
    const digits = String(input).replace(/\D/g, "");

    let normalized = null;
    if (digits.length === 12 && digits.startsWith("254")) {
        normalized = digits;                     // 254712345678 / +254712345678
    } else if (digits.length === 10 && digits.startsWith("0")) {
        normalized = "254" + digits.slice(1);    // 0712345678 -> 254712345678
    } else if (digits.length === 9) {
        normalized = "254" + digits;             // 712345678  -> 254712345678
    }

    return normalized && KENYAN_MOBILE.test(normalized) ? normalized : null;
}

/**
 * For in-browser searches: does `text` contain the search word? A word typed as a local
 * number ("0712...") also matches the stored international form ("254712...").
 */
export function matchesSearchWord(text, word) {
    const haystack = String(text ?? "").toLowerCase();
    const w = String(word ?? "").toLowerCase();
    if (haystack.includes(w)) return true;
    const digits = w.replace(/[\s-]/g, "");
    return /^0\d{2,}$/.test(digits) && haystack.includes("254" + digits.slice(1));
}

/** react-hook-form `validate` rule for phone inputs. */
export function validateKenyanPhone(value) {
    return normalizeKenyanPhone(value) !== null
        || "Enter a valid Kenyan mobile number, e.g. 0712 345 678 or 254712345678";
}
