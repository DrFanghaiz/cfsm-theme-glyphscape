// @vitest-environment jsdom
import { act } from "react"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import type { Server } from "@/types/cfsm"

const raw = (over: Partial<Record<keyof Server, unknown>>) =>
  ({
    id: "n1", name: "Tokyo", server_group: "", tags: "", region: "jp", os: "Debian GNU/Linux 12", cpu_cores: 2,
    is_online: true, last_updated: Date.now(), timestamp: Date.now(), boot_time: String(Math.floor(Date.now() / 1000) - 86400),
    cpu: 20, ram_total: 2048, ram_used: 512, disk_total: 20480, disk_used: 4096,
    traffic_limit: "1TB", traffic_calc_type: "both", net_rx_monthly: 1e11, net_tx_monthly: 1e11, reset_day: 9,
    price: "", billing_cycle: "", currency: "", expire_date: "",
    ping_ct: false, ping_cu: false, ping_cm: false, ping_bd: false, loss_ct: false, loss_cu: false, loss_cm: false, loss_bd: false,
    ...over,
  }) as unknown as Server

describe("NodeCard traffic reset", () => {
  let mod: typeof import("@/components/NodeCard")
  let adapter: typeof import("@/lib/cfsmAdapter")
  let dom: typeof import("react-dom/client")

  beforeAll(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"))
    ;[mod, adapter, dom] = await Promise.all([
      import("@/components/NodeCard"),
      import("@/lib/cfsmAdapter"),
      import("react-dom/client"),
    ])
  })
  afterAll(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("renders 20 samples, availability colors and the original latency mode", async () => {
    const { CardPing, PingConfig } = await import("@/components/CardPing")
    const host = document.createElement("div")
    const root = dom.createRoot(host)
    const draw = (ping: number | null, loss: number, metric: "availability" | "latency", showAvailability = true) => {
      const node = adapter.serverToNode(raw({
        ping_ct: ping, loss_ct: loss,
        ping: [{ ts: 1700000000, ct: ping }], loss: [{ ts: 1700000000, ct: loss }],
      }))
      act(() => root.render(
        <PingConfig value={{ show: true, probes: "", layout: "rows", style: "blocks", emptyMode: "compact", metric, showAvailability }}>
          <CardPing node={node} />
        </PingConfig>
      ))
      const blocks = host.querySelector('[role="img"]')!
      expect(blocks.children).toHaveLength(20)
      return blocks.lastElementChild!.firstElementChild!.className
    }
    expect(draw(267, 0, "availability")).toContain("bg-online")
    expect(host.textContent).toContain("267 ms · 100%")
    expect(draw(752, 33, "availability")).toContain("bg-hot")
    expect(host.querySelector(".text-hot .text-hot")?.textContent).toBe("67%")
    expect(draw(267, 3, "availability")).toContain("bg-warn")
    expect(host.querySelector(".text-warn")?.textContent).toBe("97%")
    expect(draw(null, 100, "availability")).toContain("bg-hot")
    expect(host.textContent).toContain("· 0%")
    expect(draw(267, 0, "latency", false)).toContain("bg-hot")
    expect(host.textContent).not.toContain("%")
    act(() => root.unmount())
  })

  const mount = () => {
    const host = document.createElement("div")
    document.body.append(host)
    const root = dom.createRoot(host)
    const draw = (server: Server) =>
      act(() =>
        root.render(
          <mod.NodeCard
            node={adapter.serverToNode(server)}
            price={false}
            remarks={false}
            rates={{ cny: { CNY: 1, USD: 7 }, date: "", live: false }}
            primary="CNY"
            onOpen={() => {}}
          />,
        ),
      )
    return { host, draw, done: () => act(() => root.unmount()) }
  }

  it("shows the days to the next reset with its UTC date", () => {
    const { host, draw, done } = mount()
    draw(raw({ reset_day: 9 }))
    const mark = host.querySelector('[aria-label*="重置"]')
    expect(mark?.getAttribute("aria-label")).toBe("29 天后重置 · 2027-01-09 (UTC)")
    expect(mark?.textContent).toBe("29天")
    // The page's own hint, not the browser's: nothing on the card has a native title.
    expect(mark?.getAttribute("data-tip")).toBe("29 天后重置 · 2027-01-09 (UTC)")
    expect(host.querySelector("[title]")).toBeNull()
    done()
  })

  it("shows nothing for a plan that never resets, beside the ∞ of no cap", () => {
    const { host, draw, done } = mount()
    draw(raw({ reset_day: 0, traffic_limit: "0" }))
    expect(host.querySelector('[aria-label*="重置"]')).toBeNull()
    done()
  })
})
