import type { FeedReport } from '@rayfin-app/shared';
import { Moon, Sun, UserRound } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';

import { useRefresh, useSetMyName } from '@/backend/queries';
import { useConnection } from '@/backend/context';
import { useTheme } from '@/hooks/theme.context';
import { ago, plural } from '@/ui/format';
import { Popover } from '@/ui/Popover';
import { useNow } from '@/ui/use-now';

import { hrefTo, useRoute, type ViewName } from './router';

const LINKS: { view: ViewName; label: string }[] = [
  { view: 'now', label: 'Now' },
  { view: 'what-if', label: 'What if' },
  { view: 'weak-points', label: 'Weak points' },
  { view: 'log', label: 'Log' },
  { view: 'method', label: 'Method' },
];

export function Header() {
  const { view } = useRoute();
  const { isDark, toggleTheme } = useTheme();
  return (
    <header className="header">
      <SkipLink />
      <a href={hrefTo('now')} className="wordmark" aria-label="Faultline, home">
        <span>Fault</span>
        <span>line</span>
      </a>
      <nav aria-label="Main">
        {LINKS.map((link) => (
          <a
            key={link.view}
            href={hrefTo(link.view)}
            aria-current={link.view === view ? 'page' : undefined}
          >
            {link.label}
          </a>
        ))}
      </nav>
      <div className="header-tools">
        <Feeds />
        <WhoAmI />
        <button
          type="button"
          className="icon-button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Use the day chart' : 'Use the night chart'}
        >
          {isDark ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>
    </header>
  );
}

/** For the keyboard: past the menu, and past every mark on the chart. */
function SkipLink() {
  const skip = () => {
    const details = document.querySelector<HTMLElement>('.panel, .page');
    details?.setAttribute('tabindex', '-1');
    details?.focus();
  };
  return (
    <button type="button" className="skip-link" onClick={skip}>
      Skip to the details
    </button>
  );
}

const FEED_NAMES: Record<string, { name: string; what: string }> = {
  usgs: { name: 'USGS', what: 'earthquakes from the last 7 days' },
  gdacs: { name: 'GDACS', what: 'storms, floods and volcanoes' },
};

function Feeds() {
  const { data, isError, isPending } = useRefresh();
  const now = useNow();
  const feeds = data?.feeds ?? [];
  const failed = feeds.filter((feed) => feed.status === 'failed');
  const oldest = feeds
    .map((feed) => feed.succeededAt ?? feed.checkedAt)
    .sort()[0];
  const isBad = isError || failed.length > 0;
  const text = isPending
    ? 'Checking feeds'
    : isError
      ? 'Feeds not checked'
      : failed.length > 0
        ? `${failed.map((f) => FEED_NAMES[f.source]?.name ?? f.source).join(' and ')} not answering`
        : `Checked ${ago(oldest, now)}`;
  return (
    <Popover
      label={
        <span className={isBad ? 'feeds is-bad' : 'feeds'}>
          <i aria-hidden="true" />
          <span>{text}</span>
        </span>
      }
    >
      <h2>Live feeds</h2>
      {isError && (
        <p>
          The server could not be asked for new events. The ones shown were
          stored earlier.
        </p>
      )}
      <ul className="feed-list">
        {feeds.map((feed) => (
          <FeedLine key={feed.source} feed={feed} />
        ))}
      </ul>
      <p className="quiet">
        Checked when someone opens the app, at most every 10 minutes.
      </p>
    </Popover>
  );
}

function FeedLine({ feed }: { feed: FeedReport }) {
  const now = useNow();
  const known = FEED_NAMES[feed.source];
  return (
    <li>
      <strong>{known?.name ?? feed.source}</strong>
      <span>
        {feed.status === 'ok'
          ? `${plural(feed.itemCount, 'event')}: ${known?.what ?? 'hazards'}. Checked ${ago(feed.checkedAt, now)}.`
          : `${feed.message ?? 'Not answering.'} ${
              feed.succeededAt
                ? `Showing events from ${ago(feed.succeededAt, now)}.`
                : 'Nothing has been read yet.'
            }`}
        {feed.status === 'ok' && feed.message ? ` ${feed.message}` : null}
      </span>
    </li>
  );
}

function WhoAmI() {
  const { data } = useRefresh();
  const { backend } = useConnection();
  const name = data?.me.displayName;
  return (
    <Popover
      label={
        <>
          <UserRound size={16} aria-hidden="true" />
          <span className="who">{name ?? 'You'}</span>
        </>
      }
    >
      {name ? <NameForm key={name} name={name} /> : <p>Signing you in…</p>}
      {backend.isDemo && (
        <p className="quiet">In this demo, your name is gone after a reload.</p>
      )}
    </Popover>
  );
}

function NameForm({ name }: { name: string }) {
  const [draft, setDraft] = useState(name);
  const rename = useSetMyName();
  const note = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    rename.mutate(draft);
  };
  const problem = rename.isError
    ? 'Your name was not saved. Try again.'
    : rename.data?.ok === false
      ? rename.data.message
      : null;
  return (
    <form onSubmit={submit} className="name-form">
      <label className="field">
        <span>Your name in the log</span>
        <input
          value={draft}
          maxLength={80}
          onChange={(event) => setDraft(event.target.value)}
          aria-describedby={note}
        />
      </label>
      <button
        type="submit"
        className="button is-primary"
        disabled={rename.isPending || draft.trim() === name || !draft.trim()}
      >
        {rename.isPending ? 'Saving' : 'Save name'}
      </button>
      {problem && <p className="problem">{problem}</p>}
      <p id={note} className="quiet">
        You choose this name. The log also keeps which account made each entry.
      </p>
    </form>
  );
}
