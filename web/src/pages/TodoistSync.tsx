import { useT } from '../i18n';
import { useState } from 'react';
import { ago, api, dt } from '../api';
import { Badge, Check, Copy, Field, Input, Select, Spinner, act, confirmAsk, useLoad } from '../ui';
import { SignupLink } from '../referrals';

const MODES: Record<string, [string, string][]> = {
  sections: [
    ['auto', 'Eigener Abschnitt (automatisch)'],
    ['existing', 'Vorhandener Abschnitt …'],
    ['off', 'Nicht abgleichen'],
  ],
  projects: [
    ['auto', 'Eigenes Projekt (automatisch)'],
    ['existing', 'Vorhandenes Projekt …'],
    ['off', 'Nicht abgleichen'],
  ],
};
const COUNT_LABELS: [string, string][] = [
  ['created', 'neu in Todoist'],
  ['pushed', 'geändert in Todoist'],
  ['deleted', 'gelöscht in Todoist'],
  ['imported', 'aus Todoist übernommen'],
  ['pulled', 'aus Todoist geändert'],
  ['closed_here', 'hier erledigt'],
  ['conflicts', 'Konflikte'],
  ['errors', 'Fehler'],
];
const LEVEL_TONE: Record<string, 'gray' | 'yellow' | 'red' | 'purple'> = { info: 'gray', warn: 'yellow', error: 'red', conflict: 'purple' };
const LEVEL_LABEL: Record<string, string> = { info: 'Info', warn: 'Hinweis', error: 'Fehler', conflict: 'Konflikt' };
const LOAD = '__load';

type Pick = { id: string; name: string; inbox?: boolean };

