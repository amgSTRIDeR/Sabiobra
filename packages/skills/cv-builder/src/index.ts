export {
  type BlockLine,
  type CvDraft,
  type DraftEdit,
  type DraftLine,
  type HeaderLine,
  type HeaderLineChange,
  type HeadingLine,
  deleteLine,
  draftFactNotes,
  editLine,
  insertLine,
  type LineText,
  restoreOriginal,
  startDraft,
} from './cv-draft';
export { fixedFactViolations } from './fixed-facts';
export { applyCvPatch, cvChanges, type BlockChange, type CvChanges, type CvOperation } from './cv-patch';
export { cvView, HEADLINE_ID, isFixedSection, parseBlockText, type CvView, type CvViewOptions, type ViewRef } from './cv-view';
export { type BaseCvCandidate, type BaseCvPick, type BaseCvScore, type JobRequirement, pickBaseCv } from './pick-base-cv';
export {
  buildTailorRequest,
  cvLengthChange,
  parseTailor,
  TAILOR_PROMPT_VERSION,
  type TailoredCv,
  type TailorInput,
  type TailorJob,
  tailorCv,
  tailorPrompt,
  withHeadline,
} from './tailor';
