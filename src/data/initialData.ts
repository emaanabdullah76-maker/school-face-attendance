import { ClassCohort, GateScanEvent } from '../types/attendance';

export const CLASS_COHORTS: ClassCohort[] = [
  {
    classKey: 'Grade 10-A',
    label: 'Grade 10-A',
    basePresentOffset: 0,
    baseAbsentOffset: 0,
  },
  {
    classKey: 'Grade 10-B',
    label: 'Grade 10-B',
    basePresentOffset: 0,
    baseAbsentOffset: 0,
  },
  {
    classKey: 'Grade 11-A',
    label: 'Grade 11-A',
    basePresentOffset: 0,
    baseAbsentOffset: 0,
  },
];

export const INITIAL_LAST_SCAN: GateScanEvent | null = null;

