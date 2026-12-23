import type {
  Hazard,
  IncidentEntryRecord,
  IncidentRecord,
  NetworkRecords,
  OpenIncidentResult,
  RefreshResult,
  ScenarioKind,
  SetNameResult,
  UpdateIncidentResult,
} from '@rayfin-app/shared';

/** A current hazard, with the sites the server found inside its outline. */
export interface LiveHazard extends Hazard {
  /** Null when there is no outline to be inside of. */
  matches: Readonly<Record<string, number>> | null;
}

export interface SavedScenario {
  id: string;
  name: string;
  kind: ScenarioKind;
  definition: string;
  lostProfitUsd: number;
  updatedAt: Date;
}

export type ScenarioDraft = Pick<
  SavedScenario,
  // The id comes from the browser, so that saving twice still makes one row.
  'id' | 'name' | 'kind' | 'definition' | 'lostProfitUsd'
>;

export interface UpdateRequest {
  /** Made by the caller. Sending the same one twice changes nothing. */
  entryId: string;
  incidentId: string;
  version: number;
  action: string;
  note: string | null;
  days: number | null;
}

/**
 * Everything the screens need from outside.
 *
 * Fabric answers in the real app. A second version keeps it all in memory, which
 * is what the tests and the demo run on.
 */
export interface Backend {
  readonly isDemo: boolean;
  network(): Promise<NetworkRecords>;
  hazards(): Promise<LiveHazard[]>;
  incidents(): Promise<IncidentRecord[]>;
  entries(incidentId: string): Promise<IncidentEntryRecord[]>;
  scenarios(): Promise<SavedScenario[]>;
  refresh(suggestedName: string): Promise<RefreshResult>;
  setMyName(name: string): Promise<SetNameResult>;
  openIncident(
    hazardKey: string,
    siteCode: string,
    isDrill: boolean
  ): Promise<OpenIncidentResult>;
  updateIncident(request: UpdateRequest): Promise<UpdateIncidentResult>;
  saveScenario(draft: ScenarioDraft): Promise<void>;
  deleteScenario(id: string): Promise<void>;
}