/** Agency → Integrationen: two-way task sync with the owner's personal Todoist. */
export function TodoistSync() {
  const tx = useT('more');
  const s = useLoad(() => api.get<any>('/api/agency/todoist'), []);
  const [token, setToken] = useState('');
  const [parent, setParent] = useState<string | null>(null);
  const [secret, setSecret] = useState('');
  const [picking, setPicking] = useState<Record<string, boolean>>({});
  const [projects, setProjects] = useState<Pick[] | null>(null);
  const [sections, setSections] = useState<Pick[] | null>(null);
  const [busy, setBusy] = useState(false);
  if (!s.data) return <Spinner />;
  const v = s.data;
  const st = v.state ?? {};
  const bySections = v.layout === 'sections';
  const save = async (patch: any, ok = 'Gespeichert') => {
    const r = await act(() => api.patch('/api/agency/todoist', patch), ok);
    if (r) s.setData(r);
    return r;
  };
  const loadProjects = async () => {
    if (projects) return;
    const list = await act(() => api.get<Pick[]>('/api/agency/todoist/projects'));
    if (list) setProjects(list);
  };
  const loadSections = async () => {
    const list = await act(() => api.get<Pick[]>('/api/agency/todoist/sections'));
    if (list) setSections(list);
  };
  const setMode = async (loc: any, mode: string) => {
    if (mode === 'existing') {
      setPicking({ ...picking, [loc.id]: true });
      return bySections ? loadSections() : loadProjects();
    }
    setPicking({ ...picking, [loc.id]: false });
    const r = await act(() => api.put(`/api/agency/todoist/mapping/${loc.id}`, { mode }), tx('Gespeichert'));
    if (r) s.setData(r);
  };
  const pickExisting = async (loc: any, id: string) => {
    const p = (bySections ? sections : projects)?.find((x) => x.id === id);
    if (!p) return;
    const body = bySections ? { mode: 'existing', section_id: p.id, section_name: p.name } : { mode: 'existing', project_id: p.id, project_name: p.name };
    const r = await act(() => api.put(`/api/agency/todoist/mapping/${loc.id}`, body), tx('Zugeordnet'));
    if (r) (s.setData(r), setPicking({ ...picking, [loc.id]: false }));
  };
  const pickHome = async (id: string) => {
    if (id === LOAD) return loadProjects();
    const p = projects?.find((x) => x.id === id);
    if (await save(id && p ? { home_project_id: p.id, home_project_name: p.name } : { home_project_id: '' })) setSections(null);
  };
  const setEnabled = async (enabled: boolean) => {
    const toCreate = v.locations.filter((l: any) => l.mode === 'auto' && !l.project_id).length;
    if (enabled && !bySections && toCreate > 1 && !confirmAsk(tx("Das legt bis zu {v0} neue Projekte in Todoist an{v1}. Trotzdem einschalten?", { v0: (toCreate), v1: (v.account?.premium === false ? tx(' – im kostenlosen Plan sind nur 5 Projekte erlaubt') : '') }))) return;
    await save({ enabled });
  };
  const runNow = async (full: boolean) => {
    setBusy(true);
    const r = await act(() => api.post('/api/agency/todoist/sync', { full }), tx('Abgeglichen'));
    setBusy(false);
    s.reload();
    return r;
  };
  const counts = st.counts ? COUNT_LABELS.filter(([k]) => st.counts[k]).map(([k, l]) => `${st.counts[k]} ${l}`) : [];
  const homeOptions: [string, string][] = [
    ['', `Automatisch: „${v.parent_name || 'HyperLevel'}“`],
    ...(projects ?? (v.home.picked ? [{ id: v.home.id, name: v.home.name }] : [])).map((p: Pick) => [p.id, p.inbox ? `${p.name} (Eingang)` : p.name] as [string, string]),
    ...(projects ? [] : [[LOAD, tx('Vorhandenes Projekt wählen …')] as [string, string]]),
  ];
  const targetLabel = (l: any) => {
    if (l.mode === 'off') return '';
    if (bySections) return l.section_id ? `→ ${v.home.name} / ${l.section_name || l.section_id}` : l.mode === 'auto' ? tx("Abschnitt wird beim nächsten Abgleich angelegt (in „{v0}“)", { v0: (v.home.name) }) : '';
    return l.project_id ? `→ ${l.project_name || l.project_id}` : l.mode === 'auto' ? tx("Projekt wird beim nächsten Abgleich angelegt{v0}", { v0: (v.parent_name ? ` (unter „${v.parent_name}“)` : '') }) : '';
  };
  const pickList = bySections ? sections : projects;

  return (
    <div className="card todoist-card" data-tour="todoist">
      <h2>{tx("Todoist")}<SignupLink id="todoist" /></h2>
      <p className="muted small">
        {tx("Aufgaben in beide Richtungen mit deinem Todoist abgleichen: Titel, Beschreibung (mit Link zurück), Fälligkeit, Erledigt und Löschen. Standard: ein Projekt „HyperLevel“ mit einem Abschnitt je Sub-Account. Alle 3 Minuten Änderungen, einmal am Tag alles; was du hier änderst, geht nach wenigen Sekunden raus.")}</p>
      <div className="grid2">
        <Field label={tx("Persönlicher API-Token")} hint={tx("Todoist → Einstellungen → Integrationen → Entwickler → API-Token kopieren (bleibt verschlüsselt hier)")}>
          <Input type="password" value={token} onChange={setToken} placeholder={v.token_set ? tx("•••••••• {v0} (gespeichert)", { v0: (v.token_hint) }) : ''} autoComplete="off" />
        </Field>
        <div className="todoist-conn">
          {v.token_set && v.account ? (
            <>
              <Badge tone="green">verbunden</Badge> <strong>{v.account.name || v.account.email}</strong>
              {v.account.premium === false && <Badge>{tx("kostenloser Plan")}</Badge>}
              {v.account.email && v.account.name && <span className="muted small"> · {v.account.email}</span>}
            </>
          ) : (
            <Badge>{tx("nicht verbunden")}</Badge>
          )}
        </div>
      </div>
      <p className="actions">
        <button className="btn" disabled={!token.trim()} onClick={async () => (await save({ token }, 'Verbunden')) && setToken('')}>
          {tx("Speichern & testen")}</button>
        {v.token_set && (
          <button
            className="btn ghost"
            onClick={async () => {
              if (!confirmAsk(tx('Todoist trennen? Die Aufgaben bleiben in beiden Systemen, der Abgleich stoppt.'))) return;
              const r = await act(() => api.del('/api/agency/todoist'), tx('Getrennt'));
              if (r) s.setData(r);
            }}
          >
            {tx("Trennen")}</button>
        )}
      </p>

      {v.token_set && (
        <>
          <Check checked={v.enabled} onChange={setEnabled} label={tx("Abgleich aktiv")} />
          {!v.enabled && !bySections && <p className="muted small">{tx("Bei „Ein Projekt je Sub-Account“ startet der Abgleich erst, wenn du ihn einschaltest.")}</p>}
          <div className="grid2" style={{ marginTop: 10 }}>
            <Field
              label={tx("Aufbau in Todoist")}
              hint={
                bySections ? (
                  tx('Ein Projekt, darin ein Abschnitt je Sub-Account – passt auch in den kostenlosen Plan (max. 5 Projekte, 20 Abschnitte je Projekt).')
                ) : (
                  <span className={v.account?.premium === false ? 'todoist-err' : ''}>
                    {v.account?.premium === false ? tx('Kostenloser Plan: höchstens 5 Projekte – bei mehr Sub-Accounts „Ein Projekt mit Abschnitten“ nehmen.') : tx('Ein Projekt je Sub-Account unter einem übergeordneten Projekt.')}
                  </span>
                )
              }
            >
              <Select value={v.layout} onChange={(layout) => (setPicking({}), save({ layout }))} options={[['sections', tx('Ein Projekt mit Abschnitten (empfohlen)')], ['projects', tx('Ein Projekt je Sub-Account')]]} />
            </Field>
            {bySections ? (
              <Field label={tx("Todoist-Projekt")} hint={v.home.picked ? tx('Abschnitte werden in diesem Projekt angelegt') : v.home.id ? tx("Angelegt – die Abschnitte liegen in „{v0}“", { v0: (v.home.name) }) : tx('Wird beim ersten Abgleich angelegt (oder ein vorhandenes gleichen Namens genommen)')}>
                <Select value={v.home.picked ? v.home.id : ''} onChange={pickHome} options={homeOptions} />
              </Field>
            ) : (
              <Field label={tx("Übergeordnetes Projekt")} hint={tx("Automatische Projekte landen darunter; leer = oberste Ebene")}>
                <Input value={parent ?? v.parent_name} onChange={setParent} onBlur={async () => parent !== null && parent !== v.parent_name && (await save({ parent_name: parent })) && setParent(null)} placeholder="HyperLevel" />
              </Field>
            )}
            {bySections && !v.home.picked && (
              <Field label={tx("Projektname")} hint={v.home.id ? tx('Ein neuer Name benennt das Projekt in Todoist um') : undefined}>
                <Input value={parent ?? v.parent_name} onChange={setParent} onBlur={async () => parent !== null && parent !== v.parent_name && (await save({ parent_name: parent || 'HyperLevel' })) && setParent(null)} placeholder="HyperLevel" />
              </Field>
            )}
            {bySections && (
              <Field label={tx("Aufgaben ohne Abschnitt")} hint={tx("Neue Aufgaben im Projekt, die in keinem Abschnitt liegen")}>
                <Select value={v.unsectioned_location_id ?? ''} onChange={(id) => save({ unsectioned_location_id: id })} options={[['', tx('Ignorieren')], ...v.locations.map((l: any) => [l.id, `→ ${l.name}`] as [string, string])]} />
              </Field>
            )}
            <Field label={tx("Richtung")}>
              <Select value={v.direction} onChange={(direction) => save({ direction })} options={[['both', tx('Beide Richtungen')], ['push', tx('Nur HyperLevel → Todoist')]]} />
            </Field>
            <Field label={tx("Welche Aufgaben")} hint={tx("Bereits verknüpfte Aufgaben bleiben verknüpft")}>
              <Select value={v.scope} onChange={(scope) => save({ scope })} options={[['all', tx('Alle Aufgaben')], ['mine', tx('Nur mir zugewiesene')]]} />
            </Field>
            <Field label={tx("Sub-Accounts ohne eigene Einstellung")}>
              <Select value={v.default_mode} onChange={(default_mode) => save({ default_mode })} options={[['auto', bySections ? tx('Abschnitt automatisch anlegen') : tx('Projekt automatisch anlegen')], ['off', tx('Nicht abgleichen')]]} />
            </Field>
          </div>
          <Check checked={v.label} onChange={(label) => save({ label })} label={<>{tx("Label")}<code>ghp</code> {tx("an Aufgaben, die von hier kommen")}</>} />

          <h3 className="todoist-h">{bySections ? tx('Abschnitt je Sub-Account') : tx('Projekt je Sub-Account')}</h3>
          <div className="todoist-table">
            <table className="t">
              <thead>
                <tr>
                  <th>{tx("Sub-Account")}</th>
                  <th>{bySections ? tx('Abschnitt in Todoist') : tx('Projekt in Todoist')}</th>
                  <th>{tx("Verknüpft")}</th>
                </tr>
              </thead>
              <tbody>
                {v.locations.map((l: any) => (
                  <tr key={l.id}>
                    <td>
                      <strong>{l.name}</strong>
                    </td>
                    <td>
                      <div className="todoist-map">
                        <Select value={picking[l.id] ? 'existing' : l.mode} onChange={(m) => setMode(l, m)} options={(MODES[v.layout] ?? MODES.sections).map(([k, l]) => [k, tx(l)] as [string, string])} />
                        {picking[l.id] &&
                          (pickList ? (
                            <Select value="" placeholder={bySections ? tx('Abschnitt wählen …') : tx('Projekt wählen …')} onChange={(p) => pickExisting(l, p)} options={pickList.map((p) => [p.id, p.inbox ? `${p.name} (Eingang)` : p.name] as [string, string])} />
                          ) : (
                            <span className="muted small">{tx("wird geladen …")}</span>
                          ))}
                      </div>
                      {!picking[l.id] && targetLabel(l) && <div className="muted small">{targetLabel(l)}</div>}
                    </td>
                    <td>{l.linked ? <Badge tone="blue">{l.linked} {tx("verknüpft")}</Badge> : <span className="muted">–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {bySections && <p className="muted small">{tx("Wird eine Aufgabe in Todoist in einen anderen Abschnitt verschoben, bleibt sie hier im bisherigen Sub-Account.")}</p>}

          <h3 className="todoist-h">Status</h3>
          {st.limit_error && (
            <p className="todoist-limit small">
              <Badge tone="red">{tx("Limit")}</Badge> {st.limit_error}
            </p>
          )}
          <p className="small">
            {st.last_run ? (
              <>
                {st.last_error ? <Badge tone="red">{tx("Fehler")}</Badge> : <Badge tone="green">ok</Badge>} {tx("Letzter Abgleich")}{ago(st.last_run)}
                {st.last_full ? tx(" · komplett {v0}", { v0: (ago(st.last_full)) }) : ''}
                {' · '}
                {v.totals.linked} {tx("verknüpft")}{v.totals.pending ? tx(" · {v0} unterwegs", { v0: (v.totals.pending) }) : ''}
                {v.totals.failed ? tx(" · {v0} mit Fehlern", { v0: (v.totals.failed) }) : ''}
                {st.last_error && <span className="todoist-err"> · {st.last_error}</span>}
              </>
            ) : (
              <span className="muted">{tx("Noch nicht abgeglichen.")}</span>
            )}
          </p>
          {counts.length > 0 && !st.last_error && <p className="muted small">{tx("Letzter Lauf:")}{counts.join(', ')}</p>}
          <p className="actions">
            <button className="btn secondary" disabled={!v.enabled || busy} onClick={() => runNow(false)}>
              {busy ? tx('Gleiche ab …') : tx('Jetzt abgleichen')}
            </button>
            <button className="btn ghost" disabled={!v.enabled || busy} onClick={() => runNow(true)}>
              {tx("Komplett abgleichen")}</button>
          </p>
          <p className="muted small">
            {tx("In Todoist gelöschte Aufgaben werden hier nicht gelöscht, sondern als erledigt markiert und abgekoppelt. Haben sich beide Seiten geändert, gewinnt die spätere Änderung (steht im Protokoll).")}</p>

          <details className="todoist-details">
            <summary>{tx("Webhook (optional, für sofortige Übernahme aus Todoist)")}</summary>
            <p className="muted small">
              {tx("Ohne Webhook holt der Abgleich Änderungen alle 3 Minuten. Für sofortige Übernahme: in der Todoist App Console (Einstellungen → Integrationen → Entwickler → App Console) eine App anlegen, als Webhook-URL die Adresse unten eintragen, die Ereignisse")}<code>{tx("item:*")}</code> {tx("wählen und das Client Secret hier speichern.")}</p>
            <div className="grid2">
              <Field label={tx("Webhook-URL")}>
                <div className="actions">
                  <code className="todoist-url">{v.webhook_url}</code>
                  <Copy text={v.webhook_url} />
                </div>
              </Field>
              <Field label={tx("Client Secret")}>
                <Input type="password" value={secret} onChange={setSecret} placeholder={v.webhook_secret_set ? tx('•••••••• (gespeichert)') : ''} autoComplete="off" />
              </Field>
            </div>
            <p className="actions">
              <button className="btn secondary" disabled={!secret.trim()} onClick={async () => (await save({ webhook_secret: secret })) && setSecret('')}>
                {tx("Secret speichern")}</button>
              {v.webhook_secret_set && (
                <button className="btn ghost" onClick={() => save({ webhook_secret: '' }, 'Entfernt')}>
                  {tx("Webhook entfernen")}</button>
              )}
            </p>
          </details>

          <details className="todoist-details" open={v.log.some((e: any) => e.level === 'error' || e.level === 'conflict') || undefined}>
            <summary>{tx("Protokoll (")}{v.log.length})</summary>
            {v.log.length ? (
              <ul className="todoist-log">
                {v.log.map((e: any) => (
                  <li key={e.id}>
                    <Badge tone={LEVEL_TONE[e.level] ?? 'gray'}>{tx(LEVEL_LABEL[e.level] ?? e.level)}</Badge> <span className="muted small">{dt(e.at)}</span> {e.message}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">{tx("Noch keine Einträge.")}</p>
            )}
          </details>
        </>
      )}
    </div>
  );
}
