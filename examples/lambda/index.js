import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { createOptimizer, optimize } from 'bloddie/optimize'

const s3 = new S3Client()
const read = async (Bucket, Key) => (await s3.send(new GetObjectCommand({ Bucket, Key }))).Body.transformToByteArray()

/** Runs once for each upload: originals/hero.json becomes optimized/hero.bin. Serve that folder as static files. */
export async function uploaded({ Records }) {
  for (const { s3: { bucket, object } } of Records) {
    const key = decodeURIComponent(object.key.replaceAll('+', ' '))
    const { data, type, extension, format, problem } = await optimize(await read(bucket.name, key), { format: 'compiled' })
    // Some files cannot be compiled. Then this is a Lottie file, and the player plays it, too.
    console.log(key, format, problem ?? '')
    await s3.send(new PutObjectCommand({
      Bucket: bucket.name,
      Key: key.replace('originals/', 'optimized/').replace(/\.\w+$/, extension),
      Body: data,
      ContentType: type,
      CacheControl: 'public, max-age=86400',
    }))
  }
}

const answer = createOptimizer({ load: (key) => read(process.env.BUCKET, `originals/${key}`).catch(() => null) })

/** Optimizes on request, for a function URL behind CloudFront: https://…/?file=hero.json */
export async function requested({ rawQueryString, headers, requestContext }) {
  const response = await answer(new Request(`https://${requestContext.domainName}/?${rawQueryString}`, { method: requestContext.http.method, headers }))
  return { statusCode: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()).toString('base64'), isBase64Encoded: true }
}
