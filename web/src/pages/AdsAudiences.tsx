import { useT } from '../i18n';
import { useEffect, useState } from 'react';
import { api, dt } from '../api';
import { Icon } from '../icons';
import { Badge, Check, Empty, Field, Input, Link, Select, Spinner, TagInput, Textarea, act, confirmAsk, useLoad } from '../ui';
import { AdsModal, PlatformBadge, type Platform } from './AdsKit';
import { MoreFields } from '../areas/fields';
import { GoogleLeadsCard } from './GoogleLeads';

/** Zielgruppen (customer lists from smart lists, lookalikes) and Lead-Formulare (instant forms, lead import). */

// --- audiences ---------------------------------------------------------------------------------------------------

export function AdsAudiences() {
  const tx = useT('ads');
  const { data, loading, reload } = useLoad(() => api.get<any[]>('/api/ads/audiences'), []);
  const [modal, setModal] = useState<null | { kind: 'new' } | { kind: 'sync' | 'lookalike'; a: any }>(null);
  return (
    <>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0 }}>{tx("Zielgruppen aus Smart Lists")}</h2>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              {tx("Deine Kontakte als Kundenliste bei Meta (Custom Audience) oder Google (Customer Match) – übertragen werden nur SHA-256-Hashes. Daraus lassen sich bei Meta Lookalikes machen.")}</p>
          </div>
          <button className="btn" data-tour="ads-audience-new" onClick={() => setModal({ kind: 'new' })}>
            {tx("+ Zielgruppe")}</button>
        </div>
      </div>
      {loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Empty>{tx("Noch keine Zielgruppen. Lege eine Smart List an (Kontakte) und mach daraus eine Zielgruppe.")}</Empty>
      ) : (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>{tx("Zielgruppe")}</th>
                <th>{tx("Quelle")}</th>
                <th>Status</th>
                <th className="num">{tx("Übertragen")}</th>
                <th>{tx("Zuletzt")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.id}>
                  <td>
                    <PlatformBadge platform={a.platform} /> <strong>{a.name}</strong>
                    {a.kind === 'lookalike' && <span className="muted small"> {tx("· Lookalike")}{a.country} {a.ratio ? `${Math.round(a.ratio * 100)} %` : ''}</span>}
                  </td>
                  <td className="muted">{a.kind === 'lookalike' ? tx('aus einer Zielgruppe') : a.smart_list_name ? tx("Smart List „{v0}“", { v0: (a.smart_list_name) }) : '–'}</td>
                  <td>
                    <Badge tone={a.status === 'ready' ? 'green' : a.status === 'error' ? 'red' : 'gray'}>{a.status === 'ready' ? 'bereit' : a.status === 'error' ? tx('Fehler') : tx('läuft')}</Badge>
                    {a.last_error && <div className="small" style={{ color: 'var(--red)' }}>{a.last_error}</div>}
                  </td>
                  <td className="num">{a.kind === 'lookalike' ? '–' : `${a.sent}${a.skipped ? tx(" ({v0} ausgelassen)", { v0: (a.skipped) }) : ''}`}</td>
                  <td className="muted">{dt(a.last_sync_at)}</td>
                  <td className="ads-actions">
                    {a.kind === 'customer_list' && a.smart_list_id && (
                      <button className="btn small secondary" onClick={() => setModal({ kind: 'sync', a })}>
                        {tx("Aktualisieren")}</button>
                    )}
                    {a.platform === 'meta' && a.kind === 'customer_list' && a.status === 'ready' && (
                      <button className="btn small secondary" onClick={() => setModal({ kind: 'lookalike', a })}>
                        {tx("Lookalike")}</button>
                    )}
                    <button className="btn small ghost" onClick={async () => confirmAsk(tx("Zielgruppe „{v0}“ löschen{v1}?", { v0: (a.name), v1: (a.platform_id ? tx(' (auch bei der Plattform)') : '') })) && (await act(() => api.del(`/api/ads/audiences/${a.id}`), tx('Gelöscht')), reload())}>
                      {tx("Löschen")}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">
        {tx("Meta braucht mindestens 100 passende Personen, Google je nach Liste 1.000 und mehr, bevor eine Liste ausgespielt wird. Neue Listen füllen sich bei Google innerhalb von bis zu 48 Stunden. Abgemeldete Kontakte („Nicht stören“) werden nie übertragen.")}</p>
      {modal?.kind === 'new' && <AudienceModal onClose={() => setModal(null)} onDone={() => (setModal(null), reload())} />}
      {modal?.kind === 'sync' && <AudienceModal sync={modal.a} onClose={() => setModal(null)} onDone={() => (setModal(null), reload())} />}
      {modal?.kind === 'lookalike' && <LookalikeModal a={modal.a} onClose={() => setModal(null)} onDone={() => (setModal(null), reload())} />}
    </>
  );
}

