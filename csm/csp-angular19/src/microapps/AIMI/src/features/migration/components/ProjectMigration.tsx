import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import {
  ArrowForward,
  CheckCircle,
  Inventory2Outlined,
  RocketLaunchOutlined,
  SwapHoriz,
  Visibility,
} from '@mui/icons-material';
import { useAuth } from '@auth/hooks/useAuth';
import { useProjectHierarchy } from '@shared/projects/hooks/useProjectHierarchy';
import { ProjectActivitiesDialog } from './ProjectActivitiesDialog';
import { activityService } from '../../activities/services/activityService';
import {
  areAllActivitiesNotApplicable,
  calculateAverageAIAdoptionScore,
} from '../../activities/utils/activityStorageUtils';
import { migrationService } from '../services/migrationService';
import type {
  MigrationProject,
  MigrationSummary,
} from '../services/migrationService';

const styles = {
  paper: {
    p: 3,
    borderRadius: 2,
    bgcolor: 'white',
    boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
  },
  title: { fontWeight: 600, color: '#1a1a1a', fontSize: '1.5rem' },
  description: { color: '#666', fontSize: '0.95rem', mt: 0.5 },
  actions: { mt: 3, display: 'flex', gap: 2, flexWrap: 'wrap' },
  tiles: {
    display: 'grid',
    gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' },
    gap: 2,
    mt: 3,
  },
  tile: { p: 2, borderRadius: 2, border: '1px solid #e0e0e0' },
  tileNumber: { fontSize: '1.75rem', fontWeight: 700, lineHeight: 1.2 },
  tileLabel: { color: '#666', fontSize: '0.85rem' },
  tableWrap: { mt: 3, border: '1px solid #e0e0e0', borderRadius: 2 },
  // ---- selection view (compact) ----
  hero: {
    display: 'flex',
    alignItems: 'center',
    gap: 1.5,
    px: 2,
    py: 1.25,
    mb: 1.5,
    borderRadius: 2,
    color: 'white',
    background: 'linear-gradient(120deg, #1565c0 0%, #42a5f5 100%)',
  },
  heroIcon: {
    width: 36,
    height: 36,
    bgcolor: 'rgba(255,255,255,0.2)',
    color: 'white',
  },
  step: (enabled: boolean) => ({
    px: 2,
    py: 1.5,
    mb: 1.25,
    borderRadius: 2,
    border: '1px solid #e6e9ef',
    bgcolor: 'white',
    boxShadow: '0 1px 4px rgba(16,24,40,0.05)',
    opacity: enabled ? 1 : 0.55,
    transition: 'opacity .2s',
  }),
  stepHead: { display: 'flex', alignItems: 'center', gap: 1, mb: 1.25 },
  stepNo: (done: boolean) => ({
    width: 22,
    height: 22,
    fontSize: '0.75rem',
    fontWeight: 700,
    bgcolor: done ? '#2e7d32' : '#1565c0',
  }),
  stepTitle: { fontWeight: 700, fontSize: '0.9rem', color: '#1a1a1a', lineHeight: 1.2 },
  stepSub: { color: '#667085', fontSize: '0.72rem' },
  twoCols: {
    display: 'grid',
    gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
    gap: 1.5,
  },
  projectGrid: {
    display: 'grid',
    gridTemplateColumns: { xs: '1fr', md: '1fr auto 1fr' },
    gap: 1,
    alignItems: 'stretch',
  },
  arrowCircle: {
    alignSelf: 'center',
    justifySelf: 'center',
    width: 28,
    height: 28,
    bgcolor: '#eef2f7',
    color: '#1565c0',
    transform: { xs: 'rotate(90deg)', md: 'none' },
    '& svg': { fontSize: 18 },
  },
  projectCard: (isNew: boolean) => ({
    p: 1.5,
    borderRadius: 2,
    border: `1px solid ${isNew ? '#bbdefb' : '#ffe0b2'}`,
    bgcolor: isNew ? '#f5faff' : '#fffaf3',
    display: 'flex',
    flexDirection: 'column',
    gap: 1,
  }),
  badge: (isNew: boolean) => ({
    alignSelf: 'flex-start',
    height: 20,
    fontWeight: 700,
    fontSize: '0.65rem',
    letterSpacing: '0.04em',
    bgcolor: isNew ? '#1565c0' : '#ef6c00',
    color: 'white',
  }),
  detailGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: 1,
    px: 1,
    py: 0.75,
    borderRadius: 1.5,
    bgcolor: 'rgba(255,255,255,0.8)',
    border: '1px solid rgba(0,0,0,0.06)',
  },
  scoreBox: {
    display: 'flex',
    flexDirection: 'column',
    gap: 0.5,
    px: 1,
    py: 0.75,
    borderRadius: 1.5,
    bgcolor: 'rgba(255,255,255,0.8)',
    border: '1px solid rgba(0,0,0,0.06)',
  },
  scoreRow: { display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 },
  scoreChip: (bg: string, color: string) => ({
    height: 20,
    fontSize: '0.68rem',
    fontWeight: 700,
    bgcolor: bg,
    color,
  }),
  detailLabel: { color: '#667085', fontSize: '0.65rem' },
  detailValue: {
    fontWeight: 600,
    fontSize: '0.75rem',
    color: '#1a1a1a',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  emptyDetails: {
    py: 0.75,
    textAlign: 'center',
    color: '#98a2b3',
    fontSize: '0.75rem',
    borderRadius: 1.5,
    border: '1px dashed #d0d5dd',
  },
};

