import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Building2, RefreshCw, ShieldCheck, AlertTriangle, Trash2, Save, X, ExternalLink } from 'lucide-react';
import { api, errMsg } from '../../lib/api';

// Which organizations visit the website. The server looks up the owner of a visitor's network
// once per visit (backend/visitors.py); it never stores the address and never names a person.

const TYPES = {
  organization: ['Organization', { color: '#348976', background: '#edf7f3' }],
  education: ['Education', { color: '#348976', background: '#edf7f3' }],
  government: ['Government', { color: '#348976', background: '#edf7f3' }],
  isp: ['Internet provider', { color: '#a77c36', background: '#fff7e9' }],
  hosting: ['Cloud / VPN', { color: '#66758a', background: '#f1f4f8' }],
  unknown: ['Unknown', { color: '#66758a', background: '#f1f4f8' }],
};
const SOURCES = { ai: 'AI assistant', search: 'Search', social: 'Social', referral: 'Referral', campaign: 'Campaign', direct: 'Direct' };
const when = iso => iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const pageName = path => path === '/' ? 'Homepage' : path;
const sourceLabel = visit => `${SOURCES[visit.source] || 'Direct'}${visit.source_detail ? ` (${visit.source_detail})` : ''}`;

const TypeBadge = ({ type }) => {
  const [label, style] = TYPES[type] || TYPES.unknown;
  return <span className="ad-badge" style={style}>{label}</span>;
};

const Notice = ({ tone = 'info', children, testId }) => <div data-testid={testId} role={tone === 'warn' ? 'alert' : undefined}
  className={`flex items-start gap-3 border p-4 text-[13px] leading-[1.6] rounded-lg ${tone === 'warn' ? 'border-[#f1dfb5] bg-[#fffaf0] text-[#7a5b1e]' : 'border-powder bg-white text-slatesage'}`}>
  {tone === 'warn' ? <AlertTriangle size={18} className="shrink-0 mt-0.5" /> : <ShieldCheck size={18} className="shrink-0 mt-0.5 text-navy" />}<div>{children}</div>
</div>;

const Setup = ({ status, onChange, busy }) => {
  const [confirmed, setConfirmed] = useState(false);
  if (!status.configured) return <div className="bg-white border border-powder p-5 rounded-lg" data-testid="visitors-setup">
    <p className="font-semibold text-[15px] text-midnight">Not set up yet</p>
    <p className="text-[13px] text-slatesage mt-1 max-w-[640px]">Company lookup uses IPinfo, a network data service. The free plan is enough to start.</p>
    <ol className="list-decimal pl-5 mt-3 space-y-1.5 text-[13px] text-midnight max-w-[640px]">
      <li>Create a free account at <a className="underline" href="https://ipinfo.io/signup" target="_blank" rel="noreferrer">ipinfo.io</a> and copy the access token.</li>
      <li>Ask the developer to add it on the server as <code>IPINFO_TOKEN</code> and restart the backend.</li>
      <li>Make sure the privacy policy paragraph about this is live on the website.</li>
      <li>Come back to this page and switch it on.</li>
    </ol>
  </div>;
  if (!status.enabled) return <div className="bg-white border border-powder p-5 rounded-lg" data-testid="visitors-ready">
    <p className="font-semibold text-[15px] text-midnight">Ready, and switched off</p>
    <p className="text-[13px] text-slatesage mt-1 max-w-[640px]">Nothing is looked up or stored until you switch this on.</p>
    <label className="flex items-start gap-3 mt-4 cursor-pointer max-w-[640px]">
      <input type="checkbox" className="w-4 h-4 mt-0.5 accent-navy" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} data-testid="visitors-privacy-confirm" />
      <span className="text-[13px] text-midnight">The privacy policy on the website describes this lookup, and Intrinsic Technology Group has approved it.</span>
    </label>
    <button className="btn-amber mt-4 disabled:opacity-50 disabled:cursor-not-allowed" disabled={!confirmed || busy} onClick={() => onChange({ enabled: true, privacy_notice_live: true })} data-testid="visitors-enable"><span>{busy ? 'Switching on…' : 'Switch on'}</span></button>
  </div>;
  return <div className="bg-white border border-powder p-5 rounded-lg flex flex-wrap items-center justify-between gap-4" data-testid="visitors-on">
    <div>
      <p className="font-semibold text-[15px] text-midnight flex items-center gap-2"><span className="inline-block w-2 h-2 rounded-full bg-[#2fa37f]" />Switched on</p>
      <p className="text-[13px] text-slatesage mt-1">{status.enabled_at ? `Since ${when(status.enabled_at)}. ` : ''}Records are kept for {status.retention_days} days, then removed automatically.</p>
    </div>
    <button className="btn-outline disabled:opacity-50" disabled={busy} onClick={() => onChange({ enabled: false })} data-testid="visitors-disable"><span>Switch off</span></button>
  </div>;
};