const CONSENT = 'Ich bestätige: Die Kontakte dieser Liste haben der Nutzung ihrer Daten für Werbung zugestimmt. Es werden nur SHA-256-Hashes von E-Mail, Telefon und Name übertragen.';

function AudienceModal({ sync, onClose, onDone }: { sync?: any; onClose: () => void; onDone: () => void }) {
  const tx = useT('ads');
  const lists = useLoad(() => api.get<any[]>('/api/smart-lists').catch(() => []), []);
  const conns = useLoad(() => api.get<any>('/api/ads/overview').catch(() => null), []);
  const [platform, setPlatform] = useState<Platform>(sync?.platform ?? 'meta');
  const [name, setName] = useState('');
  const [list, setList] = useState(sync?.smart_list_id ?? '');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  useEffect(() => {
    if (!list) return setPreview(null);
    api.get(`/api/ads/audiences/preview?platform=${platform}&smart_list_id=${list}`).then(setPreview).catch(() => setPreview(null));
  }, [list, platform]);
  const go = async () => {
    setBusy(true);
    const r = await act(() => (sync ? api.post(`/api/ads/audiences/${sync.id}/sync`, { consent }) : api.post('/api/ads/audiences', { platform, name, smart_list_id: list, consent })), sync ? tx('Aktualisiert') : tx('Zielgruppe angelegt'));
    setBusy(false);
    if (r) onDone();
  };
  return (
    <AdsModal
      title={sync ? tx("Zielgruppe „{v0}“ aktualisieren", { v0: (sync.name) }) : tx('Zielgruppe aus Smart List')}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            {tx("Abbrechen")}</button>
          <button className="btn" disabled={busy || !consent || !list || (!sync && !name.trim()) || !preview?.usable} onClick={go}>
            {busy ? tx('Überträgt …') : sync ? tx('Jetzt übertragen') : tx('Anlegen und übertragen')}
          </button>
        </>
      }
    >
      {!sync && (
        <>
          <Field label={tx("Plattform")}>
            <Select value={platform} onChange={(v) => setPlatform(v as Platform)} options={[['meta', tx("Meta{v0}", { v0: (conns.data && !conns.data.connected.meta ? tx(' (nicht verbunden)') : '') })], ['google', tx("Google Ads{v0}", { v0: (conns.data && !conns.data.connected.google ? tx(' (nicht verbunden)') : '') })]]} />
          </Field>
          <Field label="Name">
            <Input value={name} onChange={setName} placeholder={tx("z. B. Bestandskunden")} />
          </Field>
        </>
      )}
      <Field label={tx("Smart List")} hint={tx("Die Kontakte, die die Smart List gerade enthält")}>
        <Select value={list} onChange={setList} placeholder={tx("– wählen –")} options={(lists.data ?? []).map((l) => [l.id, l.name] as [string, string])} />
      </Field>
      {preview && (
        <p className="small">
          <strong>{preview.usable}</strong> von {preview.total} {tx("Kontakten werden übertragen")}{preview.skipped.opted_out > 0 && tx(" · {v0} abgemeldet", { v0: (preview.skipped.opted_out) })}
          {preview.skipped.no_identifier > 0 && tx(" · {v0} ohne E-Mail/Telefon", { v0: (preview.skipped.no_identifier) })}.
        </p>
      )}
      <Check checked={consent} onChange={setConsent} label={CONSENT} />
    </AdsModal>
  );
}

