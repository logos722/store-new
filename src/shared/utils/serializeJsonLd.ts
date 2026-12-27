/** Serialize JSON for an HTML script body, where literal '<' can end the element. */
export function serializeJsonLd(data: object): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
