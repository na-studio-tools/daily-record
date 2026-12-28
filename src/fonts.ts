// The app's two fonts. They are part of the app (src/fonts/), never downloaded
// from anywhere else. Their licences are published in licences/.
//
// Text must never change width once a screen has appeared, because the answer
// buttons would move under a finger. So the fonts load while "Loading…"
// shows, for half a second at most, and the choice is then fixed until the app
// is next opened: a font that arrives late is not used. "Loading…" itself, and
// the other messages shown before the check-in, use the device's own font.
//
// index.css uses a font only when <html> has its mark. Without the mark, the
// fallback is used, and the app works as usual.

export const FONT_WAIT_MS = 500

export const FONTS = [
  { font: '600 1em "Literata"', mark: 'has-literata' },
  { font: '400 1em "Nanum Pen Script"', mark: 'has-nanum-pen' },
]

export async function chooseFonts(
  fonts: Pick<FontFaceSet, 'load'> | undefined,
  marks: Pick<DOMTokenList, 'add'>,
  waitMs = FONT_WAIT_MS,
): Promise<void> {
  if (!fonts) return
  let choosing = true
  const loading = FONTS.map(async ({ font, mark }) => {
    try {
      const faces = await fonts.load(font)
      if (choosing && faces.length > 0) marks.add(mark)
    } catch {
      // Missing or unreadable: the fallback is used.
    }
  })
  await Promise.race([Promise.all(loading), new Promise((resolve) => setTimeout(resolve, waitMs))])
  choosing = false
}
