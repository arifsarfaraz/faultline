import {
  actionsFor,
  type IncidentAction,
  type IncidentRecord,
} from '@rayfin-app/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import {
  useEntries,
  useOpenIncident,
  useRefresh,
  useUpdateIncident,
} from '@/backend/queries';
import { entryWords } from '@/model/words';
import { ago, dateTime } from '@/ui/format';

import { useNow } from '@/ui/use-now';

import './incident.css';

const STATUS: Record<IncidentRecord['status'], string> = {
  open: 'Open. Nobody has contacted the site yet.',
  contacted: 'Contacted. Waiting for the site’s answer.',
  confirmed: 'Confirmed by the site.',
  closed: 'Closed.',
};

interface OpenProps {
  hazardKey: string;
  siteCode: string;
  isDrill: boolean;
  /** One was run and closed before. */
  isAgain: boolean;
}

/** Starts the record of who is handling this. */
export function OpenIncident({
  hazardKey,
  siteCode,
  isDrill,
  isAgain,
}: OpenProps) {
  const open = useOpenIncident();
  const problem = open.isError
    ? 'The incident was not opened. Check your connection and try again.'
    : open.data?.ok === false
      ? open.data.message
      : null;
  const label = isAgain
    ? 'Run the drill again'
    : isDrill
      ? 'Open as a drill'
      : 'Open incident';
  return (
    <section className="panel-part incident">
      <button
        type="button"
        className="button is-primary"
        disabled={open.isPending}
        onClick={() => open.mutate({ hazardKey, siteCode, isDrill })}
      >
        {open.isPending ? 'Opening' : label}
      </button>
      <p className="quiet">
        {isDrill
          ? 'Practise the response. Drills are kept apart from live incidents.'
          : 'Colleagues will see that you are handling it.'}
      </p>
      {problem && <p className="problem">{problem}</p>}
    </section>
  );
}

const LABELS: Record<IncidentAction, string> = {
  contact: 'Site contacted',
  confirm: 'Enter the site’s answer',
  note: 'Add a note',
  assign: 'Take over',
  close: 'Close',
  reopen: 'Reopen',
};

/** What normally comes next. */
const NEXT: Partial<Record<IncidentRecord['status'], IncidentAction>> = {
  open: 'contact',
  contacted: 'confirm',
};

function labelFor(action: IncidentAction, incident: IncidentRecord): string {
  if (action === 'contact' && incident.status !== 'open') return 'Log another call';
  if (action === 'confirm' && incident.daysConfirmed != null) {
    return 'Change the answer';
  }
  return LABELS[action];
}

/** Where an incident stands, what can happen next, and what happened so far. */
export function IncidentCard({ incident }: { incident: IncidentRecord }) {
  const me = useRefresh().data?.me;
  const update = useUpdateIncident();
  const now = useNow();
  const { data: entries = [], isError } = useEntries(incident);
  const [doing, setDoing] = useState<IncidentAction | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const isMine =
    me !== undefined && me.profileId === incident.ownerProfileId?.toLowerCase();

  const send = (action: IncidentAction, note: string, days: number | null) =>
    update.mutate(
      {
        entryId: crypto.randomUUID(),
        incidentId: incident.id,
        version: incident.version,
        action,
        note: note.trim() || null,
        days,
      },
      {
        onSuccess: (result) => {
          if (!result.ok) return;
          setDoing(null);
          // The form is gone, so the keyboard needs somewhere to go on from.
          status.current?.focus();
        },
      }
    );

  const start = (action: IncidentAction) => {
    update.reset();
    if (action === 'assign' || action === 'reopen') send(action, '', null);
    else setDoing(doing === action ? null : action);
  };

  const problem = update.isError
    ? 'That was not saved. Check your connection and try again.'
    : update.data?.ok === false
      ? update.data.message
      : null;

  return (
    <section className="panel-part incident" aria-label="Incident">
      <h2>
        {incident.isDrill ? 'Drill' : 'Incident'}
        <span className="incident-owner">
          {incident.status === 'closed'
            ? `${isMine ? 'You' : (incident.ownerName ?? 'Nobody')} handled it`
            : `${isMine ? 'You are' : `${incident.ownerName ?? 'Nobody'} is`} handling it`}
        </span>
      </h2>
      <p ref={status} tabIndex={-1} aria-live="polite">
        {STATUS[incident.status]}
      </p>
      <div className="incident-actions">
        {actionsFor(incident.status)
          .filter((action) => !(action === 'assign' && isMine))
          .map((action) => (
            <button
              key={action}
              type="button"
              className={
                !doing && action === NEXT[incident.status]
                  ? 'button is-primary'
                  : 'button'
              }
              aria-expanded={doing === action ? true : undefined}
              disabled={update.isPending}
              onClick={() => start(action)}
            >
              {labelFor(action, incident)}
            </button>
          ))}
      </div>
      {doing && (
        <StepForm
          key={doing}
          action={doing}
          dayZero={
            incident.hazardKind === 'quake' ? 'the earthquake' : 'the day it stopped'
          }
          needsReason={doing === 'close' && incident.status === 'open'}
          isBusy={update.isPending}
          onSend={(note, days) => send(doing, note, days)}
          onCancel={() => setDoing(null)}
        />
      )}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <ol className="entries">
        {[...entries].reverse().map((entry) => (
          <li key={entry.id}>
            <p>
              <b>{entry.actorName}</b> {entryWords(entry)}
            </p>
            {entry.body && <blockquote>{entry.body}</blockquote>}
            <time dateTime={entry.at.toISOString()} title={dateTime(entry.at)}>
              {ago(entry.at, now)}
            </time>
          </li>
        ))}
      </ol>
      {isError && <p className="problem">The history could not be read.</p>}
    </section>
  );
}

/** Nothing is recorded until this is sent, so its button never repeats the first. */
function StepForm({
  action,
  dayZero,
  needsReason,
  isBusy,
  onSend,
  onCancel,
}: {
  action: IncidentAction;
  dayZero: string;
  needsReason: boolean;
  isBusy: boolean;
  onSend: (note: string, days: number | null) => void;
  onCancel: () => void;
}) {
  const [note, setNote] = useState('');
  const [daysText, setDaysText] = useState('');
  const isConfirm = action === 'confirm';
  const form = useRef<HTMLFormElement>(null);
  // Its button can open below the edge of the panel.
  useEffect(() => {
    form.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSend(note, isConfirm ? Number(daysText) : null);
  };
  const prompt = needsReason
    ? 'Why can this close without contacting the site?'
    : action === 'note'
      ? 'Note'
      : action === 'contact'
        ? 'Who did you reach, and how? (optional)'
        : 'Note (optional)';
  return (
    <form ref={form} className="step-form" onSubmit={submit}>
      {isConfirm && (
        <label className="field is-short">
          <span>Days until full output, counted from {dayZero}</span>
          <input
            type="number"
            required
            min={0}
            max={3650}
            step={1}
            inputMode="numeric"
            autoFocus
            value={daysText}
            onChange={(event) => setDaysText(event.target.value)}
          />
        </label>
      )}
      <label className="field">
        <span>{prompt}</span>
        <textarea
          maxLength={1000}
          required={needsReason || action === 'note'}
          autoFocus={!isConfirm}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      <div className="incident-actions">
        <button type="submit" className="button is-primary" disabled={isBusy}>
          {isBusy
            ? 'Saving'
            : action === 'close'
              ? 'Close the incident'
              : 'Save to the log'}
        </button>
        <button type="button" className="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
