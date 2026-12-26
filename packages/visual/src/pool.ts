import { fork, type ChildProcess } from "node:child_process"
import { join } from "node:path"
import { PACKAGE } from "./paths.ts"

export type Outcome<R> =
  | { status: "ok"; result: R }
  | { status: "error" | "timeout" | "crash" | "spent"; error: string }

type Reply<R> = { ok: R } | { error: string; fatal?: boolean; spent?: boolean }

/**
 * Runs jobs in child processes. A process, not a thread or a promise, because the files under test
 * can hang or crash an oracle, and only a kill is certain to end that.
 */
export async function runPool<J, R>(
  worker: string,
  jobs: J[],
  options: { workers: number; timeoutMs: number; onDone: (job: J, outcome: Outcome<R>) => void },
): Promise<void> {
  const queue = jobs.values()
  const lanes = Array.from({ length: Math.min(options.workers, jobs.length) }, async () => {
    let child: ChildProcess | undefined
    const run = async (job: J): Promise<Outcome<R>> => {
      child ??= fork(join(PACKAGE, "src/workers", worker), { stdio: ["ignore", "ignore", "inherit", "ipc"] })
      const { outcome, reusable } = await runOne<J, R>(child, job, options.timeoutMs)
      if (!reusable) {
        child.kill("SIGKILL")
        child = undefined
      }
      return outcome
    }
    for (const job of queue) {
      let outcome = await run(job)
      if (outcome.status === "spent") outcome = await run(job)
      options.onDone(job, outcome)
    }
    child?.disconnect()
  })
  await Promise.all(lanes)
}

function runOne<J, R>(child: ChildProcess, job: J, timeoutMs: number): Promise<{ outcome: Outcome<R>; reusable: boolean }> {
  return new Promise((resolve) => {
    const finish = (outcome: Outcome<R>, reusable: boolean) => {
      clearTimeout(timer)
      child.off("message", onMessage)
      child.off("exit", onExit)
      resolve({ outcome, reusable })
    }
    const onMessage = (reply: unknown) => {
      const r = reply as Reply<R>
      if ("ok" in r) finish({ status: "ok", result: r.ok }, true)
      else finish({ status: r.spent ? "spent" : r.fatal ? "crash" : "error", error: r.error }, !r.fatal)
    }
    const onExit = (code: number | null, signal: string | null) =>
      finish({ status: "crash", error: `worker exited: ${signal ?? code}` }, false)
    const timer = setTimeout(() => finish({ status: "timeout", error: `no answer in ${timeoutMs} ms` }, false), timeoutMs)
    child.on("message", onMessage)
    child.on("exit", onExit)
    child.send(job as object, (error) => error && onExit(null, error.message))
  })
}

let served = 0
/** Whether this is the first job of the process, so whatever fails is not for lack of memory. */
export const isFirstJob = () => served <= 1

/** The other end of `runPool`. Throw `Fatal` when the process can't be trusted with another job. */
export function serveJobs<J, R>(handle: (job: J) => Promise<R>): void {
  process.on("message", async (job: J) => {
    served++
    let reply: Reply<R>
    try {
      reply = { ok: await handle(job) }
    } catch (e) {
      reply = { error: e instanceof Error ? e.message : String(e), fatal: e instanceof Fatal, spent: e instanceof Spent }
    }
    process.send?.(reply)
  })
  process.on("disconnect", () => process.exit(0))
}

export class Fatal extends Error {}

/** The process has nothing left to work with, which says nothing about the job. It gets a second try in a new one. */
export class Spent extends Fatal {}
