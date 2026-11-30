import { useT } from '../i18n';
import { useState } from 'react';
import { api, dt, money } from '../api';
import { Icon } from '../icons';
import { Badge, Empty, Field, Input, Link, PageHead, Spinner, Stat, Tabs, act, confirmAsk, navigate, useLoad } from '../ui';
import { RangePicker, ymd } from './Ads';
import { AdsAudiences, AdsLeads } from './AdsAudiences';
import { AdsConnections } from './AdsConnect';
import { AdsModal, PlatformBadge, StatusBadge, fromCents, toCents } from './AdsKit';
import { AdsRules } from './AdsRules';
import { AdsWizard } from './AdsWizard';
import { SortableGrid } from '../sortable/Sortable';

/**
 * Anzeigen: create and manage Meta (Facebook/Instagram) and Google Ads campaigns. Everything is created paused;
 * switching on and budget changes are confirmed here, and what API keys, MCP clients or the agent ask for lands
 * under "Freigaben". Server side: server/modules/ads-*.ts, docs/ads-manager.md.
 */

const TABS: [string, string][] = [
  ['campaigns', 'Kampagnen'],
  ['audiences', 'Zielgruppen'],
  ['leads', 'Lead-Formulare'],
  ['rules', 'Regeln'],
  ['connections', 'Verbindungen'],
];

export function AdsManager({ path }: { path: string[] }) {
  const tx = useT('ads');
  const [first, id] = path;
  if (first === 'new' || first === 'edit') return <AdsWizard draftId={first === 'edit' ? id : undefined} />;
  const tab = TABS.some(([k]) => k === first) ? first! : 'campaigns';
  return (
    <div className="ads">
      <PageHead title={tx("Anzeigen")} sub={tx("Kampagnen bei Meta und Google erstellen und steuern – alles wird pausiert angelegt, aktiviert wird mit deiner Bestätigung.")}>
        {tab === 'campaigns' && (
          <button className="btn" data-tour="ads-new" onClick={() => navigate('ads/new')}>
            {tx("+ Neue Kampagne")}</button>
        )}
      </PageHead>
      <Tabs tabs={TABS} value={tab} onChange={(v) => navigate(`ads/${v}`)} />
      {tab === 'campaigns' && <Campaigns />}
      {tab === 'audiences' && <AdsAudiences />}
      {tab === 'leads' && <AdsLeads />}
      {tab === 'rules' && <AdsRules />}
      {tab === 'connections' && <AdsConnections />}
    </div>
  );
}

