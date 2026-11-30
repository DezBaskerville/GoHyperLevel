import { useT } from '../i18n';
import { useState } from 'react';
import { Icon } from '../icons';
import { api, dt } from '../api';
import { act, Badge, confirmAsk, Copy, Empty, Field, Input, Link, Modal, navigate, PageHead, pressable, Spinner, useLoad } from '../ui';
import { WebinarEditor } from './WebinarEditor';
import { fmtSession } from './WebinarKit';
import './webinar.css';

/**
 * Webinare: automated webinars – the video plays at the appointment, for everybody who registered. List here, the editor in
 * WebinarEditor.tsx (tabs Grunddaten, Termine, Anmeldung, Raum & Angebot, Erinnerungen, Auswertung). Docs: docs/webinars.md.
 */

function NewWebinar({ onClose }: { onClose: () => void }) {
  const tx = useT('webinars');
  const [title, setTitle] = useState('');
  const [presenter, setPresenter] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    const w = await act(() => api.post('/api/webinars', { title, presenter_name: presenter }), tx('Webinar angelegt'));
    setBusy(false);
    if (w) {
      onClose();
      navigate(`webinars/${w.id}`);
    }
  };
  return (
    <Modal
      title={tx("Neues Webinar")}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            {tx("Abbrechen")}</button>
          <button className="btn" disabled={!title.trim() || busy} onClick={create}>
            {tx("Anlegen")}</button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() && !busy) void create();
        }}
      >
        <Field label={tx("Titel *")} hint={tx("Video, Termine und Texte richtest du danach im Editor ein. Ein neues Webinar ist erst ein Entwurf – niemand sieht es.")}>
          <Input value={title} onChange={setTitle} autoFocus maxLength={160} placeholder={tx("Mehr Kunden mit automatisierten Webinaren")} data-tour="webinar-new-title" />
        </Field>
        <Field label={tx("Vortragende:r (optional)")}>
          <Input value={presenter} onChange={setPresenter} placeholder={tx("Erika Muster")} />
        </Field>
      </form>
    </Modal>
  );
}

export function Webinars({ id, tab }: { id?: string; tab?: string }) {
  if (id) return <WebinarEditor id={id} tab={tab} />;
  return <WebinarList />;
}

function WebinarList() {
  const tx = useT('webinars');
  const { data, loading, error, reload } = useLoad(() => api.get<any[]>('/api/webinars'), []);
  const [creating, setCreating] = useState(false);
  const duplicate = async (w: any) => {
    const r = await act(() => api.post(`/api/webinars/${w.id}/duplicate`), tx('Kopie angelegt (als Entwurf)'));
    if (r) navigate(`webinars/${r.id}`);
  };
  const remove = async (w: any) => {
    if (!confirmAsk(tx("„{v0}“ mit allen Anmeldungen und Auswertungen löschen?", { v0: (w.title) }))) return;
    if (await act(() => api.del(`/api/webinars/${w.id}`), tx('Gelöscht'))) reload();
  };
  return (
    <>
      <PageHead title={tx("Webinare")} sub={tx("Das Video läuft zum Termin – für alle Angemeldeten zur gleichen Zeit. Mit Anmeldeseite, Erinnerungen, Fragen, Umfragen und Angebot.")}>
        <button className="btn" data-tour="webinars-new" onClick={() => setCreating(true)}>
          <Icon name="webinar" /> {tx("Neues Webinar")}</button>
      </PageHead>
      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <Empty>{error}</Empty>
      ) : !data?.length ? (
        <Empty
          tour="webinars-empty"
          action={
            <button className="btn" onClick={() => setCreating(true)}>
              {tx("Erstes Webinar anlegen")}</button>
          }
        >
          {tx("Noch kein Webinar. Lade ein Video hoch, wähle Termine – und lass dich von der Seite anmelden.")}</Empty>
      ) : (
        <div className="table-wrap" data-tour="webinars-list">
          <table className="t">
            <thead>
              <tr>
                <th>{tx("Webinar")}</th>
                <th>Status</th>
                <th>{tx("Nächster Termin")}</th>
                <th className="num">{tx("Anmeldungen")}</th>
                <th className="num">{tx("Teilgenommen")}</th>
                <th>{tx("Geändert")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((w) => (
                <tr key={w.id} className="click" {...pressable(() => navigate(`webinars/${w.id}`))}>
                  <td>
                    <Link to={`webinars/${w.id}`}>
                      <b>{w.title}</b>
                    </Link>
                    <div className="muted small">{w.presenter_name || '–'}</div>
                  </td>
                  <td>{w.status === 'published' ? <Badge tone="green">{tx("Veröffentlicht")}</Badge> : <Badge>{tx("Entwurf")}</Badge>}</td>
                  <td>{w.next_session ? fmtSession(w.next_session, '') : w.status === 'published' ? tx('Sofort / Just in time') : '–'}</td>
                  <td className="num">
                    {w.registrations}
                    {w.upcoming_registrations ? <span className="muted small"> ({w.upcoming_registrations} {tx("offen)")}</span> : null}
                  </td>
                  <td className="num">{w.attended}</td>
                  <td className="muted small">{dt(w.updated_at)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="actions">
                      {w.status === 'published' && <Copy text={w.url} label={tx("Link")} />}
                      <button className="btn small secondary" onClick={() => duplicate(w)}>
                        {tx("Kopieren")}</button>
                      <button className="icon-btn" aria-label={tx("{v0} löschen", { v0: (w.title) })} onClick={() => remove(w)}>
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {creating && <NewWebinar onClose={() => setCreating(false)} />}
    </>
  );
}
