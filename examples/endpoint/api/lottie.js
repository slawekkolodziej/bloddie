import { optimize } from 'bloddie/optimize'

/** GET /api/lottie?file=https://… answers with what `<Bloddie>` and `markup()` take. */
export default {
  async fetch(request) {
    try {
      const file = new URL(request.url).searchParams.get('file') ?? ''
      const hero = await optimize(file, { allow: ['cdn.jsdelivr.net'], attributes: { autoplay: true, loop: true } })
      return Response.json(hero, { headers: { 'Cache-Control': hero.temporary ? 'public, max-age=60' : 'public, s-maxage=86400' } })
    } catch (error) {
      return new Response(error.message, { status: 422 })
    }
  },
}
