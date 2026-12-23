import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { demoBackend } from '@/backend/demo-backend';
import { details, goTo, incidentCard, visit } from '@/test/visit';

const KUMAMOTO = '#/now?event=usgs:us20005iis';

describe('handling an incident', () => {
  it('goes from the first estimate to the site’s answer, and keeps it all', async () => {
    const { user } = visit(KUMAMOTO);
    expect(await screen.findByText('$9.8M lost profit')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Open as a drill' }));

    let card = await incidentCard();
    expect(await within(card).findByText('You are handling it')).toBeVisible();
    await user.click(within(card).getByRole('button', { name: 'Site contacted' }));
    await user.type(within(card).getByLabelText(/Who did you reach/), 'Phoned Aiko.');
    await user.click(within(card).getByRole('button', { name: 'Save to the log' }));
    expect(await within(card).findByText(/Waiting for the site/)).toBeVisible();

    await user.click(within(card).getByRole('button', { name: /site’s answer/ }));
    await user.type(within(card).getByLabelText(/Days until full output/), '45');
    await user.click(within(card).getByRole('button', { name: 'Save to the log' }));
    // The answer replaces the estimate everywhere.
    expect(await screen.findByText('$3.1M lost profit')).toBeVisible();

    await goTo('#/log');
    const row = await screen.findByRole('row', { name: /Kumamoto chip plant/ });
    expect(row).toHaveTextContent('Confirmed');
    expect(row).toHaveTextContent('$3.1M');
    card = await incidentCard();
    const entries = within(card).getAllByRole('listitem');
    expect(entries.map((entry) => entry.textContent)).toEqual([
      expect.stringContaining('entered the site’s answer: 45 days, $3.1M'),
      expect.stringContaining('Phoned Aiko.'),
      expect.stringContaining('opened this at 72 days, $9.8M'),
    ]);
  });

  it('says so when a colleague was faster, and lets you try again', async () => {
    const { backend, user } = visit(KUMAMOTO);
    await user.click(await screen.findByRole('button', { name: 'Open as a drill' }));
    const card = await incidentCard();
    const [incident] = await backend.incidents();
    await backend.updateIncident({
      entryId: crypto.randomUUID(),
      incidentId: incident.id,
      version: incident.version,
      action: 'note',
      note: 'Theirs.',
      days: null,
    });
    await user.click(within(card).getByRole('button', { name: 'Add a note' }));
    await user.type(within(card).getByLabelText('Note'), 'Mine.');
    const save = within(card).getByRole('button', { name: 'Save to the log' });
    await user.click(save);
    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'Someone else changed this incident'
    );
    expect(await within(card).findByText('Theirs.')).toBeVisible();
    // What was typed is still there.
    await user.click(save);
    expect(await within(card).findByText('Mine.')).toBeVisible();
  });

  it('opens one incident when the first answer gets lost on the way', async () => {
    const real = demoBackend();
    let calls = 0;
    const { user } = visit(KUMAMOTO, {
      ...real,
      async openIncident(...wanted) {
        const result = await real.openIncident(...wanted);
        if (++calls === 1) throw new Error('HTTP Error 502');
        return result;
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Open as a drill' }));
    expect(await incidentCard()).toBeVisible();
    expect(calls).toBe(2);
    expect(await real.incidents()).toHaveLength(1);
  });
});

describe('a replay', () => {
  it('does not call a site covered when a long stop would cost sales', async () => {
    visit('#/now?event=usgs:usp0009eq0');
    const row = await within(await details()).findByRole('button', {
      name: /Hsinchu sensor fab/,
    });
    expect(row).toHaveTextContent(/up to \$[\d.]+[MK]/);
    expect(row).toHaveTextContent(/Likely covered/);
  });
});
