/** Writes state machines of dotLottie: https://dotlottie.io/spec/2.0/#state-machines */
type Guard = object
type Action = object
export const event = (inputName: string): Guard => ({ type: 'Event', inputName })
export const flag = (inputName: string, compareTo: boolean): Guard => ({ type: 'Boolean', inputName, conditionType: 'Equal', compareTo })
export const number = (inputName: string, how: 'Equal' | 'GreaterThan' | 'GreaterThanOrEqual', compareTo: number | string): Guard => ({ type: 'Numeric', inputName, conditionType: how, compareTo })
export const go = (toState: string, ...guards: Guard[]) => ({ type: 'Transition', toState, guards })
export const blend = (toState: string, duration: number, ...guards: Guard[]) => ({ type: 'Tweened', toState, duration, easing: [0.3, 0, 0.3, 1], guards })

export const set = (inputName: string, value: boolean | number | string): Action => ({ type: typeof value === 'boolean' ? 'SetBoolean' : 'SetNumeric', inputName, value })
export const add = (inputName: string, value: number): Action => ({ type: 'Increment', inputName, value })
export const tell = (value: string): Action => ({ type: 'FireCustomEvent', value })
export const fire = (inputName: string): Action => ({ type: 'Fire', inputName })
/** How long a state lasts, if not until its last frame: `wait` on entering, and `waited` in the transition. */
export const wait = (seconds: number): Action[] => [set('until', '$@elapsedTime'), add('until', seconds)]
export const waited = number('@elapsedTime', 'GreaterThanOrEqual', '$until')
/** Its last frame was reached. */
export const over = event('over')

export const state = (name: string, segment: string, transitions: object[], more: { entryActions?: Action[]; autoplay?: boolean; loop?: boolean; speed?: number } = {}) =>
  ({ type: 'PlaybackState', name, animation: '', ...(segment && { segment }), autoplay: true, loop: false, transitions, ...more })
/** It leads on at once, and never shows more than this one segment's first frame. */
export const crossing = (name: string, segment: string, entryActions: Action[], ...transitions: object[]) => state(name, segment, transitions, { entryActions, autoplay: false })

/** What one of the players tells, all others hear: the page passes it on. So all of them know these. */
export const NEWS = ['burst', 'inside', 'sleep', 'asleep', 'awake', 'leaving'] as const
export type News = (typeof NEWS)[number]

export function machine(states: ReturnType<typeof state>[], anywhere: object[], inputs: Record<string, boolean | number | 'event'>, interactions: object[] = []) {
  const all = { ...Object.fromEntries(NEWS.map((name) => [name, 'event' as const])), over: 'event' as const, until: 0, ...inputs }
  return {
    initial: states[0]!.name,
    inputs: Object.entries(all).map(([name, value]) => (value === 'event' ? { type: 'Event', name } : { type: typeof value === 'boolean' ? 'Boolean' : 'Numeric', name, value })),
    states: [...(anywhere.length ? [{ type: 'GlobalState', name: 'anywhere', animation: '', transitions: anywhere }] : []), ...states],
    interactions: [...states.filter((it) => it.transitions.some((to) => JSON.stringify(to).includes('"over"'))).map(({ name }) => ({ type: 'OnComplete', stateName: name, actions: [fire('over')] })), ...interactions],
  }
}
