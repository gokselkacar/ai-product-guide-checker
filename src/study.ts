import type { Control, Guide, RowError } from './types'
import type { Trial } from '../evaluation/trial'

export interface CaseEvidence {
  id: string
  guide: Guide
  fileResult: string
  fileIssues: RowError[]
  before: Control[]
  after: Control[]
  images: string[]
  trials: Trial[]
}

export type StudyArchive = {
  cases: Record<string, CaseEvidence>
  photos: Record<string, string>
}
