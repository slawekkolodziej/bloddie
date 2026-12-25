import type { Page } from '@playwright/test'

/** How far two screenshots are apart: the mean over all channels, and the part of pixels that differ visibly. */
export const apart = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(
    async (sources) => {
      const [a, b] = await Promise.all(
        sources.map(async (source) => {
          const image = new Image()
          image.src = 'data:image/png;base64,' + source
          await image.decode()
          const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!
          context.drawImage(image, 0, 0)
          return context.getImageData(0, 0, image.width, image.height)
        }),
      )
      if (a!.width !== b!.width || a!.height !== b!.height) return { mean: 255, visible: 1 }
      let sum = 0
      let visible = 0
      for (let i = 0; i < a!.data.length; i += 4) {
        const d = [0, 1, 2].map((c) => Math.abs(a!.data[i + c]! - b!.data[i + c]!))
        sum += d[0]! + d[1]! + d[2]!
        if (Math.max(...d) > 48) visible++
      }
      return { mean: sum / (a!.data.length * 0.75), visible: visible / (a!.data.length / 4) }
    },
    [a.toString('base64'), b.toString('base64')],
  )
