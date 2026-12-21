// @vitest-environment jsdom
import { act, StrictMode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { PingConfig } from "./CardPing"
import { SettingsMenu } from "./SettingsMenu"
import { DEFAULTS, persistConfigToServer, sanitizeConfig } from "@/lib/config"
import type { SiteConfig } from "@/types/cfsm"
import { ProxyEndpoints } from "./ProxyEndpoints"

const snapshot = {
  schemaVersion: 1, updatedAt: Math.floor(Date.now()/1000) - 1300,
  providers: [{ id: "a", name: "Vendor", status: "active", daysRemaining: 2 }],
  proxies: [2, 6, 7].map((daysRemaining, i) => ({
    id: String(i), alias: "US-" + i, provider: "a", status: "online", daysRemaining,
    tcpMs: 62, latencyMs: 267, availabilityPct: 100, samples: [{ ts: 1700000000, ok: true, tcpMs: 62, latencyMs: 267 }],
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
  expect(host.textContent).toContain("TCP 62 ms · 100%")
  expect(host.querySelector('[role="img"] > span:last-child')?.getAttribute("data-tip")).toContain("完整请求 267 ms")
  expect(host.querySelector('[role="img"] + span')?.getAttribute("data-tip")).toContain("TCP 建连 62 ms")
  await render("latency", false)
  expect(last()).toContain("bg-online")
  expect(host.textContent).not.toContain("100%")
  expect(request).toHaveBeenCalledTimes(1)
  expect(request).toHaveBeenCalledWith("/api/proxies/public", expect.objectContaining({ credentials: "omit" }))
})
it("keeps product, ASN operator and network class distinct", async () => {
  request.mockResolvedValue(Response.json({ ...snapshot, proxies: [
    { ...snapshot.proxies[0], networkType: "DEDICATED_STATIC_ISP", asn: 22773, asnOrg: "Cox Communications Inc.", asnType: "isp" },
    { ...snapshot.proxies[1], networkType: "RESIDENTIAL_STATIC", asn: "AS6079", asnOrg: "RCN", asnType: "isp" },
  ] }))
  await render()
  const cards = host.querySelectorAll('[data-slot="card"]')
  expect(cards[0].textContent).toContain("独享静态住宅")
  expect(cards[0].textContent).toContain("AS22773 · Cox Communications Inc. · ISP")
  expect(cards[1].textContent).not.toContain("独享")
  expect(cards[1].textContent).toContain("AS6079 · RCN · ISP")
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
it("shows server aliases by stable id and ignores local aliases", async () => {
  request.mockResolvedValue(Response.json(snapshot))
  expect(sanitizeConfig({ proxy_aliases: { "0": "local" } })).not.toHaveProperty("proxy_aliases")
  act(() => root.render(<ProxyEndpoints aliases={{ "1": "Boston" }} />))
  await act(() => vi.advanceTimersByTimeAsync(1))
  expect(Array.from(host.querySelectorAll("h3"), h => h.textContent)).toEqual(["US-0", "Boston", "US-2"])
})

it("only offers the editor to admins and clears blank entries", async () => {
  const save = vi.fn().mockResolvedValue({ ok: true, message: "saved" })
  const draw = (authorized: boolean) => act(() => root.render(
    <SettingsMenu config={DEFAULTS} nodes={[]} authorized={authorized} proxies={snapshot.proxies}
      aliases={{ "0": "Old" }} onUpdate={vi.fn()} onSaveServer={save} onResetLocal={vi.fn()} lang={null} onLang={vi.fn()} />
  ))
  draw(false)
  act(() => host.querySelector("button")!.click())
  expect(host.querySelector("form")).toBeNull()
  draw(true)
  const form = host.querySelector("form")!
  form.querySelectorAll("input")[0].value = " "
  form.querySelectorAll("input")[1].value = "  Boston  "
  await act(async () => form.requestSubmit())
  expect(save).toHaveBeenCalledWith({ "1": "Boston" })
})

it("rejects non-admin alias writes and preserves other server options", async () => {
  const site = { authorization: false, theme_options: { footer: "original" } } as SiteConfig
  await expect(persistConfigToServer(DEFAULTS, site, "", {})).rejects.toThrow("unauthorized")
  expect(request).not.toHaveBeenCalled()
  site.authorization = true
  request.mockResolvedValue(Response.json({ success: true }))
  await persistConfigToServer(DEFAULTS, site, "", { "1": "Boston" })
  expect(JSON.parse(request.mock.calls[0][1].body).theme_options).toEqual({ footer: "original", proxy_aliases: { "1": "Boston" } })
})

it.each(["404","empty","network"])("hides the entire section on %s", async reason => {
  if (reason === "network") request.mockRejectedValue(new TypeError())
  else request.mockResolvedValue(reason === "404" ? new Response(null, { status: 404 }) : Response.json({ ...snapshot, proxies: [] }))
  await render()
  expect(host.innerHTML).toBe("")
})
