import { expect, test as base, type Page } from '@playwright/test'

/** Fails when the page has thrown, or has asked for something elsewhere. */
export const test = base.extend<{ faults: string[] }>({
  faults: [async ({ page, baseURL }, use) => {
    const faults: string[] = []
    // In WebKit the latter is a download that ends because the test goes on to another page.
    page.on('pageerror', ({ message }) => /due to access control checks/.test(message) || faults.push(message))
    page.on('request', (request) => /^https?:/.test(request.url()) && !request.url().startsWith(baseURL!) && faults.push(request.url()))
    await use(faults)
    expect(faults).toEqual([])
  }, { auto: true }],
})

export const isWide = (page: Page) => page.viewportSize()!.width > 1000
export const filters = async (page: Page) => void (isWide(page) || (await page.locator('#filters-open').click()))
export const done = async (page: Page) => void (isWide(page) || (await page.locator('#filters-close').click()))

