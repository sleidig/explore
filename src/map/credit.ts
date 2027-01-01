export interface CreditPart {
  text: string
  url?: string
}

/** Finds the web addresses in a text. Only their host names are shown, as some are very long. */
export function splitLinks(text: string): CreditPart[] {
  return text
    .split(/(https?:\/\/[^\s()]*[^\s().,;:])/)
    .filter(Boolean)
    .map((part) =>
      /^https?:\/\//.test(part) ? { text: new URL(part).hostname, url: part } : { text: part },
    )
}
