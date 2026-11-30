import { useT } from '../i18n';
import { Icon, type IconName } from '../icons';
import { api } from '../api';
import { Link, useLoad } from '../ui';
import { Mini } from './Mini';
import type { TemplateItem } from './types';
import './boards.css';

/** A shelf for the Marktplatz page: board templates other sub-accounts published (config only – installing asks what a template reads and shows). */
export function BoardShelf() {
  const t = useT('boards');
  const { data } = useLoad(() => api.get<{ marketplace: TemplateItem[] }>('/api/board-templates').catch(() => ({ marketplace: [] as TemplateItem[] })), []);
  const list = data?.marketplace ?? [];
  if (!list.length) return null;
  return (
    <section className="bd-shelf" aria-label={t('Board-Vorlagen')} data-tour="mk-board-shelf">
      <header>
        <h3>
          <Icon name="boards" size={16} /> {t('Board-Vorlagen')} <span className="bd-badge">{list.length}</span>
        </h3>
        <Link to="boards/vorlagen" className="btn ghost small">
          {t('Alle ansehen')}
        </Link>
      </header>
      <div className="bd-shelf-row">
        {list.slice(0, 4).map((row) => (
          <Link key={row.id} to="boards/vorlagen" className="bd-shelf-card">
            <Mini cells={row.preview} accent={row.accent} />
            <b>
              <Icon name={(row.icon || 'boards') as IconName} size={14} /> {row.name}
            </b>
            <span className="muted small">
              {row.widgets} {t('Widgets · von')} {row.author || 'unbekannt'} · {row.installs}{t('× installiert')}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
