/** The state machines of a visitor's file: which there are, and how the file is with one of them in another state. */
import tables from '../../../../blood/rive/tables.blood?raw'
import { machinesOf, planOf, valuesOf, type Machine, type Value, type Values } from '../../../browser/client/machine.ts'
import { kindsOf, layersOf } from '../../../browser/client/riv.ts'
import { Zip } from '../../../browser/client/zip.ts'

export type { Value }
export interface Machines {
  names: string[]
  /** The one that the file starts with. */
  starts?: string
  /** What runs at the same time in one of them: in `.lottie` files that is always a single one. */
  layers(name: string): Machine[]
  copy(name: string, layer: number, state: string): { bytes: ArrayBuffer; values: Values }
}

/** Values of the inputs with which the machine stays in this state, if there are some. */
function staying(machine: Machine, state: string): Values {
  const usual = valuesOf(machine), into = machine.ways.filter(({ to }) => to === state).map((way) => planOf(way, machine, usual))
  const tries: Values[] = [usual, ...into.flatMap((it) => typeof it === 'string' ? [] : [new Map([...usual, ...it.sets])])]
  return tries.find((values) => !machine.ways.some((way) => {
    if (way.from !== state || !way.guards.length) return false
    const plan = planOf(way, machine, values)
    return typeof plan !== 'string' && !plan.sets.length && !plan.fires.length && !plan.waits
  })) ?? usual
}

export async function machinesIn(bytes: ArrayBuffer, rive: boolean): Promise<Machines | undefined> {
  if (rive) {
    const kinds = kindsOf(tables), file = new Uint8Array(bytes), first = layersOf(file, kinds)
    const of = (name: string) => layersOf(file, kinds, name)!
    return first && {
      names: first.names, starts: first.name, layers: (name) => of(name).layers,
      copy(name, layer, state) {
        const machine = of(name), values = staying(machine.layers[layer]!, state)
        return { bytes: machine.copy(layer, state, values), values }
      },
    }
  }
  const machines = await machinesOf(bytes), of = (name: string) => machines.all.find(({ id }) => id === name)!
  return machines.all.length ? {
    names: machines.all.map(({ id }) => id), starts: machines.starts, layers: (name) => [of(name)],
    copy(name, _, state) {
      const values = staying(of(name), state)
      return { bytes: machines.copy(of(name), state, values).bytes, values }
    },
  } : undefined
}

const MOST = 64 << 20
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml' }
const url = (data: Blob) => new Promise<string>((done, lost) => { const it = new FileReader(); it.onload = () => done(it.result as string); it.onerror = () => lost(it.error); it.readAsDataURL(data) })

/** The first animation of a `.lottie` file, with its images inside and without its sounds, for players that don't open archives. */
export async function animationIn(bytes: ArrayBuffer): Promise<Blob | undefined> {
  const zip = new Zip(bytes), manifest = JSON.parse(await zip.text('manifest.json', MOST) ?? '{}')
  const all = zip.paths.filter((path) => /^(a|animations)\/.*\.json$/.test(path)), first = manifest.initial?.animation ?? manifest.activeAnimationId ?? manifest.animations?.[0]?.id
  const path = all.find((it) => it.replace(/^\w+\/|\.json$/g, '') === first) ?? all[0]
  if (!path) return
  const animation = JSON.parse((await zip.text(path, MOST))!), base = (it: string) => it.slice(it.lastIndexOf('/') + 1)
  // Nothing here is to be heard, and lottie-web takes sounds for images.
  const assets: any[] = (animation.assets ?? []).filter((it: any) => !/\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i.test(it.p))
  for (const it of [animation, ...assets]) if (it.layers) it.layers = it.layers.filter(({ ty }: any) => ty !== 6)
  animation.assets = assets
  for (const asset of assets) {
    if (typeof asset.p !== 'string' || asset.p.startsWith('data:')) continue
    const image = zip.paths.find((it) => /^(i|images)\//.test(it) && base(it) === base(asset.p)), data = image && await zip.data(image, MOST)
    if (data) Object.assign(asset, { u: '', e: 1, p: await url(new Blob([data], { type: TYPES[image.slice(image.lastIndexOf('.') + 1).toLowerCase()] ?? 'image/png' })) })
  }
  return new Blob([JSON.stringify(animation)], { type: 'application/json' })
}
