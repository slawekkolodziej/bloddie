type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style' | 'dataset'>> & { style?: string; aria?: Record<string, string>; data?: Record<string, string> }

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, { style, aria, data, ...props }: Props<K> = {}, ...children: (Node | string | false | undefined)[]): HTMLElementTagNameMap[K] {
  const it = document.createElement(tag)
  Object.assign(it, props)
  if (style) it.style.cssText = style
  for (const [name, value] of Object.entries(aria ?? {})) it.setAttribute(name === 'role' ? name : `aria-${name}`, value)
  Object.assign(it.dataset, data)
  it.append(...children.filter((child) => child !== false && child !== undefined))
  return it
}

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

/** Fills a menu, and keeps what is chosen. */
export function choices(select: HTMLSelectElement, options: [value: string, label: string][], value: string) {
  const text = JSON.stringify(options)
  // Rebuilding it would close a menu that is open.
  if (select.dataset.options !== text) {
    select.dataset.options = text
    select.replaceChildren(...options.map(([value, label]) => el('option', { value, textContent: label })))
  }
  select.value = value
}
