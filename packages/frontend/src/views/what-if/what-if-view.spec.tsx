import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { goTo, visit } from '@/test/visit';

describe('what if', () => {
  const daysDown = () =>
    screen.getByRole('spinbutton', { name: 'Days Kumamoto chip plant is down' });

  it('stops a site, prepares for it, and keeps the result', async () => {
    const { user } = visit('#/what-if');
    // A plain click: the pan behaviour cannot handle pretend mouse presses.
    fireEvent.click(
      await screen.findByRole('button', { name: /^Kumamoto chip plant\. Makes/ })
    );
    // Its whole rebuild time to begin with: the figure on the weak points page.
    expect(await screen.findByText('$24.4M lost profit')).toBeVisible();
    expect(daysDown()).toHaveValue(120);
    await user.clear(daysDown());
    await user.type(daysDown(), '30');
    expect(await screen.findByText('No sales lost')).toBeVisible();
    await user.clear(daysDown());
    await user.type(daysDown(), '72');
    expect(await screen.findByText('$9.8M lost profit')).toBeVisible();

    await user.click(
      screen.getByRole('button', { name: /^Add: Microcontroller, another maker/ })
    );
    expect(await screen.findByText('$2.4M lost profit')).toBeVisible();
    expect(screen.getByText(/It was \$9\.8M/)).toHaveTextContent('saves $7.4M');
    await waitFor(() =>
      expect(window.location.hash).toBe('#/what-if?stop=KMJ.72&second=CHIP')
    );

    await user.type(screen.getByLabelText('Name'), 'Chips out');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved as “Chips out”.')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Start over' }));
    await waitFor(() => expect(screen.queryByText(/lost profit/)).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Chips out' }));
    expect(await screen.findByText('$2.4M lost profit')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Delete Chips out' }));
    await user.click(screen.getByRole('button', { name: 'Delete it' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Chips out' })).toBeNull()
    );
  });

  it('places an earthquake where the chart is clicked', async () => {
    visit('#/what-if');
    const chart = await screen.findByRole('region', { name: /place an earthquake/ });
    const plot = chart.querySelector('.chart-plot')!;
    fireEvent.click(plot, { clientX: 450, clientY: 300 });
    expect(
      await screen.findByRole('heading', { name: 'Magnitude 7.0 earthquake' })
    ).toBeVisible();
    await waitFor(() =>
      expect(window.location.hash).toMatch(/^#\/what-if\?quake=[-\d.]+_[-\d.]+_7\.0_10$/)
    );
    // The same without a mouse.
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: /under a site/ }),
      'Kumamoto chip plant'
    );
    expect(await screen.findByText(/Right under Kumamoto chip plant/)).toBeVisible();
    // Ten kilometres down, intensity 8.03: 71% of a rebuild time of 120 days.
    expect(daysDown()).toHaveValue(85);
  });

  it('keeps the bad case in sight when something is prepared', async () => {
    visit('#/what-if?quake=130.754_32.791_7.0_10&stock=CHIP.14&second=CHIP');
    expect(await screen.findByText('Likely no sales lost')).toBeVisible();
    expect(screen.getByText(/\$3\.6M/)).toBeVisible();
    // The mark says what holds after preparing, like the figure beside it.
    expect(
      screen.getByRole('button', { name: /^Kumamoto chip plant\. Down 72 days/ })
    ).toHaveAccessibleName(/cover it/);
  });

  it('shows what a link describes', async () => {
    visit('#/what-if?stop=KMJ.72&second=CHIP');
    expect(await screen.findByText('$2.4M lost profit')).toBeVisible();
    expect(daysDown()).toHaveValue(72);
  });

  it('says why an earthquake stops nobody, and what would', async () => {
    visit('#/what-if?quake=-40_10_7.9_10');
    // Already as strong as the formula goes, so that is no advice.
    expect(
      await screen.findByText(/^No site is within 300 km.*Move it closer to one\.$/)
    ).toBeVisible();
    await goTo('#/what-if?quake=129.5_31.5_5.0_100');
    expect(
      await screen.findByText(/too weak to stop a site. Move it closer, or make it stronger/)
    ).toBeVisible();
  });
});
