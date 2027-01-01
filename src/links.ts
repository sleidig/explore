export interface TextPart {
  text: string
  url?: string
}

/** Up to a space or quote. Punctuation after it and unmatched brackets don't belong to an address. */
const address =
  /(https?:\/\/(?:[^\s()<>"“”„«»]|\([^\s()<>"“”„«»]*\))*(?:[^\s().,;:!?'’<>"“”„«»]|\([^\s()<>"“”„«»]*\)))/i

/** Finds the web addresses in a text. Only their host names are shown, as some are very long. */
export function splitLinks(text: string): TextPart[] {
  return text
    .split(address)
    .filter(Boolean)
    .map((part) => {
      // Texts also come from others, and not everything that looks like an address is one.
      const isUrl = /^https?:\/\//i.test(part) && URL.canParse(part)
      return isUrl ? { text: new URL(part).hostname, url: part } : { text: part }
    })
}
