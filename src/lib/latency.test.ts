import { expect, test } from "vitest"
import { availabilityBlockTier, computeProbeAvailability, blockTier } from "./latency.ts"

test("latency block tier thresholds", () => {
let failed = 0
function eq(got: unknown, want: unknown, what: string) {
  const [a, b] = [JSON.stringify(got), JSON.stringify(want)]
  if (a !== b) {
    failed++
    console.error(`✗ ${what}\n    得到 ${a}\n    期望 ${b}`)
  }
}

// A steady 105 ms line: one amber, at the line's normal depth, end to end.
for (const v of [100, 103, 105, 108, 111]) eq(blockTier(v, 105), { tone: "warn", depth: 0 }, `平稳 105 ms 线上的 ${v} ms`)
// Its slow stretches stand out in the same colour, deeper.
eq(blockTier(118, 105), { tone: "warn", depth: 1 }, "高出常态 12%、13 ms")
eq(blockTier(135, 105), { tone: "warn", depth: 2 }, "高出常态 28%、30 ms")
// Far enough above the usual, a colour up.
eq(blockTier(160, 105), { tone: "hot", depth: 2 }, "高出常态 52%、55 ms")
eq(blockTier(70, 35), { tone: "warn", depth: 2 }, "快线上翻倍的尖峰")
// A fast line's normal is green and faint; a feelable bump is deeper green.
eq(blockTier(40, 40), { tone: "ok", depth: 0 }, "快线常态")
eq(blockTier(46, 40), { tone: "ok", depth: 1 }, "快线小幅变慢")
eq(blockTier(52, 40), { tone: "ok", depth: 2 }, "快线明显变慢")
// Twice the usual on a 1 ms line is still nothing.
eq(blockTier(2, 1), { tone: "ok", depth: 0 }, "1 ms 线上的 2 ms")
// Outright slow, a timeout, no data.
eq(blockTier(260, 255), { tone: "hot", depth: 0 }, "常态就在 250 ms 以上")
eq(blockTier(null, 105), { tone: "timeout", depth: 2 }, "超时")
eq(blockTier(undefined, 105), { tone: "none", depth: 0 }, "无数据")
eq(blockTier(120, null), { tone: "warn", depth: 0 }, "没有常态可比")

if (failed) {
  throw new Error(`${failed} items failed in latency.test.ts`)
}
})

test("availability colors and loss thresholds", () => {
  expect([undefined, 0, 0.9, 1, 19.9, 20, 33, 100].map((loss) =>
    availabilityBlockTier(loss === undefined ? undefined : 267, loss).tone
  )).toEqual(["none", "ok", "ok", "warn", "warn", "hot", "hot", "timeout"])
  expect(availabilityBlockTier(null, 0).tone).toBe("timeout")
})

test("availability ignores gaps, prefers measured loss, and floors the mean", () => {
  expect(computeProbeAvailability([267, null, undefined], [0, 33], null, 100)).toBe(83.5)
  expect(computeProbeAvailability([null, null], [], 267, 0)).toBe(0)
  expect(computeProbeAvailability([0, null], [101, -1], undefined, undefined)).toBe(50)
  expect(computeProbeAvailability([], [], 267, 0.04)).toBe(99.9)
  expect(computeProbeAvailability([], [], null, undefined)).toBe(0)
  expect(computeProbeAvailability([], [], undefined, undefined)).toBeNull()
})
