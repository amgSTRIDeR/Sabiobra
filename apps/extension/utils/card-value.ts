/** A web address typed without its scheme, as https://, so Autofill reads it as a link; any other value as it is. */
export function httpsAddress(value: string): string {
  const text = value.trim();
  return /^www\.\S+$/i.test(text) ? `https://${text}` : value;
}
