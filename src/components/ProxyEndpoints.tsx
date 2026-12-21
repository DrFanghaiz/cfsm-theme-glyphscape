import { useEffect, useState } from "react"
import { ProxyPing } from "@/components/CardPing"
import { Card } from "@/components/ui/card"
import { fetchProxySnapshot, type ProxySnapshot } from "@/lib/cfsmApi"
import { t } from "@/lib/i18n"
import { cn } from "@/lib/utils"

function Days({ days }: { days?: number | null }) {
  if (days == null) return null
  return <span className={cn("whitespace-nowrap", days < 3 ? "text-hot" : days < 7 ? "text-warn" : "text-muted-foreground")}>
    {t("剩 {n} 天", { n: days })}
  </span>
}

export function ProxyEndpoints({ aliases, onSnapshot }: {
  aliases?: Record<string, string>
  onSnapshot?: (snapshot: ProxySnapshot | null) => void
} = {}) {
  const [snapshot, setSnapshot] = useState<ProxySnapshot | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    let timer: number
    async function refresh() {
      if (!document.hidden) {
        const data = await fetchProxySnapshot(controller.signal).catch(() => null)
        if (controller.signal.aborted) return
        setSnapshot(data)
        onSnapshot?.(data)
      }
      timer = window.setTimeout(refresh, 120_000)
    }
    timer = window.setTimeout(refresh, 0)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [onSnapshot])
  if (!snapshot) return null

  const { updatedAt, providers, proxies } = snapshot
  const stamp = typeof updatedAt === "string" ? Date.parse(updatedAt) : updatedAt < 1e12 ? updatedAt * 1000 : updatedAt
  const age = Math.max(0, Date.now() - stamp)
  const stale = age > 1200_000
  const badge = "rounded-md bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground"
  const purity = {
    clean: [t("低风险"), "bg-online/10 text-online"],
    caution: [t("需留意"), "bg-warn/10 text-warn"],
    risk: [t("高风险"), "bg-hot/10 text-hot"],
    unknown: [t("纯净度未知"), "bg-secondary text-muted-foreground"],
  }
  return (
    <section id="proxy-endpoints" className="space-y-3 border-t pt-5 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t("代理出口")}</h2>
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          {providers.map(p => {
            const active = p.status === "active"
            if (p.status === "unknown" && p.bandwidthUsedPct == null && p.requestSuccessRate == null && p.daysRemaining == null) return null
            return <div key={p.id} className="tnum flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-card px-2.5 py-1">
              <span className="font-medium text-foreground">{p.name}</span>
              {p.status !== "unknown" && <span className={active ? "text-online" : "text-warn"}>{active ? t("正常") : p.status}</span>}
              {p.bandwidthUsedPct != null && <span>{t("流量")} {p.bandwidthUsedPct}%</span>}
              {p.requestSuccessRate != null && <span>{t("成功率")} {p.requestSuccessRate}%</span>}
              <Days days={p.daysRemaining} />
            </div>
          })}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {proxies.map(p => {
          const vendor = providers.find(v => v.id === p.provider)
          const [label, tone] = purity[p.purityLevel ?? "unknown"]
          const online = p.status === "online"
          const offline = p.status === "offline"
          const network = p.networkType === "DEDICATED_STATIC_ISP" ? t("独享静态住宅") :
            p.networkType === "RESIDENTIAL_STATIC" || p.networkType === "STATIC_ISP" ? t("静态住宅") :
            p.networkType && p.networkType !== "unknown" ? p.networkType : t("类型未知")
          const asn = p.asn ? "AS" + String(p.asn).replace(/^AS/i, "") : "—"
          const networkClass = p.asnType?.toLowerCase() === "isp" ? "ISP" : p.asnType
          return (
            <Card key={p.id} className="min-w-0 flex-col gap-3 bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span role="status" aria-label={online ? t("在线") : offline ? t("离线") : t("未采样")}
                  className={cn("size-2 rounded-full", online ? "bg-online" : offline ? "bg-hot" : "bg-muted-foreground")} />
                <h3 className="min-w-0 text-sm font-semibold">{(typeof aliases?.[p.id] === "string" && aliases[p.id].trim()) || p.alias}</h3>
                <span className={cn("ml-auto", badge)}>{vendor?.name ?? p.provider}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
                <span>{[p.countryCode, p.city].filter(Boolean).join(" · ")}</span>
                <span className={badge}>{network}</span>
              </div>
              <ProxyPing samples={p.samples} latest={offline ? null : online ? p.tcpMs ?? undefined : undefined} total={online || offline ? p.latencyMs : undefined} availability={p.availabilityPct} />
              <div className="mt-auto space-y-2 border-t pt-3 text-xs text-muted-foreground">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="min-w-0 flex-1">{[asn, p.asnOrg || vendor?.note, networkClass].filter(Boolean).join(" · ")}</span>
                  <span className={cn("rounded-md px-1.5 py-0.5 text-[11px]", tone)} data-tip={p.purityFlags?.join(" · ") || undefined}>{label}</span>
                </div>
                <div className="tnum flex flex-wrap gap-1 text-[11px]">
                  <Days days={p.daysRemaining} />
                  <span className={cn("ml-auto", stale && "text-warn")}>
                    {stale && t("数据陈旧") + " · "}{t("更新于 {n} 分钟前", { n: Math.floor(age / 60000) })}
                  </span>
                </div>
              </div>
            </Card>
          )
        })}
      </div>
    </section>
  )
}
