import { aimiApiClient, getCurrentEmpId } from '@shared/services/aimiApiClient';

// Old project -> new project migration (AllSysController.GetAimiMigrationPreview /
// MigrateAimiProjectData, backed by usp_AIMI_MigrateProjectData). Both endpoints answer
// with one row per SDLC phase of the old project; the preview changes nothing.

const ENDPOINTS = {
  PREVIEW: '/api/AllSys/GetAimiMigrationPreview',
  MIGRATE: '/api/AllSys/MigrateAimiProjectData',
  // The same endpoints the CSM Project Data Migration page uses to list old/new projects
  CUSTOMER_PROJECTS: '/api/AllSys/GetCustomerProjectsForMigration',
  CUSTOMER_IDS: '/api/AllSys/GetCustomerIds',
};

// A project offered for migration (a row of GetCustomerProjectsForMigration).
export interface MigrationProject {
  projectId: string;
  name: string;
  status?: string;
  startDate?: string;
  endDate?: string;
}

interface ApiCustomerRow {
  cusT_ID: string;
  cusT_NM: string;
}

// The CSM API serializes PROJECT columns camel-cased from the first letters only (proJ_ID,
// starT_DATE ...); accept the raw upper-case names as well in case that ever changes.
const pick = (row: Record<string, unknown>, ...keys: string[]): string | undefined => {
  for (const key of keys) {
    const value = row[key];
    if (value !== undefined && value !== null && value !== '') return String(value);
  }
  return undefined;
};

const toMigrationProject = (row: Record<string, unknown>): MigrationProject => ({
  projectId: pick(row, 'proJ_ID', 'PROJ_ID', 'projId') ?? '',
  name: pick(row, 'proJ_NM', 'PROJ_NM', 'projNm') ?? '',
  status: pick(row, 'proJ_STATUS', 'PROJ_STATUS'),
  startDate: pick(row, 'starT_DATE', 'START_DATE'),
  endDate: pick(row, 'enD_DATE', 'END_DATE'),
});

const findCustomerId = (list: ApiCustomerRow[], accountName: string): string | null => {
  const wanted = accountName.trim().toLowerCase();
  const match = list.find((c) => (c.cusT_NM || '').trim().toLowerCase() === wanted);
  return match?.cusT_ID ?? null;
};

interface ApiMigrationPhaseRow {
  SDLC_PHASE: string;
  IN_OLD: number;
  TO_CREATE: number;
  TO_OVERWRITE: number;
  SCORED: number;
}

export interface MigrationRequest {
  oldProjectId: string;
  newProjectId: string;
  /** The new project's context, stamped on every migrated activity. */
  newProject: string;
  newAccount: string;
  newBusinessUnit: string;
}

export interface MigrationPhaseSummary {
  phase: string;
  /** Activities in the old project. */
  inOld: number;
  /** Activities the new project does not have yet. */
  toCreate: number;
  /** Activities the new project already has (overwritten by the old project's data). */
  toOverwrite: number;
  /** Activities carrying an AI adoption score. */
  scored: number;
}

export interface MigrationSummary {
  phases: MigrationPhaseSummary[];
  totalInOld: number;
  totalToCreate: number;
  totalToOverwrite: number;
  totalScored: number;
}

const toBody = (request: MigrationRequest) => ({
  OLD_PROJECT_ID: request.oldProjectId,
  NEW_PROJECT_ID: request.newProjectId,
  NEW_PROJECT: request.newProject,
  NEW_ACCOUNT: request.newAccount,
  NEW_BUSINESS_UNIT: request.newBusinessUnit,
});

const toSummary = (rows: ApiMigrationPhaseRow[]): MigrationSummary => {
  const phases = (rows ?? []).map((row) => ({
    phase: row.SDLC_PHASE,
    inOld: row.IN_OLD,
    toCreate: row.TO_CREATE,
    toOverwrite: row.TO_OVERWRITE,
    scored: row.SCORED,
  }));
  const sum = (pick: (p: MigrationPhaseSummary) => number) =>
    phases.reduce((total, p) => total + pick(p), 0);
  return {
    phases,
    totalInOld: sum((p) => p.inOld),
    totalToCreate: sum((p) => p.toCreate),
    totalToOverwrite: sum((p) => p.toOverwrite),
    totalScored: sum((p) => p.scored),
  };
};

export const migrationService = {
  /**
   * The CSM customer id of an account (name). Uses the allocated-customer list the CSM app caches
   * at login ('CustomerIds'), falling back to GetCustomerIds like the account dropdown does.
   */
  getCustomerId: async (accountName: string): Promise<string | null> => {
    try {
      const cached = localStorage.getItem('CustomerIds');
      if (cached) {
        const parsed: ApiCustomerRow[] = JSON.parse(cached);
        const id = Array.isArray(parsed) ? findCustomerId(parsed, accountName) : null;
        if (id) return id;
      }
    } catch {
      // unreadable cache - ask the API
    }
    const list = await aimiApiClient.get<ApiCustomerRow[]>(ENDPOINTS.CUSTOMER_IDS, {
      EmpId: getCurrentEmpId(),
      istoFindSLA: false,
    });
    return Array.isArray(list) ? findCustomerId(list, accountName) : null;
  },

  /**
   * Projects of a customer for migration - needClosed = true lists the closed/completed projects
   * (the "old" ones), false the active ones (the "new" ones). Same API as the CSM migration page.
   */
  getCustomerProjects: async (
    customerId: string,
    needClosed: boolean
  ): Promise<MigrationProject[]> => {
    const rows = await aimiApiClient.get<Record<string, unknown>[]>(
      ENDPOINTS.CUSTOMER_PROJECTS,
      { customerId, needClosed }
    );
    return (Array.isArray(rows) ? rows : [])
      .map(toMigrationProject)
      .filter((p) => p.projectId && p.name);
  },

  /** What a migration would do - nothing is changed. */
  preview: async (request: MigrationRequest): Promise<MigrationSummary> => {
    const rows = await aimiApiClient.post<ApiMigrationPhaseRow[]>(
      ENDPOINTS.PREVIEW,
      toBody(request)
    );
    return toSummary(rows);
  },

  /** Move all AIMI data of the old project to the new project (admin only). */
  migrate: async (request: MigrationRequest): Promise<MigrationSummary> => {
    const rows = await aimiApiClient.post<ApiMigrationPhaseRow[]>(
      ENDPOINTS.MIGRATE,
      toBody(request)
    );
    return toSummary(rows);
  },
};
