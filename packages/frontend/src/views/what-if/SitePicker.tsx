import type { IndexedNetwork } from '@rayfin-app/shared';

interface SitePickerProps {
  net: IndexedNetwork;
  /** What choosing one does, for screen readers. */
  label: string;
  prompt: string;
  /** Codes that are not offered. */
  except?: ReadonlySet<string>;
  onPick: (site: string) => void;
}

/** Sites by name, for when aiming at the chart is hard or impossible. */
export function SitePicker({ net, label, prompt, except, onPick }: SitePickerProps) {
  const sites = net.network.sites
    .filter((site) => !except?.has(site.code))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <select
      className="site-picker"
      aria-label={label}
      value=""
      onChange={(event) => onPick(event.target.value)}
    >
      <option value="" disabled>
        {prompt}
      </option>
      {sites.map((site) => (
        <option key={site.code} value={site.code}>
          {site.name}
        </option>
      ))}
    </select>
  );
}