const Stat = ({ value, label, testId }) => <div className="bg-white border border-powder rounded-lg px-4 py-3" data-testid={testId}>
  <p className="text-[22px] font-semibold text-midnight leading-none">{value.toLocaleString()}</p>
  <p className="text-[11px] uppercase tracking-[.08em] text-slatesage mt-2">{label}</p>
</div>;

const Companies = ({ rows, selected, onSelect, showAll }) => !rows.length
  ? <div className="ad-panel ad-empty" data-testid="visitors-companies-empty"><Building2 size={28} /><strong>{showAll ? 'No visits recorded in this period' : 'No named organizations in this period'}</strong>
    <p>{showAll ? 'New visits appear here about a minute after they happen.' : 'Tick “Show internet providers and cloud networks” to see every network.'}</p></div>
  : <div className="ad-panel" data-testid="visitors-companies"><div className="ad-table-scroll" style={{ marginTop: 0 }}><table className="ad-table">
    <thead><tr><th>Organization or network</th><th>Country</th><th>Visits</th><th>Browsers</th><th>Pages</th><th>Last visit</th><th>Most viewed</th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.key} data-testid={`visitors-company-${row.key}`} onClick={() => onSelect(selected === row.key ? '' : row.key)}
      style={{ cursor: 'pointer', background: selected === row.key ? '#f3f7ff' : undefined }}>
      <td><div className="flex flex-col gap-1.5 items-start"><strong className="text-[13px] text-midnight font-semibold">{row.name}</strong>
        <span className="flex items-center gap-2 flex-wrap"><TypeBadge type={row.network_type} />
          {row.domain && <a href={`https://${row.domain}`} target="_blank" rel="noreferrer noopener" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 text-[11px] text-[#5277b6]">{row.domain}<ExternalLink size={11} /></a>}</span></div></td>
      <td>{row.countries.join(', ') || '—'}</td>
      <td>{row.visits}</td><td>{row.visitors}</td><td>{row.page_views}</td>
      <td style={{ whiteSpace: 'nowrap' }}>{when(row.last_seen)}</td>
      <td>{row.top_pages.slice(0, 3).map(page => <div key={page.path} className="text-[11px] text-slatesage">{pageName(page.path)} <span className="text-[#9aa7b8]">× {page.views}</span></div>)}</td>
    </tr>)}</tbody>
  </table></div></div>;

const Visits = ({ visits, company, onClear }) => <div className="mt-8" data-testid="visitors-visits">
  <div className="flex items-center gap-3 mb-3 flex-wrap">
    <h2 className="font-semibold text-[16px] text-midnight" style={{ fontFamily: "'DM Sans', sans-serif" }}>{company ? `Visits from ${company.name}` : 'Recent visits'}</h2>
    {company && <button className="ad-button" onClick={onClear} data-testid="visitors-clear-company"><X size={13} />Show all</button>}
  </div>
  {!visits.length ? <p className="text-[13px] text-slatesage">No visits to show.</p> : <div className="space-y-2.5">{visits.map(visit => <article key={visit.id} className="bg-white border border-powder rounded-lg px-4 py-3" data-testid={`visitors-visit-${visit.id}`}>
    <div className="flex items-center gap-2.5 flex-wrap">
      <strong className="text-[13px] text-midnight font-semibold">{visit.name}</strong><TypeBadge type={visit.network_type} />
      <span className="text-[12px] text-slatesage">{[visit.city, visit.region, visit.country || visit.country_code].filter(Boolean).join(', ')}</span>
      <time className="text-[12px] text-slatesage ml-auto" dateTime={visit.started_at}>{when(visit.started_at)}</time>
    </div>
    <p className="text-[12px] text-slatesage mt-1.5">Came from: {sourceLabel(visit)} · {visit.page_count} {visit.page_count === 1 ? 'page' : 'pages'}</p>
    <p className="text-[12px] text-midnight mt-1 leading-[1.7]">{visit.pages.map(page => pageName(page.path)).join('  →  ')}{visit.page_count > visit.pages.length ? '  →  …' : ''}</p>
  </article>)}</div>}