function LookalikeModal({ a, onClose, onDone }: { a: any; onClose: () => void; onDone: () => void }) {
  const tx = useT('ads');
  const [country, setCountry] = useState('DE');
  const [ratio, setRatio] = useState('1');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await act(() => api.post(`/api/ads/audiences/${a.id}/lookalike`, { country, ratio: Number(ratio) / 100 }), tx('Lookalike angelegt – Meta baut ihn in bis zu 24 Stunden'));
    setBusy(false);
    if (r) onDone();
  };
  return (
    <AdsModal
      title={tx("Lookalike erstellen")}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            {tx("Abbrechen")}</button>
          <button className="btn" disabled={busy || country.length !== 2} onClick={go}>
            {tx("Lookalike anlegen")}</button>
        </>
      }
    >
      <p>
        {tx("Meta sucht Menschen, die den Kontakten in")}<strong>„{a.name}“</strong> {tx("ähneln.")}</p>
      <div className="grid2">
        <Field label={tx("Land")} hint={tx("Zweistelliger Code, z. B. DE")}>
          <Input value={country} onChange={(v) => setCountry(v.toUpperCase().slice(0, 2))} />
        </Field>
        <Field label={tx("Größe")} hint={tx("1 % = die ähnlichsten, 20 % = breiter")}>
          <Select value={ratio} onChange={setRatio} options={['1', '2', '3', '5', '10', '15', '20'].map((v) => [v, `${v} %`] as [string, string])} />
        </Field>
      </div>
    </AdsModal>
  );
}

// --- leads ------------------------------------------------------------------------------------------------------------

const QUESTION_LABEL: Record<string, string> = { FULL_NAME: 'Name', FIRST_NAME: 'Vorname', LAST_NAME: 'Nachname', EMAIL: 'E-Mail', PHONE: 'Telefon', CITY: 'Stadt', ZIP: 'PLZ', STREET_ADDRESS: 'Straße', COMPANY_NAME: 'Firma', JOB_TITLE: 'Beruf', STATE: 'Bundesland', COUNTRY: 'Land', DOB: 'Geburtstag', GENDER: 'Geschlecht' };
const STANDARD: [string, string][] = [['FULL_NAME', 'Vollständiger Name'], ['EMAIL', 'E-Mail'], ['PHONE', 'Telefon'], ['CITY', 'Stadt'], ['ZIP', 'PLZ'], ['COMPANY_NAME', 'Firma']];

export function LeadFormModal({ onClose, onCreated }: { onClose: () => void; onCreated: (f: any) => void }) {
  const tx = useT('ads');
  const [f, setF] = useState({ name: '', headline: '', description: '', privacy_url: '', thank_title: tx('Danke!'), thank_body: tx('Wir melden uns bei dir.'), thank_url: '' });
  const [std, setStd] = useState<string[]>(['FULL_NAME', 'EMAIL', 'PHONE']);
  const [custom, setCustom] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v });
  const go = async () => {
    setBusy(true);
    const r = await act(
      () =>
        api.post('/api/ads/leadforms', {
          name: f.name,
          headline: f.headline,
          description: f.description,
          questions: [...std, ...custom.filter(Boolean).map((label) => ({ type: 'CUSTOM', label }))],
          privacy_url: f.privacy_url,
          thank_you: { title: f.thank_title, body: f.thank_body, url: f.thank_url },
        }),
      tx('Sofortformular bei Meta angelegt'),
    );
    setBusy(false);
    if (r) onCreated(r);
  };
  return (
    <AdsModal
      title={tx("Neues Sofortformular")}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            {tx("Abbrechen")}</button>
          <button className="btn" disabled={busy || !f.name.trim() || !f.privacy_url.trim() || !std.length} onClick={go}>
            {busy ? tx('Legt an …') : tx('Bei Meta anlegen')}
          </button>
        </>
      }
    >
      <div className="grid2">
        <Field label={tx("Name des Formulars")} hint={tx("Nur intern sichtbar")}>
          <Input value={f.name} onChange={(v) => set('name', v)} placeholder={tx("Probestunde Herbst")} />
        </Field>
        <Field label={tx("Link zur Datenschutzerklärung (nötig)")} hint={tx("Beginnt mit https://")}>
          <Input value={f.privacy_url} onChange={(v) => set('privacy_url', v)} placeholder="https://" />
        </Field>
      </div>
      <h3>{tx("Fragen")}</h3>
      <div className="ads-langs">
        {STANDARD.map(([k, label]) => (
          <Check key={k} checked={std.includes(k)} onChange={(v) => setStd(v ? [...std, k] : std.filter((x) => x !== k))} label={tx(label)} />
        ))}
      </div>
      {/* Einfach-Modus: headline, short text, own questions and the thank-you page (good defaults) behind one toggle */}
      <MoreFields id="ads-leadform" values={[f.headline, f.description, custom, f.thank_title !== 'Danke!', f.thank_body !== 'Wir melden uns bei dir.', f.thank_url]}>
        <div className="grid2">
          <Field label={tx("Überschrift (optional)")}>
            <Input value={f.headline} onChange={(v) => set('headline', v)} maxLength={60} />
          </Field>
          <Field label={tx("Kurztext (optional)")}>
            <Input value={f.description} onChange={(v) => set('description', v)} />
          </Field>
        </div>
        <Field label={tx("Eigene Fragen")} hint={tx("Antworten landen als eigenes Feld am Kontakt und in der Notiz")}>
          <TagInput value={custom} onChange={setCustom} placeholder={tx("Frage + Enter, z. B. Welche Erfahrung hast du?")} />
        </Field>
        <h3>{tx("Danke-Seite")}</h3>
        <div className="grid2">
          <Field label={tx("Titel")}>
            <Input value={f.thank_title} onChange={(v) => set('thank_title', v)} maxLength={60} />
          </Field>
          <Field label={tx("Link (optional)")}>
            <Input value={f.thank_url} onChange={(v) => set('thank_url', v)} placeholder="https://" />
          </Field>
        </div>
        <Field label={tx("Text")}>
          <Textarea rows={2} value={f.thank_body} onChange={(v) => set('thank_body', v)} />
        </Field>
      </MoreFields>
    </AdsModal>
  );
}

