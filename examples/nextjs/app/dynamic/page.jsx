import { unstable_cache } from 'next/cache'
import { optimize } from 'bloddie/optimize'
import { Bloddie } from 'bloddie/react'

// This page is made for each visitor, so only the animation is kept
export const dynamic = 'force-dynamic'

const cat = 'https://cdn.jsdelivr.net/gh/airbnb/lottie-web@v5.12.2/demo/gatin/data.json'
const how = { autoplay: true, loop: true }
const optimized = unstable_cache((url) => optimize(url, { allow: ['cdn.jsdelivr.net'] }), ['lottie'], { revalidate: 3600 })

export default async function Page() {
  return <Bloddie id="hero" src={await optimized(cat)} {...how} style={{ width: 300 }} />
}
