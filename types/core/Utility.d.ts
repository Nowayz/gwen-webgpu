/** String helpers (Gwen::Utility::Strings). */
/** Matches `haystack` against a pattern with at most one `*` wildcard. */
export declare function wildcard(pattern: any, haystack: any): any;
/** Parses "1 2 3" into numbers; returns null unless exactly `count` values are present. */
export declare function toFloats(str: any, count: any): number[];
export declare function toBool(str: any): boolean;
/** Minimal printf: %i %d %f %s (enough for the strings GWEN formats). */
export declare function format(fmt: any, ...args: any[]): any;
/**
 * Evaluates arithmetic typed into a number field: numbers, + - * / % ^,
 * parentheses, the constants pi, e and tau, and a few functions (sin, sqrt,
 * min, rad, …). Returns NaN for anything else. Nothing is passed to eval().
 */
export declare function evaluateExpression(text: any): any;
/** The caret position after the character at (or containing) index `i`. */
export declare function nextCaret(text: any, i: any): any;
/** The caret position before the character that ends at (or contains) index `i`. */
export declare function previousCaret(text: any, i: any): any;
/** `i` if a caret may stand there, else the end of the character it falls inside. */
export declare function snapCaret(text: any, i: any): any;
