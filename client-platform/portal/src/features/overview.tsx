// Overview for managers and executives: the month in numbers and the monthly service report.
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Bars, Stars } from "@/components/requests";
import { Button, Card, CountUp, ErrorState, PageHeader, Reveal, Select, Skeleton } from "@/components/ui";
import { ApiError, download, get, type Dashboard } from "@/lib/api";
import { minutes } from "@/lib/format";
import { useSession } from "@/lib/session";
import { t } from "@/lib/strings";

function monthName(value: string) {
  const [y, m] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

function Stat({ label, hint, children, delay }: { label: string; hint?: string; children: ReactNode; delay: number }) {
  return (
    <Reveal delay={delay}>
      <Card className="h-full p-5">
        <p className="font-display text-[36px] font-bold leading-none text-navy">{children}</p>
        <p className="mt-2 font-semibold">{label}</p>
        {hint && <p className="text-[13px] text-muted">{hint}</p>}
      </Card>
    </Reveal>
  );
}

export function OverviewPage() {
  const { office, me } = useSession();
  const months = useQuery({ queryKey: ["dashboard-months"], queryFn: () => get<{ items: string[]; default: string }>("/dashboard/months") });
  const [chosen, setChosen] = useState("");
  const month = chosen || months.data?.default || "";
  const q = useQuery({ queryKey: ["dashboard", month, office], queryFn: () => get<Dashboard>("/dashboard", { month, location_id: office }), enabled: !!month });
  const [saving, setSaving] = useState(false);
  const d = q.data;
  const officeName = me?.org?.locations?.find((l) => l.id === office)?.name;
  const report = async () => {
    setSaving(true);
    try { await download("/dashboard/report.pdf", `monthly-service-report-${month}.pdf`, { month }); }
    catch (e) { toast.error(e instanceof ApiError ? e.message : "The report could not be created. Please try again."); }
    finally { setSaving(false); }
  };
  const options = Array.from(new Set([...(months.data?.items ?? []), months.data?.default ?? ""].filter(Boolean))).sort().reverse();
  return (
    <>
      <PageHeader eyebrow={officeName ?? "Whole organization"} title={t.nav.overview} sample={d?.is_demo}
        subtitle="Every number is counted from your organization's own requests."
        actions={<>
          <label><span className="sr-only">Month</span><Select value={month} onChange={(e) => setChosen(e.target.value)} className="!w-auto !py-2.5 font-semibold">{options.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</Select></label>
          <Button variant="navy" icon={Download} loading={saving} onClick={report} disabled={!month}>Monthly report (PDF)</Button>
        </>} />
      {q.isPending || months.isPending ? (
        <div className="grid gap-4"><div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[124px] rounded-[14px]" />)}</div><Skeleton className="h-72 rounded-[14px]" /></div>
      ) : !d ? <Card><ErrorState error={q.error ?? months.error} onRetry={() => { void months.refetch(); void q.refetch(); }} /></Card> : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Stat delay={0} label="Requests resolved" hint={d.month_label}><CountUp value={d.resolved} /></Stat>
            <Stat delay={0.05} label="Median first reply" hint="From sending a request to the first answer">{d.median_first_reply_minutes == null ? "–" : minutes(d.median_first_reply_minutes)}</Stat>
            <Stat delay={0.1} label="Average rating" hint={d.ratings ? `From ${d.ratings} ${d.ratings === 1 ? "rating" : "ratings"}` : "No ratings in this month"}>
              {d.average_rating == null ? "–" : <><CountUp value={d.average_rating} decimals={1} /><span className="text-[18px] text-muted"> / 5</span></>}
            </Stat>
            <Stat delay={0.15} label="Open right now" hint="With the service desk today"><CountUp value={d.open_now} /></Stat>
          </div>
          <div className="grid items-start gap-6 xl:grid-cols-[1.6fr_1fr]">
            <Reveal>
              <Card className="p-5 sm:p-6">
                <p className="eyebrow mb-1.5">{d.month_label}</p>
                <h2 className="mb-6 text-[19px] font-semibold">Requests per week</h2>
                <Bars label={`Requests per week in ${d.month_label}`} data={d.month_weeks ?? []} height={190} />
              </Card>
            </Reveal>
            <Reveal delay={0.08}>
              <Card className="p-5 sm:p-6">
                <p className="eyebrow mb-1.5">{d.month_label}</p>
                <h2 className="mb-4 text-[19px] font-semibold">Requests by topic</h2>
                {!d.by_category?.length ? <p className="text-muted">No requests in this month.</p> : (
                  <ul className="space-y-3">
                    {d.by_category.map((c) => {
                      const peak = Math.max(...d.by_category!.map((x) => x.count));
                      return (
                        <li key={c.category}>
                          <div className="flex justify-between text-[14px]"><span className="font-semibold">{c.label}</span><span className="text-muted">{c.count}</span></div>
                          <div className="mt-1 h-2 overflow-hidden rounded-full bg-ice"><div className="h-full rounded-full bg-navy transition-[width] duration-700" style={{ width: `${(c.count / peak) * 100}%` }} /></div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {d.average_rating != null && <div className="mt-6 flex items-center gap-3 border-t border-ice pt-4"><Stars value={Math.round(d.average_rating)} size="sm" /><span className="text-[14px] text-muted">{d.average_rating.toFixed(1)} average from {d.ratings} ratings</span></div>}
              </Card>
            </Reveal>
          </div>
        </>
      )}
    </>
  );
}
