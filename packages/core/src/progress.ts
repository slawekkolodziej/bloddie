/** Turn compiler checkpoints (docs/abi.md) into whole percentages before crossing a worker boundary. */
export function tracking(report?: (share: number, detail: string) => void) {
  if (!report) return () => {}
  let round = 0, rounds = 1, previous = -1, last = -1, bucket = -1
  let extra = false
  let sampled = 48
  return (step: number, done: number, total: number) => {
    if (step === 0) {
      round = done
      rounds = total
      extra = false
      previous = step
      return
    }
    // On long files sampling took 40–65%. More changing transforms mean more time fitting curves.
    if (step === 8) {
      sampled = 40 + 26 / (1 + done / total)
      return
    }
    const fraction = total ? Math.min(1, done / total) : 0
    const css = step >= 6
    // Checking editable colors can sample the scene again after a successful pass.
    if (step === 1 && previous >= 3 && previous <= 5) extra = true
    const repeat = round > 0 || extra
    const part = Math.floor(fraction * 100)
    // Leave room for another round after the picture check, and for saving the files.
    const work = step === 1 ? 11 * fraction
      : step === 2 ? 11 + (sampled - 11) * fraction
      : step === 3 ? sampled + (88 - sampled) * fraction
      : step === 4 ? 88 : 89 + 4 * fraction
    const estimate = css ? 5 * (step === 7 ? 1 : fraction)
      : round ? 93 + 5 * (round - 1 + work / 93) / (rounds - 1) : work
    const percent = Math.max(last, Math.floor(estimate))
    if (percent === last && step === previous && ((!css && !repeat) || part === bucket)) return
    previous = step
    last = percent
    bucket = part
    let detail = `${percent}%`
    if (css) detail = step === 7 ? 'writing CSS' : `frame ${done} of ${total}`
    else if (repeat) {
      const task = step <= 2 ? `sample ${done} of ${total}` : step === 3 ? 'fitting keyframes' : step === 4 ? 'writing' : `checking picture ${done} of ${total}`
      detail = `${extra ? 'checking colors' : `pass ${round + 1}`}, ${task}`
    }
    report(percent / 100, detail)
  }
}
