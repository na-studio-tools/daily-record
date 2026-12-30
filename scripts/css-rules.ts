// Shared by the tests that read src/index.css (D75, D260, D262). Not a test itself.

// A text size that follows the phone: it is in rem somewhere, or a share of what is around it.
export const FOLLOWS_THE_PHONE = /^font-size:\s*[^;]*(\d(rem|em)\b|var\(--words\))/

// The few that don't, on purpose: an icon, the picture on "Look and feel", and the
// handwriting while its font is missing.
export const FIXED_ON_PURPOSE = ['.close-button', '.menu-close', '.preview-hello', '.preview-ready', '.preview .preview-bar', '.preview .preview-box',
  'html:not(.has-nanum-pen) :is(.greeting-large, .greeting-wide)', 'html:not(.has-nanum-pen) .handwritten', 'html:not(.has-nanum-pen) .note-title']

// Every rule of a stylesheet, as [selector, body]. Rules inside @media and @supports count too.
export function cssRules(css: string): [string, string][] {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@(media|supports)[^{]*\{/g, '')
  return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]])
}

// The text sizes in a piece of the stylesheet that neither follow the phone nor are fixed on purpose.
export function wrongTextSizes(css: string): string[] {
  return cssRules(css).filter(([selector]) => !FIXED_ON_PURPOSE.includes(selector))
    .flatMap(([selector, body]) => (body.match(/font-size:[^;]*/g) ?? []).filter((size) => !FOLLOWS_THE_PHONE.test(size)).map((size) => `${selector} ${size}`))
}