const VIA: Record<string, string> = { mcp: 'MCP-Client', agent: 'KI-Agent', api_key: 'API-Schlüssel', agency_key: 'Agentur-Schlüssel' };
const int = (v: number | null | undefined) => (v ?? 0).toLocaleString('de-DE');
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v.toLocaleString('de-DE', { maximumFractionDigits: 2 })} %`);

type Row = {
  key: string;
  id: string | null;
  remote_id: string | null;
  platform: 'meta' | 'google';
  name: string;
  status: string;
  managed: boolean;
  budget_cents: number | null;
  budget_type: 'daily' | 'lifetime' | null;
  currency: string;
  last_error: string | null;
  metrics: { spend_cents: number; clicks: number; ctr: number | null; crm_leads: number; platform_leads: number; cpl_cents: number | null; currency: string } | null;
};

function Campaigns() {
  const tx = useT('ads');
  const [range, setRange] = useState({ from: ymd(new Date(Date.now() - 29 * 864e5)), to: ymd(new Date()) });
  const [busy, setBusy] = useState(false);
  const qs = `from=${range.from}&to=${range.to}&model=last`;
  const { data, loading, reload } = useLoad(() => api.get(`/api/ads/campaigns?${qs}`), [qs]);
  const approvals = useLoad(() => api.get<any[]>('/api/ads/approvals').catch(() => []), []);
  const [dialog, setDialog] = useState<null | { kind: 'activate' | 'budget' | 'approve'; row?: Row; approval?: any }>(null);
  const anyConnected = data?.connected?.meta || data?.connected?.google;
  const ref = (r: Row) => r.id ?? `${r.platform}:${r.remote_id}`;
  const refresh = async () => {
    setBusy(true);
    await act(async () => {
      await api.get(`/api/ads/campaigns?${qs}&refresh=1`);
      await api.post('/api/ads/sync', {}).catch(() => null);
    }, tx('Aktualisiert'));
    setBusy(false);
    void reload();
    void approvals.reload();
  };
  const run = async (fn: () => Promise<any>, ok: string) => {
    const r = await act(fn, ok);
    void reload();
    void approvals.reload();
    return r;
  };
  const tot = data?.totals;

  return (
    <>
      {(approvals.data ?? []).length > 0 && (
        <div className="card ads-approvals" data-tour="ads-approvals">
          <h2>{tx("Freigaben (")}{approvals.data!.length})</h2>
          <p className="muted small">{tx("API-Schlüssel, MCP-Clients und der KI-Agent geben nie selbst Geld aus – sie fragen hier an. Prüfe die Änderung und entscheide.")}</p>
          {approvals.data!.map((a) => (
            <div key={a.id} className="ads-approval">
              <div>
                <strong>{a.summary}</strong>
                <div className="muted small">
                  {tx("Angefragt über")}{tx(VIA[a.requested_via] ?? a.requested_via ?? 'API')}{a.requested_by_name && a.requested_by_name !== VIA[a.requested_via] ? ` (${a.requested_by_name})` : ''} · {dt(a.created_at)} {tx("· gültig bis")}{dt(a.expires_at)}
                </div>
              </div>
              <div className="actions">
                <button className="btn small" onClick={() => setDialog({ kind: 'approve', approval: a })}>
                  {tx("Prüfen & freigeben")}</button>
                <button className="btn small secondary" onClick={() => confirmAsk(tx('Anfrage ablehnen? Es wird nichts geändert.')) && run(() => api.post(`/api/ads/approvals/${a.id}/reject`, {}), 'Abgelehnt')}>
                  {tx("Ablehnen")}</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <RangePicker from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })}>
        <button className="btn secondary attr-export" disabled={busy} onClick={refresh} title={tx("Status, Budgets und Zahlen von Meta und Google neu laden")}>
          <Icon name="refresh" /> {busy ? tx('Lädt …') : tx('Aktualisieren')}
        </button>
      </RangePicker>

      {loading && !data ? (
        <Spinner />
      ) : (
        <>
          {data && !anyConnected && (
            <Empty action={<Link to="ads/connections" className="btn">{tx("Werbekonto verbinden")}</Link>} tour="ads-empty">
              {tx("Verbinde Meta Ads oder Google Ads, um Kampagnen direkt hier zu erstellen und zu steuern.")}</Empty>
          )}
          {data && Object.entries(data.errors ?? {}).map(([p, e]) => (
            <p key={p} style={{ color: 'var(--red)' }}>
              {p === 'meta' ? tx('Meta') : 'Google'}: {String(e)}
            </p>
          ))}
          {tot && data.campaigns.length > 0 && (
            <SortableGrid id="ads-manager.stats" className="stats">
              <Stat label={tx("Ausgaben")} value={money(tot.spend_cents)} sub={tx("{v0} Impressionen · {v1} Klicks", { v0: (int(tot.impressions)), v1: (int(tot.clicks)) })} />
              <Stat label={tx("Leads im CRM")} value={tot.crm_leads} sub={tx("laut Werbeplattform: {v0}", { v0: (int(tot.platform_leads)) })} />
              <Stat label={tx("Kosten pro Lead")} value={tot.cpl_cents === null ? '–' : money(tot.cpl_cents)} sub={tx("Ausgaben ÷ Leads im CRM")} />
              <Stat label={tx("ROAS")} value={tot.roas === null ? '–' : `${tot.roas.toLocaleString('de-DE', { minimumFractionDigits: 2 })}×`} sub={tx("Umsatz ÷ Ausgaben")} />
            </SortableGrid>
          )}
          {data && anyConnected && data.campaigns.length === 0 && (
            <Empty action={<button className="btn" onClick={() => navigate('ads/new')}>{tx("Erste Kampagne anlegen")}</button>}>{tx("Noch keine Kampagnen. Lege eine an – sie startet pausiert, nichts wird ausgegeben.")}</Empty>
          )}
          {data && data.campaigns.length > 0 && (
            <div className="table-wrap" data-tour="ads-table">
              <table className="t ads-table">
                <thead>
                  <tr>
                    <th>{tx("Kampagne")}</th>
                    <th>Status</th>
                    <th className="num">{tx("Budget")}</th>
                    <th className="num">{tx("Ausgaben")}</th>
                    <th className="num">{tx("Klicks")}</th>
                    <th className="num">{tx("CTR")}</th>
                    <th className="num">{tx("Leads (CRM)")}</th>
                    <th className="num">{tx("CPL")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {(data.campaigns as Row[]).map((r) => {
                    const draft = r.status === 'draft' || r.status === 'error' || r.status === 'publishing';
                    const m = r.metrics;
                    return (
                      <tr key={r.key}>
                        <td>
                          <PlatformBadge platform={r.platform} /> <strong>{r.name}</strong>
                          {!r.managed && r.status !== 'ended' && <span className="muted small"> {tx("· aus dem Werbekonto")}</span>}
                          {r.last_error && <div className="small" style={{ color: 'var(--red)' }}>{r.last_error}</div>}
                        </td>
                        <td>
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="num">{r.budget_cents ? `${money(r.budget_cents, r.currency)}${r.budget_type === 'lifetime' ? ' ges.' : tx(' / Tag')}` : '–'}</td>
                        <td className="num">{m ? money(m.spend_cents, m.currency) : '–'}</td>
                        <td className="num">{m ? int(m.clicks) : '–'}</td>
                        <td className="num">{m ? pct(m.ctr) : '–'}</td>
                        <td className="num">{m ? m.crm_leads : '–'}</td>
                        <td className="num">{m?.cpl_cents == null ? '–' : money(m.cpl_cents, m.currency)}</td>
                        <td className="ads-actions">
                          {draft ? (
                            <>
                              <button className="btn small secondary" onClick={() => navigate(`ads/edit/${r.id}`)}>
                                {r.status === 'error' ? tx('Korrigieren') : tx('Weiter')}
                              </button>
                              <button className="btn small ghost" onClick={() => confirmAsk(tx("Entwurf „{v0}“ löschen?", { v0: (r.name) })) && run(() => api.del(`/api/ads/campaigns/${r.id}`), tx('Gelöscht'))}>
                                {tx("Löschen")}</button>
                            </>
                          ) : r.status === 'ended' ? null : (
                            <>
                              {r.status === 'active' ? (
                                <button className="btn small secondary" onClick={() => run(() => api.post(`/api/ads/campaigns/${encodeURIComponent(ref(r))}/status`, { status: 'paused' }), 'Pausiert')}>
                                  {tx("Pausieren")}</button>
                              ) : (
                                <button className="btn small" onClick={() => setDialog({ kind: 'activate', row: r })}>
                                  {tx("Aktivieren")}</button>
                              )}
                              <button className="btn small secondary" onClick={() => setDialog({ kind: 'budget', row: r })}>
                                {tx("Budget")}</button>
                              {r.managed && r.id && (
                                <button className="btn small ghost" title={tx("Als neuen Entwurf kopieren")} onClick={async () => { const c = await run(() => api.post(`/api/ads/campaigns/${r.id}/duplicate`, {}), tx('Kopie als Entwurf angelegt')); if (c?.id) navigate(`ads/edit/${c.id}`); }}>
                                  {tx("Duplizieren")}</button>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {data?.campaigns?.length > 0 && !data.attribution && <p className="muted small">{tx("Leads im CRM werden über")}<code>utm_campaign</code> {tx("zugeordnet (Modul Attribution).")}</p>}
        </>
      )}

      {dialog?.kind === 'activate' && dialog.row && (
        <ActivateDialog
          row={dialog.row}
          onClose={() => setDialog(null)}
          onDone={async () => {
            const r = dialog.row!;
            setDialog(null);
            await run(() => api.post(`/api/ads/campaigns/${encodeURIComponent(r.id ?? `${r.platform}:${r.remote_id}`)}/status`, { status: 'active', confirm: true }), 'Aktiviert');
          }}
        />
      )}
      {dialog?.kind === 'budget' && dialog.row && (
        <BudgetDialog
          row={dialog.row}
          onClose={() => setDialog(null)}
          onDone={async (cents) => {
            const r = dialog.row!;
            setDialog(null);
            await run(() => api.post(`/api/ads/campaigns/${encodeURIComponent(r.id ?? `${r.platform}:${r.remote_id}`)}/budget`, { amount_cents: cents, type: r.budget_type ?? undefined, confirm: true }), tx('Budget geändert'));
          }}
        />
      )}
      {dialog?.kind === 'approve' && dialog.approval && (
        <AdsModal
          title={tx("Freigabe prüfen")}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn secondary" onClick={() => setDialog(null)}>
                {tx("Abbrechen")}</button>
              <button
                className="btn"
                data-tour="ads-approve"
                onClick={async () => {
                  const a = dialog.approval;
                  setDialog(null);
                  await run(() => api.post(`/api/ads/approvals/${a.id}/approve`, {}), tx('Freigegeben und ausgeführt'));
                }}
              >
                {tx("Freigeben und ausführen")}</button>
            </>
          }
        >
          <p>
            <strong>{dialog.approval.summary}</strong>
          </p>
          <p className="muted">
            {tx("Angefragt über")}{tx(VIA[dialog.approval.requested_via] ?? 'API')}{dialog.approval.requested_by_name && dialog.approval.requested_by_name !== VIA[dialog.approval.requested_via] ? ` (${dialog.approval.requested_by_name})` : ''}{tx(". Mit „Freigeben“ wird es sofort bei")}{dialog.approval.platform === 'meta' ? tx('Meta') : 'Google'} {tx("ausgeführt und im Protokoll festgehalten.")}</p>
        </AdsModal>
      )}
    </>
  );
}

function ActivateDialog({ row, onClose, onDone }: { row: Row; onClose: () => void; onDone: () => void }) {
  const tx = useT('ads');
  const budget = row.budget_cents ? `${money(row.budget_cents, row.currency)} ${row.budget_type === 'lifetime' ? 'insgesamt' : 'pro Tag'}` : tx('dem eingestellten Budget');
  return (
    <AdsModal
      title={tx("Kampagne aktivieren?")}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            {tx("Abbrechen")}</button>
          <button className="btn" data-tour="ads-confirm" onClick={onDone}>
            {tx("Ja, jetzt aktivieren")}</button>
        </>
      }
    >
      <p>
        <strong>„{row.name}“</strong> bei {row.platform === 'meta' ? tx('Meta (Facebook & Instagram)') : tx('Google Ads')} {tx("wird aktiviert.")}</p>
      <p>
        {tx("Ab sofort wird")}<strong>{tx("Geld ausgegeben")}</strong> {tx("– bis zu")}{budget}{tx(". Du kannst die Kampagne jederzeit pausieren.")}</p>
    </AdsModal>
  );
}

function BudgetDialog({ row, onClose, onDone }: { row: Row; onClose: () => void; onDone: (cents: number) => void }) {
  const tx = useT('ads');
  const [v, setV] = useState(fromCents(row.budget_cents));
  const cents = toCents(v);
  const unit = row.budget_type === 'lifetime' ? 'insgesamt' : 'pro Tag';
  return (
    <AdsModal
      title={tx("Budget ändern")}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            {tx("Abbrechen")}</button>
          <button className="btn" disabled={!cents || cents === row.budget_cents} onClick={() => onDone(cents)}>
            {tx("Budget ändern")}</button>
        </>
      }
    >
      <Field label={tx("Neues Budget ({v0}, €)", { v0: (unit) })} hint={row.budget_cents ? tx("Bisher: {v0} {v1}", { v0: (money(row.budget_cents, row.currency)), v1: (unit) }) : tx('Bisheriges Budget unbekannt – bitte „Aktualisieren“ drücken')}>
        <Input inputMode="decimal" value={v} onChange={setV} autoFocus />
      </Field>
      {cents > 0 && row.budget_cents && cents !== row.budget_cents && (
        <p className={cents > row.budget_cents ? '' : 'muted'}>
          {cents > row.budget_cents ? <Badge tone="yellow">{tx("Mehr Ausgaben")}</Badge> : <Badge tone="green">{tx("Weniger Ausgaben")}</Badge>} „{row.name}“: {money(row.budget_cents, row.currency)} → <strong>{money(cents, row.currency)}</strong> {unit}
        </p>
      )}
      <p className="muted small">{tx("Das Tageslimit des Sub-Accounts gilt (Verbindungen). Die Änderung wird sofort bei der Plattform wirksam und im Protokoll festgehalten.")}</p>
    </AdsModal>
  );
}
