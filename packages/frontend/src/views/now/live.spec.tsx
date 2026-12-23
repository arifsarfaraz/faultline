import { actionWindow, impactOn, type FeedReport } from '@rayfin-app/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { demoBackend } from '@/backend/demo-backend';
import { details, incidentCard, nearKumamoto, net, quake, visit } from '@/test/visit';

/** A promise, and the way to keep it. */
function later() {
  let keep = () => {};
  const promise = new Promise<void>((resolve) => (keep = resolve));
  return { promise, keep };
}

describe('the live picture', () => {
  it('lists every site an earthquake touches, the costliest first', async () => {
    visit('#/now', demoBackend({ hazards: [quake()] }));
    expect(
      await screen.findByRole('heading', { name: /sites touched/ })
    ).toBeVisible();
    const panel = screen.getByRole('complementary', { name: 'Details' });
    const [first] = within(panel).getAllByRole('button');
    expect(first).toHaveTextContent('Hsinchu sensor fab');
    expect(first).toHaveTextContent(/\$[\d.]+[MK]/);
  });

  it('gives no figure for an earthquake too large for the equation', async () => {
    visit('#/now', demoBackend({ hazards: [quake({ magnitude: 8.6 })] }));
    expect(
      await screen.findByText(/without an estimate\. This earthquake is larger/)
    ).toBeVisible();
    expect(screen.queryByText(/lost profit/)).toBeNull();
  });

  it('shows a touched site with its own figure when the link comes first', async () => {
    const real = demoBackend({ hazards: [quake()] });
    const { days } = impactOn(net.site.get('HSZ')!, quake())!;
    visit('#/now?site=HSZ', {
      ...real,
      // The page is there before the events are.
      hazards: () =>
        new Promise((resolve) => setTimeout(() => resolve(real.hazards()), 120)),
    });
    expect(await screen.findByText(/No known event is near it now/)).toBeVisible();
    expect(
      await screen.findByRole('link', { name: /Magnitude 7\.0, 9 km S of Hsinchu/ })
    ).toBeVisible();
    expect(screen.getByRole('slider', { name: 'Days down' })).toHaveValue(
      String(days!.likely)
    );
  });

  it('says so when incidents cannot be read, instead of an all-clear', async () => {
    visit('#/now', {
      ...demoBackend({ hazards: [] }),
      incidents: () => Promise.reject(new Error('HTTP Error 502')),
    });
    expect(
      await screen.findByText(/Incidents could not be read/, undefined, { timeout: 6000 })
    ).toBeVisible();
    expect(screen.queryByText('Nothing has touched your sites')).toBeNull();
  });

  it('keeps what it has when reading it again fails', async () => {
    const real = demoBackend({ hazards: [quake()] });
    const feeds = later();
    let reads = 0;
    visit('#/now', {
      ...real,
      hazards: () =>
        reads++ === 0 ? real.hazards() : Promise.reject(new Error('HTTP Error 502')),
      refresh: (name) => feeds.promise.then(() => real.refresh(name)),
    });
    expect(await screen.findByRole('heading', { name: /sites touched/ })).toBeVisible();
    // The answer from the feeds makes it read again. Three tries take 2.1 seconds.
    feeds.keep();
    await waitFor(() => expect(reads).toBe(4), { timeout: 6000 });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.getByRole('heading', { name: /sites touched/ })).toBeVisible();
  });

  it('stops announcing a loss once the incident is closed', async () => {
    const backend = demoBackend({ hazards: [nearKumamoto()] });
    const opened = await backend.openIncident('usgs:test', 'KMJ', false);
    if (!opened.ok) throw new Error(opened.message);
    await backend.updateIncident({
      entryId: crypto.randomUUID(),
      incidentId: opened.incidentId,
      version: 1,
      action: 'close',
      note: 'Shut for the holidays.',
      days: null,
    });
    const { user } = visit('#/now', backend);
    expect(
      await screen.findByRole('heading', { name: 'Every touched site is dealt with' })
    ).toBeVisible();
    await user.click(
      within(await details()).getByRole('button', { name: /Kumamoto chip plant.*Closed/ })
    );
    expect(await within(await details()).findByText('Closed')).toBeVisible();
    expect(screen.queryByText(/lost profit/)).toBeNull();
    expect(screen.queryByText(/Decide/)).toBeNull();
  });

  it('dates the last day to decide by the day it names', async () => {
    // An hour before midnight, so a part of a day would tip the date over.
    const struck = new Date(Date.now() - 86_400_000);
    struck.setHours(23, 0, 0, 0);
    const event = nearKumamoto({ startedAt: struck.toISOString() });
    const { days } = impactOn(net.site.get('KMJ')!, event)!;
    const { decideByDay } = actionWindow(net, [{ site: 'KMJ', days: days!.likely }])!;
    expect(decideByDay % 1).toBeGreaterThan(0.05);
    const at = new Date(struck.getTime() + Math.floor(decideByDay) * 86_400_000);
    const day = at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    visit('#/now', demoBackend({ hazards: [event] }));
    expect(
      await screen.findByText(`Decide by day ${Math.floor(decideByDay)} (${day}).`)
    ).toBeVisible();
  });

  describe('in a storm', () => {
    const storm = quake({
      key: 'gdacs:TC:1',
      kind: 'cyclone',
      title: 'Cyclone Test',
      magnitude: null,
      startedAt: new Date(Date.now() - 12 * 86_400_000).toISOString(),
      matches: { KMJ: 90 },
    });

    it('counts from the day the site stopped, not from where the storm began', async () => {
      const { user } = visit('#/now', demoBackend({ hazards: [storm] }));
      expect(await screen.findByText(/so far or as forecast/)).toBeVisible();
      await user.click(screen.getByRole('button', { name: 'Open incident' }));
      const card = await incidentCard();
      await user.click(within(card).getByRole('button', { name: /site’s answer/ }));
      await user.type(
        within(card).getByLabelText(/counted from the day it stopped/),
        '72'
      );
      await user.click(within(card).getByRole('button', { name: 'Save to the log' }));
      // A day without a date: the app does not know when the site stopped.
      expect(await screen.findByText(/^Decide by day \d+\.$/)).toBeVisible();
      expect(screen.queryByText('today')).toBeNull();
    });

    it('does not call it clear when the area could not be read', async () => {
      visit('#/now', demoBackend({ hazards: [{ ...storm, matches: null }] }));
      expect(
        await screen.findByText(/area of Cyclone Test could not be read/)
      ).toBeVisible();
      expect(screen.queryByText('Nothing has touched your sites')).toBeNull();
    });
  });

  it('says so when a link names an event it does not know', async () => {
    visit('#/now?event=usgs%3Anope');
    expect(await screen.findByText(/event this app does not know/)).toBeVisible();
  });

  it('is calm when nothing is near', async () => {
    visit('#/now', demoBackend({ hazards: [quake({ lat: -20, lon: 160 })] }));
    expect(
      await screen.findByRole('heading', { name: 'Nothing has touched your sites' })
    ).toBeVisible();
  });

  it('reads the events again once when the feeds brought something new', async () => {
    const real = demoBackend({ hazards: [quake()] });
    const feeds = later();
    let reads = 0;
    visit('#/now', {
      ...real,
      hazards: () => {
        reads += 1;
        return real.hazards();
      },
      refresh: (name) => feeds.promise.then(() => real.refresh(name)),
    });
    expect(await screen.findByRole('heading', { name: /sites touched/ })).toBeVisible();
    expect(reads).toBe(1);
    feeds.keep();
    expect(await screen.findByText(/^Checked/)).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(reads).toBe(2);
  });

  it('reads them again even when the first read is still on its way', async () => {
    const real = demoBackend({ hazards: [quake()] });
    const feeds = later();
    let reads = 0;
    visit('#/now', {
      ...real,
      hazards: async () => {
        reads += 1;
        if (reads > 1) return real.hazards();
        // It leaves before the server stores the earthquake, and arrives after.
        feeds.keep();
        await screen.findByText(/^Checked/);
        return [];
      },
      refresh: (name) => feeds.promise.then(() => real.refresh(name)),
    });
    expect(await screen.findByRole('heading', { name: /sites touched/ })).toBeVisible();
    expect(reads).toBe(2);
  });

  describe('when a feed is not answering', () => {
    const far = quake({ lat: -20, lon: 160 });
    const at = new Date().toISOString();
    const feeds = (silent: string) => async (): Promise<FeedReport[]> =>
      ['gdacs', 'usgs'].map((source) => ({
        source,
        status: source === silent ? 'failed' : 'ok',
        checkedAt: at,
        succeededAt: source === silent ? null : at,
        itemCount: 1,
        message: null,
      }));

    it.each([
      ['usgs', 'USGS', 'earthquake'],
      ['gdacs', 'GDACS', 'storm, flood or volcano'],
    ])('does not call it clear without %s', async (source, name, missing) => {
      visit('#/now', demoBackend({ hazards: [far], feeds: feeds(source) }));
      expect(await screen.findByText(`${name} not answering`)).toBeVisible();
      expect(
        await screen.findByText(
          `${name} is not answering, so a new ${missing} would be missing here.`
        )
      ).toBeVisible();
      expect(
        screen.getByRole('heading', { name: 'No known event has touched your sites' })
      ).toBeVisible();
      expect(screen.queryByText('Nothing has touched your sites')).toBeNull();
    });

    it('does not call it clear when the feeds could not be checked', async () => {
      visit('#/now', {
        ...demoBackend({ hazards: [far] }),
        refresh: () => Promise.reject(new Error('HTTP Error 502')),
      });
      expect(
        await screen.findByText(/^The feeds could not be checked/, undefined, { timeout: 6000 })
      ).toBeVisible();
      expect(screen.queryByText('Nothing has touched your sites')).toBeNull();
    });

    it('leaves a replay alone, which needs no feed', async () => {
      visit('#/now?event=usgs%3Aus20005iis', demoBackend({ feeds: feeds('usgs') }));
      expect(await screen.findByText('USGS not answering')).toBeVisible();
      expect(await screen.findByText('$9.8M lost profit')).toBeVisible();
      expect(screen.queryByText(/would be missing here/)).toBeNull();
    });
  });

  it('does not call it clear before any earthquake was read', async () => {
    visit('#/now', demoBackend({ hazards: [] }));
    expect(
      await screen.findByRole('heading', { name: 'No known event has touched your sites' })
    ).toBeVisible();
    expect(screen.getByText('No earthquake data has been read yet.')).toBeVisible();
  });
});
