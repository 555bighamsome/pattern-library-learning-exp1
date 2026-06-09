const SIZE = 10;
const CELL_SIZE = 40;
const POINTS_MAX = 14; // 1 point per trial (25 trials total, Pattern-23 removed)

// Normalize condition string (only puzzleFirst is used now)
function normalizeCondition(condition) {
    return 'puzzleFirst';
}

// Initialize or retrieve experiment condition
function getExperimentCondition() {
    // Always use puzzleFirst condition (only one condition now)
    const condition = 'puzzleFirst';
    localStorage.setItem('experimentCondition', condition);
    return condition;
}

const appState = {
    currentTestIndex: 0,
    currentPattern: null,
    targetPattern: null,
    operationsHistory: [],
    workflowSelections: [],
    pendingBinaryOp: null,
    pendingUnaryOp: null,
    previewPattern: null,
    previewBackupPattern: null,
    pointsPerCorrect: 0,
    totalPoints: 0,
    favorites: [],
    inlinePreview: null,
    unaryPreviewState: null,
    unaryModeJustEntered: false,
    allTrialsData: [],
    trialStartTime: null,
    testOrder: [],
    shouldRandomize: false,
    currentTrialRecord: null,
    experimentCondition: getExperimentCondition()
    // Removed: previousTrialHistory, currentTrialHistory, isViewingPreviousTrial
    // (View Previous feature removed in cumulative history version)
};

const globalScope = typeof window !== 'undefined' ? window : globalThis;

const stateBindings = [
    'currentTestIndex',
    'currentPattern',
    'targetPattern',
    'operationsHistory',
    'workflowSelections',
    'pendingBinaryOp',
    'pendingUnaryOp',
    'previewPattern',
    'previewBackupPattern',
    'pointsPerCorrect',
    'totalPoints',
    'favorites',
    'inlinePreview',
    'unaryPreviewState',
    'unaryModeJustEntered',
    'allTrialsData',
    'trialStartTime',
    'testOrder',
    'shouldRandomize',
    'currentTrialRecord',
    'experimentCondition'
];

stateBindings.forEach((key) => {
    Object.defineProperty(globalScope, key, {
        configurable: false,
        enumerable: false,
        get() {
            return appState[key];
        },
        set(value) {
            appState[key] = value;
        }
    });
});

let tutorialMode = false;

export {
    SIZE,
    CELL_SIZE,
    POINTS_MAX,
    appState,
    stateBindings,
    globalScope,
    getExperimentCondition
};

export function isTutorialMode() {
    return tutorialMode;
}

export function setTutorialMode(value) {
    tutorialMode = Boolean(value);
}

export function checkTutorialProgress() {
    // no-op placeholder retained for legacy calls
}
