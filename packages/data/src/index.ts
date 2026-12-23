import type { UniversalAppSchema } from '@rayfin-app/shared';

import { BomLine } from './BomLine.js';
import { FeedStatus } from './FeedStatus.js';
import { HazardEvent } from './HazardEvent.js';
import { Incident } from './Incident.js';
import { IncidentEntry } from './IncidentEntry.js';
import { Item } from './Item.js';
import { Profile } from './Profile.js';
import { Scenario } from './Scenario.js';
import { Site } from './Site.js';
import { SiteItem } from './SiteItem.js';

export type { UniversalAppSchema };
export {
  BomLine,
  FeedStatus,
  HazardEvent,
  Incident,
  IncidentEntry,
  Item,
  Profile,
  Scenario,
  Site,
  SiteItem,
};

export const schema = [
  Site,
  Item,
  BomLine,
  SiteItem,
  HazardEvent,
  FeedStatus,
  Profile,
  Incident,
  IncidentEntry,
  Scenario,
];