</div>;

const OwnNetworks = ({ status, onSave, onExcludeCurrent, onDelete, busy }) => {
  const [text, setText] = useState(status.excluded_networks.join('\n'));
  useEffect(() => { setText(status.excluded_networks.join('\n')); }, [status.excluded_networks]);
  return <div className="bg-white border border-powder p-5 rounded-lg mt-8 max-w-[900px]" data-testid="visitors-settings">
    <p className="font-semibold text-[15px] text-midnight">Networks that are not counted</p>
    <p className="text-[13px] text-slatesage mt-1 max-w-[640px]">Add your own offices so your team does not appear in the list. One IP address or range per line. Signed-in administrators are never counted.</p>
    <textarea rows={4} value={text} onChange={e => setText(e.target.value)} placeholder={'203.0.113.7\n198.51.100.0/24'} className="w-full max-w-[420px] border border-powder px-3 py-2 text-[13px] font-mono mt-3 focus:outline-none focus:border-navy" data-testid="visitors-excluded" />
    <div className="flex flex-wrap gap-3 mt-3">
      <button className="btn-amber disabled:opacity-50" disabled={busy} onClick={() => onSave(text.split('\n').map(line => line.trim()).filter(Boolean))} data-testid="visitors-save-excluded"><span className="btn-arrow"><Save size={14} /></span><span>Save</span></button>
      <button className="btn-outline disabled:opacity-50 disabled:cursor-not-allowed" disabled={busy || status.your_network_excluded || !status.server_sees_public_address} onClick={onExcludeCurrent} data-testid="visitors-exclude-current">
        <span>{status.your_network_excluded ? 'The network you are on is not counted' : 'Do not count the network I am on now'}</span></button>
    </div>
    <div className="border-t border-powder mt-5 pt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-[13px] text-slatesage">{status.stored_visits.toLocaleString()} visit {status.stored_visits === 1 ? 'record' : 'records'} stored.</p>
      <button className="ad-button disabled:opacity-50 disabled:cursor-not-allowed" disabled={busy || !status.stored_visits} onClick={onDelete} data-testid="visitors-delete-data" style={{ color: '#a44e42' }}><Trash2 size={13} />Delete all visit records</button>
    </div>
  </div>;
};