export function AdsLeads() {
  const tx = useT('ads');
  const status = useLoad(() => api.get<any>('/api/ads/leads/status').catch(() => null), []);
  const forms = useLoad(() => api.get<any[]>('/api/ads/leadforms').catch(() => []), []);
  const leads = useLoad(() => api.get<any[]>('/api/ads/leads').catch(() => []), []);
  const [newForm, setNewForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tags, setTags] = useState<string[] | null>(null);
  const s = status.data;
  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    const r = await act(fn, ok);
    setBusy(false);
    status.reload();
    leads.reload();
    return r;
  };
  if (status.loading && !s) return <Spinner />;
  return (
    <>
      <div className="card" data-tour="ads-leads-enable">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0 }}>{tx("Leads aus Meta-Lead-Anzeigen")}</h2>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              {tx("Jede Antwort wird zum Kontakt (mit Tags, Antworten als Notiz, Kampagne als Quelle) und startet Automationen mit dem Auslöser „Neuer Lead aus Anzeige“.")}</p>
          </div>
          {s?.enabled ? <Badge tone="green">{tx("Import an")}</Badge> : <Badge>{tx("Import aus")}</Badge>}
        </div>
        {!s?.page ? (
          <p className="muted">
            {tx("Dafür braucht es eine verbundene Facebook-Seite – unter")}<Link to="ads/connections">{tx("Verbindungen")}</Link> {tx("mit der Option „Lead-Formulare“ verbinden und die Seite wählen.")}</p>
        ) : (
          <>
            <p className="small">
              {tx("Seite:")}<strong>{s.page.name || s.page.id}</strong>
              {!s.page_token && <span style={{ color: 'var(--red)' }}> {tx("· kein Seiten-Zugriff – neu verbinden mit „Lead-Formulare“")}</span>}
              {s.polled_at && <span className="muted"> {tx("· zuletzt abgeholt")}{dt(s.polled_at)}</span>}
            </p>
            <Field label={tx("Tags für neue Leads")} hint={tx("Lösen auch „Tag hinzugefügt“-Automationen aus")}>
              <TagInput value={tags ?? s.tags} onChange={setTags} placeholder={tx("Tag + Enter")} />
            </Field>
            <div className="actions">
              {!s.enabled ? (
                <button className="btn" disabled={busy || !s.page_token} onClick={() => run(async () => { const r = await api.post('/api/ads/leads/enable', { tags: tags ?? s.tags }); if (r.warning) await act(() => Promise.reject(new Error(r.warning))); return r; }, tx('Lead-Import ist an'))}>
                  {tx("Lead-Import einschalten")}</button>
              ) : (
                <>
                  <button className="btn secondary" disabled={busy || !tags} onClick={() => run(() => api.put('/api/ads/leads/settings', { tags }), 'Gespeichert')}>
                    {tx("Tags speichern")}</button>
                  <button className="btn secondary" disabled={busy} onClick={() => run(() => api.post('/api/ads/leads/poll', {}), 'Abgeholt')}>
                    <Icon name="refresh" /> {tx("Jetzt abholen")}</button>
                  <button className="btn ghost" disabled={busy} onClick={() => confirmAsk(tx('Lead-Import ausschalten?')) && run(() => api.post('/api/ads/leads/disable', {}), 'Ausgeschaltet')}>
                    {tx("Ausschalten")}</button>
                </>
              )}
            </div>
            <details className="ads-more">
              <summary>{tx("Webhook bei Meta einrichten (einmal pro Meta-App)")}</summary>
              <p className="small">
                {tx("Meta-App → Webhooks → Objekt")}<em>{tx("Page")}</em> {tx("→ Callback-URL")}<code>{s.webhook_url}</code>{tx(", Verifizierungs-Token")}<code>{s.verify_token}</code>{tx(", Feld")}<code>leadgen</code> {tx("abonnieren. Ohne Webhook holt HyperLevel die Leads alle 10 Minuten ab. Details in docs/ads-manager.md.")}</p>
            </details>
          </>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>{tx("Sofortformulare")}</h2>
          <button className="btn" disabled={!s?.page_token} onClick={() => setNewForm(true)}>
            {tx("+ Formular")}</button>
        </div>
        {(forms.data ?? []).length === 0 ? (
          <p className="muted">{tx("Noch keine Formulare von HyperLevel. Lege eines an und wähle es in der Kampagne.")}</p>
        ) : (
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table className="t">
              <thead>
                <tr>
                  <th>{tx("Formular")}</th>
                  <th>{tx("Fragen")}</th>
                  <th>{tx("Angelegt")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {forms.data!.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <strong>{f.name}</strong>
                    </td>
                    <td className="muted">{(f.spec?.questions ?? []).map((q: any) => (typeof q === 'string' ? QUESTION_LABEL[q] ?? q : q.label)).join(', ')}</td>
                    <td className="muted">{dt(f.created_at)}</td>
                    <td className="ads-actions">
                      <button className="btn small ghost" onClick={async () => confirmAsk(tx("Formular „{v0}“ archivieren?", { v0: (f.name) })) && (await act(() => api.del(`/api/ads/leadforms/${f.id}`), tx('Archiviert')), forms.reload())}>
                        {tx("Archivieren")}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {(leads.data ?? []).length > 0 && (
        <div className="card">
          <h2>{tx("Zuletzt importierte Leads")}</h2>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>{tx("Zeit")}</th>
                  <th>{tx("Kontakt")}</th>
                  <th>{tx("Kampagne")}</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {leads.data!.slice(0, 20).map((l) => (
                  <tr key={l.leadgen_id}>
                    <td className="muted">{dt(l.created_at)}</td>
                    <td>{l.contact_id ? <Link to={`contacts/${l.contact_id}`}>{[l.first_name, l.last_name].filter(Boolean).join(' ') || l.email || tx('Kontakt')}</Link> : '–'}</td>
                    <td className="muted">{l.campaign_name || '–'}</td>
                    <td>
                      <Badge tone={l.status === 'imported' ? 'green' : l.status === 'failed' ? 'red' : 'gray'}>{l.status === 'imported' ? 'importiert' : l.status === 'failed' ? tx('Fehler') : tx('übersprungen')}</Badge>
                      {l.error && <span className="muted small"> {l.error}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {newForm && <LeadFormModal onClose={() => setNewForm(false)} onCreated={() => (setNewForm(false), forms.reload())} />}
      <GoogleLeadsCard />
    </>
  );
}