const formatDate = (value?: string): string => {
  if (!value) return '–';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
};

type ProjectOption = MigrationProject;

const StepHeader = ({
  no,
  done,
  title,
  subtitle,
}: {
  no: number;
  done: boolean;
  title: string;
  subtitle: string;
}) => (
  <Box sx={styles.stepHead}>
    <Avatar sx={styles.stepNo(done)}>
      {done ? <CheckCircle fontSize="small" /> : no}
    </Avatar>
    <Box>
      <Typography sx={styles.stepTitle}>{title}</Typography>
      <Typography sx={styles.stepSub}>{subtitle}</Typography>
    </Box>
  </Box>
);

interface PracticeScore {
  practice: string;
  activityCount: number;
  entered: number | null; // null = N/A (no applicable activity)
  accepted?: number;
}

// Overall Score of a project, per practice (same rule as Manage Activities):
// "entered" = average AI adoption score, "accepted" = the admin-reviewed score.
const useProjectScores = (projectId?: string) => {
  const [scores, setScores] = useState<PracticeScore[] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setScores(null);
    if (!projectId) return;
    let cancelled = false;
    setLoading(true);
    activityService
      .getProjectPracticeGroups(projectId)
      .then((groups) => {
        if (cancelled) return;
        setScores(
          groups.map((g) => ({
            practice: g.practice,
            activityCount: g.activities.length,
            entered: areAllActivitiesNotApplicable(g.activities)
              ? null
              : calculateAverageAIAdoptionScore(g.activities),
            accepted: g.accepted.acceptedScore,
          }))
        );
      })
      .catch(() => {
        if (!cancelled) setScores([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  return { scores, loading };
};

const formatScore = (value: number | null | undefined): string =>
  value === null ? 'N/A' : value === undefined ? '–' : Number(value).toFixed(2);

const ScoreStrip = ({
  scores,
  loading,
}: {
  scores: PracticeScore[] | null;
  loading: boolean;
}) => (
  <Box sx={styles.scoreBox}>
    <Typography sx={styles.detailLabel}>Overall score</Typography>
    {loading && <CircularProgress size={14} />}
    {!loading && scores && scores.length === 0 && (
      <Typography sx={styles.detailValue}>No scores yet</Typography>
    )}
    {!loading &&
      scores?.map((s) => (
        <Box key={s.practice} sx={styles.scoreRow}>
          <Typography sx={{ ...styles.detailValue, flex: 1 }} title={s.practice}>
            {s.practice}
            <Box component="span" sx={{ ...styles.detailLabel, ml: 0.5 }}>
              ({s.activityCount})
            </Box>
          </Typography>
          <Chip
            size="small"
            label={`Entered ${formatScore(s.entered)}`}
            sx={styles.scoreChip('#e3f2fd', '#0d47a1')}
          />
          <Chip
            size="small"
            label={`Accepted ${formatScore(s.accepted)}`}
            sx={styles.scoreChip('#e8f5e9', '#1b5e20')}
          />
        </Box>
      ))}
  </Box>
);

const ProjectPanel = ({
  isNew,
  select,
  project,
  onView,
}: {
  isNew: boolean;
  select: ReactNode;
  project: ProjectOption | null;
  onView: () => void;
}) => {
  const { scores, loading } = useProjectScores(project?.projectId);
  return (
  <Box sx={styles.projectCard(isNew)}>
    <Chip
      size="small"
      label={isNew ? 'TO · NEW PROJECT' : 'FROM · OLD PROJECT'}
      sx={styles.badge(isNew)}
    />
    {select}
    {project ? (
      <>
        <Box sx={styles.detailGrid}>
          {[
            ['Project ID', project.projectId],
            ['Status', project.status || '–'],
            ['Start date', formatDate(project.startDate)],
            ['End date', formatDate(project.endDate)],
          ].map(([label, value]) => (
            <Box key={label}>
              <Typography sx={styles.detailLabel}>{label}</Typography>
              <Typography sx={styles.detailValue}>{value}</Typography>
            </Box>
          ))}
        </Box>
        <ScoreStrip scores={scores} loading={loading} />
        <Button
          size="small"
          variant="outlined"
          startIcon={<Visibility />}
          onClick={onView}
          sx={{ alignSelf: 'flex-start', borderRadius: 1.5, py: 0, fontSize: '0.72rem', textTransform: 'none' }}
        >
          View activities
        </Button>
      </>
    ) : (
      <Box sx={styles.emptyDetails}>Project details appear here</Box>
    )}
  </Box>
  );
};

const ProjectMigration = () => {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const { getBusinessUnits, getAccounts, loading } = useProjectHierarchy();

  const [businessUnit, setBusinessUnit] = useState('');
  const [account, setAccount] = useState('');
  const [oldId, setOldId] = useState('');
  const [newId, setNewId] = useState('');
  // Same source as the CSM Project Data Migration page (GetCustomerProjectsForMigration):
  // the old project is picked from the account's closed projects, the new one from its active projects.
  const [oldProjects, setOldProjects] = useState<ProjectOption[]>([]);
  const [newProjects, setNewProjects] = useState<ProjectOption[]>([]);
  const [listsLoading, setListsLoading] = useState(false);

  const [preview, setPreview] = useState<MigrationSummary | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [viewing, setViewing] = useState<'old' | 'new' | null>(null);
  const [migrating, setMigrating] = useState(false);
  const [result, setResult] = useState<MigrationSummary | null>(null);
  const [error, setError] = useState('');

  // Load the account's closed (old) and active (new) projects whenever the account changes
  useEffect(() => {
    setOldProjects([]);
    setNewProjects([]);
    setOldId('');
    setNewId('');
    if (!account) return;
    let cancelled = false;
    setListsLoading(true);
    setError('');
    (async () => {
      try {
        const customerId = await migrationService.getCustomerId(account);
        if (!customerId) {
          throw new Error('Could not find the customer for this account.');
        }
        const [oldList, newList] = await Promise.all([
          migrationService.getCustomerProjects(customerId, true),
          migrationService.getCustomerProjects(customerId, false),
        ]);
        if (!cancelled) {
          setOldProjects(oldList);
          setNewProjects(newList);
        }
      } catch (err: unknown) {
        if (!cancelled)
          setError(
            err instanceof Error ? err.message : 'Could not load the projects.'
          );
      } finally {
        if (!cancelled) setListsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [account]);

  const oldProject = oldProjects.find((p) => p.projectId === oldId) ?? null;
  const newProject = newProjects.find((p) => p.projectId === newId) ?? null;
  const oldName = oldProject?.name ?? '';
  const newName = newProject?.name ?? '';
  const ready =
    !!oldProject && !!newProject && oldProject.projectId !== newProject.projectId;

  const oldProjectId = oldProject?.projectId;
  const newProjectId = newProject?.projectId;

  // Preview (no changes) whenever a valid old/new pair is chosen
  useEffect(() => {
    setPreview(null);
    setError('');
    if (!ready || !oldProjectId || !newProjectId) return;
    let cancelled = false;
    setPreviewLoading(true);
    migrationService
      .preview({
        oldProjectId,
        newProjectId,
        newProject: newName,
        newAccount: account,
        newBusinessUnit: businessUnit,
      })
      .then((summary) => {
        if (!cancelled) setPreview(summary);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(
            err instanceof Error ? err.message : 'Could not check the projects.'
          );
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oldProjectId, newProjectId]);

  const businessUnits = useMemo(() => getBusinessUnits(), [getBusinessUnits]);

  const handleMigrate = async () => {
    if (!oldProjectId || !newProjectId) return;
    setMigrating(true);
    setError('');
    try {
      const summary = await migrationService.migrate({
        oldProjectId,
        newProjectId,
        newProject: newName,
        newAccount: account,
        newBusinessUnit: businessUnit,
      });
      setResult(summary);
      setConfirmOpen(false);
    } catch (err: unknown) {
      setConfirmOpen(false);
      setError(
        err instanceof Error
          ? err.message
          : 'Migration failed. Nothing was changed.'
      );
    } finally {
      setMigrating(false);
    }
  };

  const resetAll = () => {
    setResult(null);
    setPreview(null);
    setOldId('');
    setNewId('');
    setError('');
  };

  if (!isAdmin) {
    return (
      <Alert severity="info">
        Only AIMI administrators can migrate project data.
      </Alert>
    );
  }

  // ---- Result view ----
  if (result) {
    return (
      <Paper sx={styles.paper}>
        <Typography sx={styles.title}>Migrate Project Data</Typography>
        <Alert severity="success" sx={{ mt: 2 }}>
          AIMI data of <strong>{oldName}</strong> successfully migrated to{' '}
          <strong>{newName}</strong>.
        </Alert>
        <Box sx={styles.tiles}>
          {[
            [result.totalInOld, 'Activities in old project'],
            [result.totalToCreate, 'New activities created'],
            [result.totalToOverwrite, 'Existing activities overwritten'],
            [result.totalScored, 'Activities with a score'],
          ].map(([count, label]) => (
            <Box key={label} sx={styles.tile}>
              <Typography sx={styles.tileNumber}>{count}</Typography>
              <Typography sx={styles.tileLabel}>{label}</Typography>
            </Box>
          ))}
        </Box>
        <Box sx={styles.tableWrap}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>SDLC phase</TableCell>
                <TableCell align="right">In old project</TableCell>
                <TableCell align="right">Created</TableCell>
                <TableCell align="right">Overwritten</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {result.phases.map((p) => (
                <TableRow key={p.phase}>
                  <TableCell>{p.phase}</TableCell>
                  <TableCell align="right">{p.inOld}</TableCell>
                  <TableCell align="right">{p.toCreate}</TableCell>
                  <TableCell align="right">{p.toOverwrite}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        <Typography sx={{ ...styles.description, mt: 2 }}>
          The project&apos;s AI adoption metrics and practice phases were
          migrated as well. Everything was removed from {oldName}.
        </Typography>
        <Box sx={styles.actions}>
          <Button variant="contained" onClick={() => navigate('/activities')}>
            Go to Manage Activities
          </Button>
          <Button variant="outlined" onClick={resetAll}>
            Migrate another project
          </Button>
        </Box>
      </Paper>
    );
  }

  // ---- Selection view ----
  const accountDone = !!account;
  const projectsDone = ready;
  const selectSx = {
    '& .MuiOutlinedInput-root': { borderRadius: 1.5, bgcolor: 'white', fontSize: '0.8rem' },
    '& .MuiInputLabel-root': { fontSize: '0.8rem' },
    '& .MuiFormHelperText-root': { fontSize: '0.65rem', mt: 0.25, mx: 0.5 },
  };

  return (
    <Box>
      <Box sx={styles.hero}>
        <Avatar sx={styles.heroIcon}>
          <Inventory2Outlined fontSize="small" />
        </Avatar>
        <Box>
          <Typography sx={{ fontWeight: 700, fontSize: '1.05rem', lineHeight: 1.2 }}>
            Migrate Project Data
          </Typography>
          <Typography sx={{ opacity: 0.9, fontSize: '0.78rem' }}>
            Move all AIMI data from a closed project to its new project, in
            three quick steps.
          </Typography>
        </Box>
      </Box>

      {/* Step 1 */}
      <Box sx={styles.step(true)}>
        <StepHeader
          no={1}
          done={accountDone}
          title="Choose the account"
          subtitle="Both projects must belong to the same account"
        />
        <Box sx={styles.twoCols}>
          <TextField
            select
            fullWidth
            size="small"
            label="Business Unit"
            value={businessUnit}
            disabled={loading}
            sx={selectSx}
            onChange={(e) => {
              setBusinessUnit(e.target.value);
              setAccount('');
            }}
          >
            {businessUnits.map((bu) => (
              <MenuItem key={bu} value={bu}>
                {bu}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            fullWidth
            size="small"
            label="Account"
            value={account}
            disabled={!businessUnit}
            sx={selectSx}
            onChange={(e) => setAccount(e.target.value)}
          >
            {getAccounts(businessUnit).map((a) => (
              <MenuItem key={a} value={a}>
                {a}
              </MenuItem>
            ))}
          </TextField>
        </Box>
      </Box>

      {/* Step 2 */}
      <Box sx={styles.step(accountDone)}>
        <StepHeader
          no={2}
          done={projectsDone}
          title="Pick the old and the new project"
          subtitle="Use “View activities” to check what will move"
        />
        {listsLoading && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
            <CircularProgress size={18} />
            <Typography fontSize="0.8rem">Loading projects…</Typography>
          </Box>
        )}
        <Box sx={styles.projectGrid}>
          <ProjectPanel
            isNew={false}
            project={oldProject}
            onView={() => setViewing('old')}
            select={
              <TextField
                select
                fullWidth
                size="small"
                label="Source (Old Project)"
                value={oldId}
                disabled={!account || listsLoading}
                sx={selectSx}
                helperText={
                  account && !listsLoading && oldProjects.length === 0
                    ? 'No closed projects found for this account'
                    : 'Closed projects of the account'
                }
                onChange={(e) => setOldId(e.target.value)}
              >
                {oldProjects
                  .filter((p) => p.projectId !== newId)
                  .map((p) => (
                    <MenuItem key={p.projectId} value={p.projectId}>
                      {p.name}
                    </MenuItem>
                  ))}
              </TextField>
            }
          />
          <Avatar sx={styles.arrowCircle}>
            <ArrowForward />
          </Avatar>
          <ProjectPanel
            isNew
            project={newProject}
            onView={() => setViewing('new')}
            select={
              <TextField
                select
                fullWidth
                size="small"
                label="Destination (New Project)"
                value={newId}
                disabled={!account || listsLoading}
                sx={selectSx}
                helperText={
                  account && !listsLoading && newProjects.length === 0
                    ? 'No active projects found for this account'
                    : 'Active projects of the account'
                }
                onChange={(e) => setNewId(e.target.value)}
              >
                {newProjects
                  .filter((p) => p.projectId !== oldId)
                  .map((p) => (
                    <MenuItem key={p.projectId} value={p.projectId}>
                      {p.name}
                    </MenuItem>
                  ))}
              </TextField>
            }
          />
        </Box>
      </Box>

      {/* Step 3 */}
      <Box sx={styles.step(ready)}>
        <StepHeader
          no={3}
          done={false}
          title="Review and migrate"
          subtitle="Everything moves to the new project and is removed from the old one"
        />
        {!ready && (
          <Typography color="text.secondary" fontSize="0.8rem">
            Select both projects to see what will be migrated.
          </Typography>
        )}
        {previewLoading && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <CircularProgress size={18} />
            <Typography fontSize="0.8rem">Checking the projects…</Typography>
          </Box>
        )}
        {error && <Alert severity="error" sx={{ py: 0, fontSize: '0.8rem' }}>{error}</Alert>}
        {preview && preview.totalInOld === 0 && (
          <Alert severity="warning" sx={{ py: 0, fontSize: '0.8rem' }}>
            {oldName} has no AIMI activities, so there is nothing to migrate.
          </Alert>
        )}
        {preview && preview.totalInOld > 0 && (
          <Alert
            severity={preview.totalToOverwrite > 0 ? 'warning' : 'info'}
            sx={{ borderRadius: 1.5, py: 0, fontSize: '0.8rem' }}
          >
            All AIMI data of <strong>{oldName}</strong> ({preview.totalInOld}{' '}
            activities, with their scores, comments and AI tools, plus the
            project&apos;s AI adoption metrics) will be moved to{' '}
            <strong>{newName}</strong> and{' '}
            <strong>deleted from {oldName}</strong>.
            {preview.totalToOverwrite > 0 && (
              <>
                {' '}
                <strong>{preview.totalToOverwrite}</strong> activities that
                already exist in {newName} will be overwritten.
              </>
            )}
          </Alert>
        )}
        <Box sx={{ ...styles.actions, mt: 1.25 }}>
          <Button
            variant="contained"
            size="medium"
            startIcon={<RocketLaunchOutlined />}
            sx={{ borderRadius: 1.5, px: 2.5, textTransform: 'none', fontWeight: 600 }}
            disabled={!ready || previewLoading || !preview || preview.totalInOld === 0}
            onClick={() => setConfirmOpen(true)}
          >
            Migrate data
          </Button>
        </Box>
      </Box>

      {oldProject && newProject && (
        <ProjectActivitiesDialog
          open={viewing !== null}
          onClose={() => setViewing(null)}
          projectId={viewing === 'new' ? newProject.projectId : oldProject.projectId}
          projectName={viewing === 'new' ? newProject.name : oldProject.name}
          compareProjectId={viewing === 'old' ? newProject.projectId : undefined}
          compareProjectName={viewing === 'old' ? newProject.name : undefined}
        />
      )}

      <Dialog
        open={confirmOpen}
        onClose={() => !migrating && setConfirmOpen(false)}
      >
        <DialogTitle>Confirm migration</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Move all AIMI data of <strong>{oldName}</strong> to{' '}
            <strong>{newName}</strong>?
            {preview && preview.totalToOverwrite > 0 && (
              <>
                {' '}
                {preview.totalToOverwrite} existing activities in {newName}{' '}
                will be overwritten.
              </>
            )}{' '}
            Everything will be removed from {oldName}. This cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button disabled={migrating} onClick={() => setConfirmOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={migrating}
            onClick={handleMigrate}
            startIcon={migrating ? <CircularProgress size={16} /> : <SwapHoriz />}
          >
            {migrating ? 'Migrating…' : 'Migrate now'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export { ProjectMigration };