const AdminVisitors = () => {
  const [status, setStatus] = useState(null);
  const [report, setReport] = useState(null);
  const [visits, setVisits] = useState([]);
  const [days, setDays] = useState(30);
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const timer = useRef(null);
  const flash = (text, ok = true) => { clearTimeout(timer.current); setMsg({ ok, text }); timer.current = setTimeout(() => setMsg(null), 6000); };
  useEffect(() => () => clearTimeout(timer.current), []);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, c, v] = await Promise.all([
        api.get('/visitors/status'),
        api.get('/visitors/companies', { params: { days, show: showAll ? 'all' : 'likely' } }),
        api.get('/visitors/visits', { params: { days, limit: 100, ...(selected ? { key: selected } : {}) } }),
      ]);
      setStatus(s.data); setReport(c.data); setVisits(v.data);
    } catch (err) { setMsg({ ok: false, text: errMsg(err) }); }
    finally { setLoading(false); }
  }, [days, showAll, selected]);
  useEffect(() => { load(); }, [load]);

  const act = async (request, done) => {
    setBusy(true);
    try { const { data } = await request(); if (data && 'enabled' in data) setStatus(data); if (done) flash(typeof done === 'function' ? done(data) : done); await load(); }
    catch (err) { flash(errMsg(err), false); }
    finally { setBusy(false); }
  };
  const change = body => act(() => api.put('/visitors/settings', body), body.enabled === true ? 'Switched on. New visits will appear here.' : body.enabled === false ? 'Switched off. Nothing new is recorded.' : 'Saved.');
  const excludeCurrent = () => act(() => api.post('/visitors/exclude-current'), data => `Added ${data.added}. Visits from it are no longer counted.`);
  const removeAll = () => { if (window.confirm('Delete all stored visit records? This cannot be undone.')) act(() => api.delete('/visitors/data'), data => `Deleted ${data.deleted} records.`); };

  if (!status) return <div data-testid="editor-visitors">{msg ? <p className="ad-error" role="alert">{msg.text}</p> : <p className="text-slate-500 text-sm">Loading…</p>}</div>;
  const summary = report?.summary || { visits: 0, named_visits: 0, named_organizations: 0, isp_visits: 0, hosting_visits: 0, unknown_visits: 0 };
  const company = selected ? report?.companies.find(row => row.key === selected) || { name: selected } : null;
  const hasData = status.enabled || status.stored_visits > 0;

  return <div data-testid="editor-visitors">
    <p className="text-sm text-slate-500 mb-5 max-w-[760px]">See which organizations are looking at the website and which pages interest them. This shows the organization or internet provider that owns the visitor’s network. It does not show a person’s name, email or exact address.</p>
    {msg && <p className={`text-[13px] mb-4 ${msg.ok ? 'text-green-600' : 'text-red-600'}`} role={msg.ok ? 'status' : 'alert'} data-testid="visitors-message">{msg.text}</p>}
    <div className="space-y-3 max-w-[900px]">
      <Setup status={status} onChange={change} busy={busy} />
      {status.enabled && !status.server_sees_public_address && <Notice tone="warn" testId="visitors-proxy-warning">The server cannot see the network address of your own connection. If you are on the live website, ask the developer to pass the visitor address through the web server (<code>X-Real-IP</code> or <code>X-Forwarded-For</code>); until then no visits can be recorded.</Notice>}
      {status.last_error && <Notice tone="warn" testId="visitors-lookup-error">{status.last_error}</Notice>}
    </div>

    {hasData && <>
      <div className="ad-submission-tools mt-8" style={{ marginBottom: 16 }}>
        <div className="ad-range" aria-label="Date range">{[7, 30, 90].map(n => <button key={n} aria-pressed={days === n} onClick={() => setDays(n)} className={n === days ? 'is-selected' : ''} data-testid={`visitors-range-${n}d`}>{n}d</button>)}</div>
        <label className="flex items-center gap-2 text-[13px] text-midnight cursor-pointer"><input type="checkbox" className="w-4 h-4 accent-navy" checked={showAll} onChange={e => { setShowAll(e.target.checked); setSelected(''); }} data-testid="visitors-show-all" />Show internet providers and cloud networks</label>
        <button className="ad-button ml-auto" onClick={load} disabled={loading} data-testid="visitors-refresh"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} />Refresh</button>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4" data-testid="visitors-summary">
        <Stat value={summary.visits} label="Visits recorded" testId="visitors-stat-visits" />
        <Stat value={summary.named_organizations} label="Named organizations" testId="visitors-stat-organizations" />
        <Stat value={summary.isp_visits} label="Visits via an internet provider" testId="visitors-stat-isp" />
        <Stat value={summary.hosting_visits + summary.unknown_visits} label="Cloud, VPN or unknown" testId="visitors-stat-other" />
      </div>
      <p className="text-[12px] text-slatesage mb-4 max-w-[760px]">Home, mobile and most small-office connections show only their internet provider, so they are hidden by default. Network types are estimated from the network’s name and can be wrong. Visitors whose browser asks not to be tracked are not recorded.{report?.truncated ? ' Showing the most recent 20,000 visits.' : ''}</p>
      <Companies rows={report?.companies || []} selected={selected} onSelect={setSelected} showAll={showAll} />
      <Visits visits={visits} company={company} onClear={() => setSelected('')} />
    </>}

    <OwnNetworks status={status} onSave={networks => change({ excluded_networks: networks })} onExcludeCurrent={excludeCurrent} onDelete={removeAll} busy={busy} />
    <p className="text-[11px] text-slatesage mt-5" data-testid="visitors-credit">IP address data is powered by <a className="underline" href="https://ipinfo.io" target="_blank" rel="noreferrer">IPinfo</a>.</p>
  </div>;
};

export default AdminVisitors;
