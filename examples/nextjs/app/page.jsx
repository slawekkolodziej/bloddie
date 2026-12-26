import { optimize } from 'bloddie/optimize'
import { Bloddie } from 'bloddie/react'

// Next.js keeps the finished page, and makes it again in the background once an hour (ISR)
export const revalidate = 3600

const cat = 'https://cdn.jsdelivr.net/gh/airbnb/lottie-web@v5.12.2/demo/gatin/data.json'
const how = { autoplay: true, loop: true }

export default async function Page() {
  const hero = await optimize(cat, { allow: ['cdn.jsdelivr.net'], attributes: how })
  return (
    <main>
      <h1>Hello</h1>
      <Bloddie id="hero" src={hero} {...how} style={{ width: 300 }} />
      <p>This text does not move when the animation starts.</p>
    </main>
  )
}
