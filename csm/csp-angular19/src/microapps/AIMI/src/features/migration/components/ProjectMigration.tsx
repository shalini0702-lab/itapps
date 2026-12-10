import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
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
import { ArrowForward, SwapHoriz, Visibility } from '@mui/icons-material';
import { useAuth } from '@auth/hooks/useAuth';
import { useProjectHierarchy } from '@shared/projects/hooks/useProjectHierarchy';
import { ProjectActivitiesDialog } from './ProjectActivitiesDialog';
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
  selectors: {
    display: 'grid',
    gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
    gap: 2,
    mt: 3,
  },
  projectRow: {
    display: 'grid',
    gridTemplateColumns: { xs: '1fr', md: '1fr auto 1fr' },
    gap: 2,
    alignItems: 'center',
    mt: 2,
  },
  arrow: { color: '#666', justifySelf: 'center' },
  card: (isNew: boolean) => ({
    p: 2,
    borderRadius: 2,
    border: '1px solid #e0e0e0',
    bgcolor: isNew ? '#f3f8ff' : '#fafafa',
  }),
  cardTitle: {
    fontSize: '0.8rem',
    fontWeight: 700,
    color: '#666',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    mb: 1,
  },
  cardName: { fontWeight: 700, fontSize: '1.05rem', mb: 1 },
  detailRow: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: '0.875rem',
    py: 0.25,
  },
  detailLabel: { color: '#666' },
  detailValue: { fontWeight: 600 },
  summaryBox: { mt: 3 },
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

const ProjectCard = ({
  title,
  project,
  isNew,
  onView,
}: {
  title: string;
  project: ProjectOption | null;
  isNew: boolean;
  onView: () => void;
}) => (
  <Box sx={styles.card(isNew)}>
    <Typography sx={styles.cardTitle}>{title}</Typography>
    {project ? (
      <>
        <Typography sx={styles.cardName}>{project.name}</Typography>
        {[
          ['Project ID', project.projectId],
          ['Start date', formatDate(project.startDate)],
          ['End date', formatDate(project.endDate)],
          ['Status', project.status || '–'],
        ].map(([label, value]) => (
          <Box key={label} sx={styles.detailRow}>
            <Box component="span" sx={styles.detailLabel}>
              {label}
            </Box>
            <Box component="span" sx={styles.detailValue}>
              {value}
            </Box>
          </Box>
        ))}
        <Button
          size="small"
          variant="outlined"
          startIcon={<Visibility />}
          onClick={onView}
          sx={{ mt: 1.5 }}
        >
          View activities
        </Button>
      </>
    ) : (
      <Typography color="text.secondary" fontSize="0.9rem">
        Select a project
      </Typography>
    )}
  </Box>
);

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
  return (
    <Paper sx={styles.paper}>
      <Typography sx={styles.title}>Migrate Project Data</Typography>
      <Typography sx={styles.description}>
        Move all AIMI data from an old project to a new project of the same
        account.
      </Typography>

      <Box sx={styles.selectors}>
        <TextField
          select
          label="Business Unit"
          value={businessUnit}
          disabled={loading}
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
          label="Account"
          value={account}
          disabled={!businessUnit}
          onChange={(e) => setAccount(e.target.value)}
        >
          {getAccounts(businessUnit).map((a) => (
            <MenuItem key={a} value={a}>
              {a}
            </MenuItem>
          ))}
        </TextField>
      </Box>

      <Box sx={styles.projectRow}>
        <TextField
          select
          label="Source (Old Project)"
          value={oldId}
          disabled={!account || listsLoading}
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
        <ArrowForward sx={styles.arrow} />
        <TextField
          select
          label="Destination (New Project)"
          value={newId}
          disabled={!account || listsLoading}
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
      </Box>

      <Box sx={styles.projectRow}>
        <ProjectCard
          title="Old Project Details"
          project={oldProject}
          isNew={false}
          onView={() => setViewing('old')}
        />
        <ArrowForward sx={styles.arrow} />
        <ProjectCard
          title="New Project Details"
          project={newProject}
          isNew
          onView={() => setViewing('new')}
        />
      </Box>

      <Box sx={styles.summaryBox}>
        {previewLoading && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <CircularProgress size={18} />
            <Typography fontSize="0.9rem">Checking the projects…</Typography>
          </Box>
        )}
        {error && <Alert severity="error">{error}</Alert>}
        {preview && preview.totalInOld === 0 && (
          <Alert severity="warning">
            {oldName} has no AIMI activities, so there is nothing to migrate.
          </Alert>
        )}
        {preview && preview.totalInOld > 0 && (
          <Alert severity={preview.totalToOverwrite > 0 ? 'warning' : 'info'}>
            All AIMI data of <strong>{oldName}</strong> (
            {preview.totalInOld} activities, with their scores, comments and AI
            tools, plus the project&apos;s AI adoption metrics) will be
            moved to <strong>{newName}</strong> and <strong>deleted from {oldName}</strong>.
            {preview.totalToOverwrite > 0 && (
              <>
                {' '}
                <strong>{preview.totalToOverwrite}</strong> activities that
                already exist in {newName} will be overwritten.
              </>
            )}
          </Alert>
        )}
      </Box>

      <Box sx={styles.actions}>
        <Button
          variant="contained"
          startIcon={<SwapHoriz />}
          disabled={!ready || previewLoading || !preview || preview.totalInOld === 0}
          onClick={() => setConfirmOpen(true)}
        >
          Migrate data
        </Button>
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
            startIcon={migrating ? <CircularProgress size={16} /> : undefined}
          >
            {migrating ? 'Migrating…' : 'Migrate now'}
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
};

export { ProjectMigration };
