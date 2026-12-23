import { cleanup, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { demoBackend } from '@/backend/demo-backend';
import { goTo, visit } from '@/test/visit';

describe('the other pages', () => {
  it('ranks the weak points and links each fix to a ready plan', async () => {
    visit('#/weak-points');
    const rows = await screen.findAllByRole('row');
    expect(rows).toHaveLength(1 + 28);
    expect(rows[1]).toHaveTextContent('Kumamoto chip plant');
    expect(rows[1]).toHaveTextContent('$24.4M');
    expect(
      within(rows[1]).getByRole('link', { name: /another maker on call/ })
    ).toHaveAttribute('href', '#/what-if?stop=KMJ.120&second=CHIP');
  });

  it('lists what is spent with each supplier, and what the fix costs', async () => {
    visit('#/weak-points');
    const [head, chips] = await screen.findAllByRole('row');
    const column = within(head)
      .getAllByRole('columnheader')
      .findIndex((cell) => cell.textContent === 'Spent a year');
    // The site itself is a header cell, so the others count from one.
    expect(within(chips).getAllByRole('cell')[column - 1]).toHaveTextContent(
      /^\$1\.\dM$/
    );
    expect(screen.getAllByText('own plant')).toHaveLength(2);
    expect(
      screen.getAllByText(/^Saves \$[\d.]+[MK], costs about \$[\d.]+K a year$/).length
    ).toBeGreaterThan(3);
  });

  it('says on the demo, and only there, that it is one', async () => {
    visit('#/log');
    const note = screen.getByRole('complementary', { name: 'About this demo' });
    expect(note).toHaveTextContent('gone after a reload');
    expect(within(note).getByRole('link')).toHaveAttribute(
      'href',
      expect.stringMatching(/^https:\/\/github\.com\//)
    );
    cleanup();
    visit('#/log', { ...demoBackend(), isDemo: false });
    expect(await screen.findByRole('heading', { level: 1 })).toBeVisible();
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('lets the keyboard skip the menu and the chart', async () => {
    const { user } = visit('#/now');
    await screen.findByRole('heading', { level: 1 });
    await user.tab();
    expect(screen.getByRole('button', { name: 'Skip to the details' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('complementary', { name: 'Details' })).toHaveFocus();
  });

  it('explains an empty log', async () => {
    visit('#/log');
    expect(await screen.findByText(/Nothing has been recorded yet/)).toBeVisible();
  });

  it('does not show another incident when the one asked for is missing', async () => {
    const backend = demoBackend();
    await backend.openIncident('usgs:us20005iis', 'KMJ', true);
    visit('#/log/not-there', backend);
    expect(await screen.findByText(/This incident was not found/)).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Incident' })).toBeNull();
  });

  it('shows its track record', async () => {
    visit('#/method');
    expect(
      await screen.findByRole('heading', { name: /27 real factory stops, 21 agree/ })
    ).toBeVisible();
  });

  it('keeps the rest of the app when one page breaks', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const real = demoBackend();
    visit('#/now', {
      ...real,
      network: () => Promise.reject(new Error('The database is asleep.')),
    });
    expect(
      await screen.findByRole('alert', undefined, { timeout: 8000 })
    ).toHaveTextContent('The database is asleep.');
    await goTo('#/log');
    expect(await screen.findByText(/Nothing has been recorded yet/)).toBeVisible();
  });
});
