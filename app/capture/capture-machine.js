/**
 * The photo flow on /capture as one explicit state machine.
 *
 *   idle ──pick──▶ cropping ──done──▶ preview ──analyze──▶ checking
 *     ▲               │  ▲               │  ▲                 │  │ ok
 *     │            cancel│ recrop        │  │ reject / fail   │  ▼
 *     └──reset/cancel────┘               │  └─────────────────┘ uploading ──▶ analyzing ──▶ done
 *                                        └── reset ──▶ idle                        │
 *                                                                      fail ───────┘ (back to preview)
 *
 * Only legal transitions change state; anything else returns the same state,
 * which is what stops a double-tap on Analyze from starting two uploads.
 * Pure: object URLs and network calls stay in the component.
 */
export const PHASE = Object.freeze({
  IDLE: "idle",
  CROPPING: "cropping",
  PREVIEW: "preview", // a cropped photo is ready to analyse
  CHECKING: "checking", // measuring photo quality before upload
  UPLOADING: "uploading",
  ANALYZING: "analyzing",
  DONE: "done",
});

export const initialState = Object.freeze({
  phase: PHASE.IDLE,
  rawImage: null, // object URL of the picked photo, kept so Crop can reopen it
  rawFile: null,
  preview: null, // object URL of the cropped photo
  file: null, // the cropped File that gets uploaded
  flipped: false,
  error: "",
  doneMessage: "",
});

/** Upload or analysis in flight (or finished and navigating away). */
export const isBusy = (phase) => phase === PHASE.UPLOADING || phase === PHASE.ANALYZING || phase === PHASE.DONE;

/** Progress-bar stage for the busy phases. */
export const scanStageOf = (phase) =>
  phase === PHASE.UPLOADING ? "upload" : phase === PHASE.ANALYZING ? "analyze" : phase === PHASE.DONE ? "done" : null;

const cleared = { rawImage: null, rawFile: null, preview: null, file: null, error: "", doneMessage: "" };

export function captureReducer(state, action) {
  const { phase } = state;
  switch (action.type) {
    case "pick": // a photo was chosen from camera or gallery
      if (phase !== PHASE.IDLE && phase !== PHASE.PREVIEW) return state;
      return { ...state, phase: PHASE.CROPPING, rawImage: action.url, rawFile: action.file, flipped: false, error: "" };

    case "recrop": // the Crop button on the preview
      if (phase !== PHASE.PREVIEW || !state.rawImage) return state;
      return { ...state, phase: PHASE.CROPPING };

    case "cropDone":
      if (phase !== PHASE.CROPPING) return state;
      return { ...state, phase: PHASE.PREVIEW, file: action.file, preview: action.url };

    case "cropCancel":
      if (phase !== PHASE.CROPPING) return state;
      // Back to the photo we already had, or all the way out if there was none.
      return state.preview && state.file ? { ...state, phase: PHASE.PREVIEW } : { ...state, ...cleared, phase: PHASE.IDLE };

    case "flip":
      if (phase !== PHASE.PREVIEW) return state;
      return { ...state, flipped: !state.flipped };

    case "reset": // cancel / "try a different photo"
      if (phase !== PHASE.PREVIEW) return state;
      return { ...state, ...cleared, phase: PHASE.IDLE };

    case "analyze": // Analyze pressed
      if (phase !== PHASE.PREVIEW || !state.file) return state;
      return { ...state, phase: PHASE.CHECKING, error: "" };

    case "rejected": // quality check says retake
      if (phase !== PHASE.CHECKING) return state;
      return { ...state, phase: PHASE.PREVIEW, error: action.message };

    case "uploadStart":
      if (phase !== PHASE.CHECKING) return state;
      return { ...state, phase: PHASE.UPLOADING };

    case "uploaded":
      if (phase !== PHASE.UPLOADING) return state;
      return { ...state, phase: PHASE.ANALYZING };

    case "succeeded":
      if (phase !== PHASE.ANALYZING) return state;
      return { ...state, phase: PHASE.DONE, doneMessage: action.message };

    case "failed": // upload or analysis failed: the photo stays, they can retry
      if (phase !== PHASE.UPLOADING && phase !== PHASE.ANALYZING) return state;
      return { ...state, phase: PHASE.PREVIEW, error: action.message };

    default:
      return state;
  }
}
