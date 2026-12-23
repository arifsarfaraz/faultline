import type { IncidentRecord } from '@rayfin-app/shared';

import { hrefTo, useRoute } from '@/app/router';
import { useIncidents, useRefresh } from '@/backend/queries';
import { hazardOf } from '@/model/situation';
import { eventName, lossOf } from '@/model/words';
import { ago } from '@/ui/format';
import { useNow } from '@/ui/use-now';

import { IncidentPanel } from './IncidentPanel';

import './log.css';

/** Every incident and drill, and what was done about each. */
export function LogView() {
  const { id } = useRoute();
  const { incidents, isPending, isError } = useIncidents();
  const isMissing = id !== null && incidents.every((i) => i.id !== id);
  const live = incidents.filter((i) => !i.isDrill);
  const drills = incidents.filter((i) => i.isDrill);
  const wanted = incidents.find((i) => i.id === id) ?? null;
  // There is room beside the list for one, so show the latest until asked.
  const shown = wanted ?? live[0] ?? drills[0] ?? null;

  if (!shown) {
    return (
      <main className="page">
        <div className="page-inner log-empty">
          <h1>Log</h1>
          {isPending ? (
            <p>Reading the log…</p>
          ) : isError ? (
            <p>The log could not be read. The app tries again by itself.</p>
          ) : (
            <>
              <p className="lead">
                Nothing has been recorded yet. When an event touches a site, open
                an incident there: who handles it, what the site answered and
                what it will cost are then kept here.
              </p>
              <a
                className="button is-primary"
                href={hrefTo('now', null, { event: 'usgs:us20005iis' })}
              >
                Practise with a real earthquake
              </a>
            </>
          )}
        </div>
      </main>
    );
  }
  return (
    <main className={id ? 'workspace log has-wanted' : 'workspace log'}>
      <div className="log-list">
        <h1>Log</h1>
        {isError && (
          <p className="problem">
            The log could not be read just now. This is what it said before.
          </p>
        )}
        <section>
          <h2>Incidents</h2>
          {live.length > 0 ? (
            <IncidentTable incidents={live} shown={isMissing ? null : shown} />
          ) : (
            <p className="log-none">
              None so far. No live event has needed one.
            </p>
          )}
        </section>
        {drills.length > 0 && (
          <section>
            <h2>Drills</h2>
            <IncidentTable incidents={drills} shown={isMissing ? null : shown} />
          </section>
        )}
      </div>
      <aside className="panel" aria-label="Incident details">
        {isMissing ? (
          <div className="panel-inner">
            <h1>This incident was not found</h1>
            <p>The link may be wrong, or it is older than the ones listed here.</p>
          </div>
        ) : (
          <IncidentPanel key={shown.id} incident={shown} />
        )}
      </aside>
    </main>
  );
}

const STATUS: Record<IncidentRecord['status'], string> = {
  open: 'Open',
  contacted: 'Site contacted',
  confirmed: 'Confirmed',
  closed: 'Closed',
};

function IncidentTable({
  incidents,
  shown,
}: {
  incidents: readonly IncidentRecord[];
  shown: IncidentRecord | null;
}) {
  const me = useRefresh().data?.me.profileId;
  const now = useNow();
  return (
    <table className="table log-table">
      <thead>
        <tr>
          <th scope="col">Site and event</th>
          <th scope="col">Status</th>
          <th scope="col">Handled by</th>
          <th scope="col">Last change</th>
          <th scope="col" className="is-money">
            Lost profit
          </th>
        </tr>
      </thead>
      <tbody>
        {incidents.map((incident) => (
          <tr
            key={incident.id}
            className={incident === shown ? 'is-shown' : undefined}
          >
            <th scope="row">
              <a
                href={hrefTo('log', incident.id)}
                aria-current={incident === shown ? 'true' : undefined}
              >
                {incident.siteName}
              </a>
              <span>{eventName(hazardOf(incident))}</span>
            </th>
            <td>{STATUS[incident.status]}</td>
            <td>
              {incident.ownerProfileId?.toLowerCase() === me
                ? 'You'
                : (incident.ownerName ?? 'Nobody')}
            </td>
            <td>{ago(incident.updatedAt, now)}</td>
            <td className="is-money">{lossOf(incident)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
