import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { optimize } from 'bloddie/optimize'

const s3 = new S3Client()

/** Runs once for each upload. Afterwards results/hero.json has what `<Bloddie>` and `markup()` take. */
export async function uploaded({ Records }) {
  for (const { s3: { bucket, object } } of Records) {
    const Key = decodeURIComponent(object.key.replaceAll('+', ' '))
    const { Body } = await s3.send(new GetObjectCommand({ Bucket: bucket.name, Key }))
    const save = (Key, Body, ContentType, CacheControl) => s3.send(new PutObjectCommand({ Bucket: bucket.name, Key, Body, ContentType, CacheControl }))

    const hero = await optimize(await Body.transformToByteArray(), {
      seconds: 50,
      async put(name, data, type) {
        await save(`files/${name}`, data, type, 'public, max-age=31536000, immutable')
        return `${process.env.SITE}/files/${name}`
      },
    })
    console.log(Key, hero.player, hero.problem ?? '')
    await save(Key.replace('originals/', 'results/').replace(/\.\w+$/, '.json'), JSON.stringify(hero), 'application/json', 'public, max-age=60')
  }
}
