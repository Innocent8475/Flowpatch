// Regenerates the PNG app icons from the mark. Needs Playwright: npx -p playwright node scripts/icons.mjs
import { chromium } from 'playwright'

const mark = 'M7 19c4-9 9-9 12-4M13 18c3 5 8 4 12-5'
const svg = (radius, scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="100%" height="100%"><rect width="32" height="32" rx="${radius}" fill="#0b0b0c"/>
   <g transform="translate(16 16) scale(${scale}) translate(-16 -16)"><path d="${mark}" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/></g></svg>`

const browser = await chromium.launch()
const page = await browser.newPage()
for (const [name, size, radius, scale] of [
  ['icon-192', 192, 7, 1], ['icon-512', 512, 7, 1],
  ['maskable-512', 512, 0, 0.78], ['apple-touch-icon', 180, 0, 0.9],
]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0;height:100vh}</style>${svg(radius, scale)}`)
  await page.screenshot({ path: `public/icons/${name}.png`, omitBackground: true })
}
await browser.close()
