// @vitest-environment jsdom
import { act, StrictMode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { PingConfig } from "./CardPing"
import { ProxyEndpoints } from "./ProxyEndpoints"

const snapshot = {
  schemaVersion: 1, updatedAt: Math.floor(Date.now()/1000) - 1300,
  providers: [{ id: "a", name: "Vendor", status: "active", daysRemaining: 2 }],
  proxies: [2, 6, 7].map((daysRemaining, i) => ({
    id: String(i), alias: "US-" + i, provider: "a", status: "online", daysRemaining,
    latencyMs: 267, availabilityPct: 100, samples: [{ ts: 1700000000, ok: true, latencyMs: 267 }],
  })),
}
const host = document.createElement("div")
let root: Root
const request = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("fetch", request.mockReset())
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
async function render(metric: "availability" | "latency" = "availability", showAvailability = true) {
  act(() => root.render(<StrictMode><PingConfig value={{
    show: true, probes: "", layout: "rows", style: "blocks", emptyMode: "compact", metric, showAvailability,
  }}><ProxyEndpoints /></PingConfig></StrictMode>))
  await act(() => vi.advanceTimersByTimeAsync(1))
}
it("renders three read-only cards and follows both ping preferences without refetching", async () => {
  request.mockResolvedValue(Response.json(snapshot))
  await render()
  expect(host.querySelectorAll("h3")).toHaveLength(3)
  expect(host.querySelectorAll("button,a")).toHaveLength(0)
  expect(host.querySelectorAll('[role="img"] > span')).toHaveLength(60)
  const last = () => host.querySelector('[role="img"] > span:last-child')!.className
  expect(last()).toContain("bg-online")
  expect(host.textContent).toContain("267 ms · 100%")
  await render("latency", false)
  expect(last()).toContain("bg-hot")
  expect(host.textContent).not.toContain("100%")
  expect(request).toHaveBeenCalledTimes(1)
  expect(request).toHaveBeenCalledWith("/api/proxies/public", expect.objectContaining({ credentials: "omit" }))
})
it("shows stale data and expiry thresholds", async () => {
  request.mockResolvedValue(Response.json(snapshot))
  await render()
  const cards = host.querySelectorAll('[data-slot="card"]')
  expect(cards[0].querySelector(".text-hot")?.textContent).toContain("2")
  expect(cards[1].querySelector(".text-warn")?.textContent).toContain("6")
  expect(cards[2].querySelectorAll(".text-warn")).toHaveLength(1)
  expect(cards[2].textContent).toContain("数据陈旧")
})
it.each(["404","empty","network"])("hides the entire section on %s", async reason => {
  if (reason === "network") request.mockRejectedValue(new TypeError())
  else request.mockResolvedValue(reason === "404" ? new Response(null, { status: 404 }) : Response.json({ ...snapshot, proxies: [] }))
  await render()
  expect(host.innerHTML).toBe("")
})
