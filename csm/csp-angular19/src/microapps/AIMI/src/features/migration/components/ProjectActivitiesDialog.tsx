import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { activityService } from '../../activities/services/activityService';
import type { ActivityWithProjectInfo } from '../../activities/types/activityTypes';

interface ProjectActivitiesDialogProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  projectName: string;
  /**
   * The other project of the migration. When given, activities of this project
   * that already exist there (same practice + SDLC phase + activity) are flagged,
   * because migrating overwrites them.
   */
  compareProjectId?: string;
  compareProjectName?: string;
}

const keyOf = (a: ActivityWithProjectInfo): string =>
  [a.practice, a.sdlcPhase, a.activity]
    .map((v) => (v ?? '').trim().toLowerCase())
    .join('|');

const joinList = (values?: string | string[]): string => {
  if (!values) return '–';
  const list = Array.isArray(values) ? values : [values];
  return list.length > 0 ? list.join(', ') : '–';
};

const ProjectActivitiesDialog = ({
  open,
  onClose,
  projectId,
  projectName,
  compareProjectId,
  compareProjectName,
}: ProjectActivitiesDialogProps) => {
  const [activities, setActivities] = useState<ActivityWithProjectInfo[]>([]);
  const [compareKeys, setCompareKeys] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!open || !projectId) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    setSearch('');
    (async () => {
      try {
        const [rows, otherRows] = await Promise.all([
          activityService.getActivitiesByProjectId(projectId),
          compareProjectId
            ? activityService.getActivitiesByProjectId(compareProjectId)
            : Promise.resolve([] as ActivityWithProjectInfo[]),
        ]);
        if (cancelled) return;
        setActivities(rows);
        setCompareKeys(new Set(otherRows.map(keyOf)));
      } catch (err: unknown) {
        if (!cancelled)
          setError(
            err instanceof Error ? err.message : 'Could not load the activities.'
          );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, projectId, compareProjectId]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return activities;
    return activities.filter((a) =>
      [a.practice, a.sdlcPhase, a.activity, a.comments, joinList(a.aiToolUsed)]
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
  }, [activities, search]);

  const overwriteCount = useMemo(
    () => activities.filter((a) => compareKeys.has(keyOf(a))).length,
    [activities, compareKeys]
  );

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xl" fullWidth>
      <DialogTitle>
        Activities of {projectName}
        <Typography fontSize="0.85rem" color="text.secondary">
          {loading
            ? 'Loading…'
            : `${activities.length} activities with their scores, tools and comments`}
        </Typography>
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error">{error}</Alert>}

        {!error && compareProjectId && overwriteCount > 0 && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {overwriteCount} of these activities already exist in{' '}
            {compareProjectName || 'the new project'} and will be overwritten.
          </Alert>
        )}

        {loading && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
            <CircularProgress />
          </Box>
        )}

        {!loading && !error && activities.length === 0 && (
          <Alert severity="info">This project has no AIMI activities.</Alert>
        )}

        {!loading && !error && activities.length > 0 && (
          <>
            <TextField
              size="small"
              placeholder="Search by practice, phase, activity, tool or comment"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{ mb: 2, width: { xs: '100%', md: 420 } }}
            />
            <Box sx={{ overflow: 'auto', maxHeight: '60vh' }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>Practice</TableCell>
                    <TableCell>SDLC phase</TableCell>
                    <TableCell>Activity</TableCell>
                    <TableCell>Applicability</TableCell>
                    <TableCell align="right">AI adoption score</TableCell>
                    <TableCell>AI tools</TableCell>
                    <TableCell>Accelerators</TableCell>
                    <TableCell align="right">Work done by AI %</TableCell>
                    <TableCell align="right">Hours saved</TableCell>
                    <TableCell>Revenue generated</TableCell>
                    <TableCell>Benefit to</TableCell>
                    <TableCell>Qualitative benefits</TableCell>
                    <TableCell>Comments</TableCell>
                    <TableCell>Status</TableCell>
                    {compareProjectId && <TableCell>In new project</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filtered.map((a) => (
                    <TableRow key={a.id} hover>
                      <TableCell>{a.practice}</TableCell>
                      <TableCell>{a.sdlcPhase}</TableCell>
                      <TableCell sx={{ minWidth: 220 }}>{a.activity}</TableCell>
                      <TableCell>{a.applicability || '–'}</TableCell>
                      <TableCell align="right">
                        {a.aiAdoptionScore || '–'}
                      </TableCell>
                      <TableCell>{joinList(a.aiToolUsed)}</TableCell>
                      <TableCell>{joinList(a.acceleratorsUsed)}</TableCell>
                      <TableCell align="right">{a.workDoneByAI}</TableCell>
                      <TableCell align="right">{a.hoursSaved}</TableCell>
                      <TableCell>{a.revenueGenerated || '–'}</TableCell>
                      <TableCell>{a.benefitTo || '–'}</TableCell>
                      <TableCell>{joinList(a.qualitativeBenefits)}</TableCell>
                      <TableCell sx={{ minWidth: 200 }}>
                        {a.comments || '–'}
                      </TableCell>
                      <TableCell>{a.status}</TableCell>
                      {compareProjectId && (
                        <TableCell>
                          {compareKeys.has(keyOf(a)) ? (
                            <Chip size="small" color="warning" label="Overwrite" />
                          ) : (
                            <Chip size="small" label="New" />
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                  {filtered.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={15} align="center">
                        No activities match your search.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
};

export { ProjectActivitiesDialog };
