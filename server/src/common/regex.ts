/** Makes user-typed text safe to put inside a regular expression: it is matched literally, never interpreted as a pattern. */
export const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
