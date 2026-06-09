import {
    POINTS_MAX,
    appState,
    checkTutorialProgress,
    isTutorialMode,
    globalScope
} from './modules/state.js';
import { showToast } from './modules/toast.js';
import {
    geomDSL,
    transDSL,
    getOperationAbbreviation,
    formatOperationText,
    renderPattern,
    renderThumbnail,
    initializePrimitiveIcons
} from './modules/patterns.js';
import {
    testCases,
    shuffleArray,
    getTestCaseCount
} from './modules/testData.js';

// (favorites popup legacy removed)

appState.inlinePreview = createInlinePreviewState();
appState.unaryPreviewState = createUnaryPreviewState();

function updatePointsDisplay() {
    const el = document.getElementById('pointsValue');
    if (el) {
        el.textContent = String(totalPoints);
    }
}

function formatPoints(value) {
    return String(value);
}

function showCompletionModal() {
    const modal = document.getElementById('completionModal');
    if (!modal) return;
    
    const pointsEl = document.getElementById('finalPointsValue');
    if (pointsEl) {
        pointsEl.textContent = String(totalPoints);
    }
    const pointsMaxEl = document.getElementById('finalPointsMax');
    if (pointsMaxEl) {
        pointsMaxEl.textContent = String(POINTS_MAX);
    }
    
    // Set continue button (only puzzleFirst flow now)
    const continueBtn = document.getElementById('continueBtn');
    if (continueBtn) {
        continueBtn.innerHTML = '→ Continue';
        continueBtn.style.background = '#3b82f6';
    }
    
    modal.style.display = 'flex';
}

function saveTaskDataToLocalStorage() {
    try {
        // Store full data for analysis, but sanitize to reduce size.
        const sanitizedTrials = (Array.isArray(allTrialsData) ? allTrialsData : [])
            .map(sanitizeTrialRecord)
            .filter(Boolean);

        // Calculate task total duration
        const taskStartTime = parseInt(localStorage.getItem('taskStartTime') || '0', 10);
        const taskEndTime = Date.now();
        const taskTotalDuration = taskStartTime > 0 ? taskEndTime - taskStartTime : null;

        const payload = {
            trials: sanitizedTrials,
            summary: {
                totalTrials: sanitizedTrials.length,
                successfulTrials: sanitizedTrials.filter(t => t && t.success === true).length,
                taskStartTime: taskStartTime || null,
                taskEndTime: taskEndTime,
                taskTotalDuration: taskTotalDuration,  // milliseconds
                taskDurationSeconds: taskTotalDuration ? Math.floor(taskTotalDuration / 1000) : null  // seconds
            },
            completionTime: new Date().toISOString()
        };

        localStorage.setItem('taskExperimentData', JSON.stringify(payload));
        localStorage.setItem('taskCompletionTime', payload.completionTime);
    } catch (e) {
        console.error('Failed to save task data to localStorage:', e);
    }
}

function handleTaskContinue() {
    // Always persist task data before leaving this page.
    saveTaskDataToLocalStorage();

    // Continue to freeplay (only puzzleFirst flow now)
    enterFreePlayMode();
}

function sanitizeTrialRecord(trial) {
    if (!trial) return null;
    if (trial.metadata) {
        return {
            metadata: {
                randomized: !!trial.metadata.randomized,
                order: Array.isArray(trial.metadata.order) ? trial.metadata.order : []
            }
        };
    }

    const mapSteps = (steps = []) => steps.map(step => ({
        id: step.id,
        operation: step.operation,
        pattern: step.pattern,
        timestamp: step.timestamp,
        intervalFromLast: step.intervalFromLast,
        opFn: step.opFn,
        operands: step.operands
    }));

    const mapButtonActions = (actions = []) => actions.map(action => ({
        buttonType: action.buttonType,
        operation: action.operation,
        context: action.context,
        timestamp: action.timestamp
    }));

    const mapFavoriteActions = (actions = []) => actions.map(action => ({
        action: action.action,
        favoriteId: action.favoriteId,
        operation: action.operation,
        pattern: action.pattern,
        opFn: action.opFn,
        operands: action.operands,
        context: action.context,
        usedAs: action.usedAs,
        timestamp: action.timestamp
    }));

    const mapUndoActions = (actions = []) => actions.map(action => ({
        type: action.type,
        stepsCleared: action.stepsCleared,
        timestamp: action.timestamp
    }));

    const mapWorkflowActions = (actions = []) => actions.map(action => ({
        action: action.action,  // 'click', 'select', 'deselect', 'select_blocked', 'deselect_blocked'
        index: action.index,
        mode: action.mode,
        reason: action.reason,  // for blocked actions
        timestamp: action.timestamp
    }));

    const mapPreviewActions = (actions = []) => actions.map(action => ({
        action: action.action,  // 'confirm' or 'cancel'
        operationType: action.operationType,
        timestamp: action.timestamp
    }));

    return {
        trial: trial.trial,
        actualProblemIndex: trial.actualProblemIndex,
        testName: trial.testName,
        targetPattern: trial.targetPattern,
        steps: mapSteps(trial.steps),
        operations: Array.isArray(trial.operations) ? trial.operations : [],
        buttonClickActions: mapButtonActions(trial.buttonClickActions),
        favoriteActions: mapFavoriteActions(trial.favoriteActions),
        workflowActions: mapWorkflowActions(trial.workflowActions),
        previewActions: mapPreviewActions(trial.previewActions),
        undoActions: mapUndoActions(trial.undoActions),
        stepsCount: trial.stepsCount,
        timeSpent: trial.timeSpent,
        success: trial.success,
        submitted: trial.submitted,
        startedAt: trial.startedAt
    };
}

// Download only task data (when user skips free play)
function downloadTaskDataOnly() {
    // Download task data only
    const sanitizedTrials = allTrialsData
        .map(sanitizeTrialRecord)
        .filter(Boolean);

    const experimentData = {
        metadata: {
            experimentName: 'Pattern DSL Experiment (Task Only)',
            completionTime: new Date().toISOString(),
            browserInfo: {
                language: navigator.language
            },
            includesFreePlay: false
        },
        taskData: {
            trials: sanitizedTrials,
            summary: {
                totalTrials: sanitizedTrials.length,
                successfulTrials: sanitizedTrials.filter(t => t && t.success === true).length
            }
        }
    };

    const jsonString = JSON.stringify(experimentData, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
    link.download = `pattern_experiment_task_only_${timestamp}.json`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
    
    showToast('Task data downloaded!', 'success', 2000);
}

// Normalize condition string (only puzzleFirst used now)
function normalizeCondition(condition) {
    return 'puzzleFirst';
}

// Save task data to localStorage before entering free play
function enterFreePlayMode() {
    console.log('enterFreePlayMode called');
    
    // Save task data to localStorage for later combination
    saveTaskDataToLocalStorage();
    
    // Clear helpers when switching from puzzle to freeplay
    localStorage.setItem('clearFavoritesOnLoad', 'true');
    
    console.log('Redirecting to freeplay...');
    window.location.href = 'freeplay.html';
}

// Completion modal button uses an inline onclick attribute in HTML.
// Expose a stable global so it works regardless of module scoping.
window.handleTaskContinue = handleTaskContinue;
window.handleTaskCompletion = handleTaskContinue;

function downloadExperimentData() {
    const sanitizedTrials = allTrialsData
        .map(sanitizeTrialRecord)
        .filter(Boolean);

    // Task data only (will be combined with freeplay later in freeplay.js)
    const experimentData = {
        metadata: {
            experimentName: 'Pattern DSL Experiment',
            completionTime: new Date().toISOString(),
            browserInfo: {
                language: navigator.language
            }
        },
        trials: sanitizedTrials,
        summary: {
            successfulTrials: sanitizedTrials.filter(t => t && t.success === true).length
        }
    };

    // Convert to JSON string with formatting
    const jsonString = JSON.stringify(experimentData, null, 2);
    
    // Create blob and download
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    
    // Generate filename with timestamp
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
    link.download = `pattern_experiment_data_${timestamp}.json`;
    link.href = url;
    
    // Trigger download
    document.body.appendChild(link);
    link.click();
    
    // Cleanup
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    showToast('Data downloaded successfully!', 'success', 2000);
}

// Make function globally accessible
globalScope.downloadExperimentData = downloadExperimentData;

// --- TUTORIAL STATE (removed) ---
// Keep minimal stubs so the rest of the code can call without effects.
// --- FAVORITES SYSTEM (persist across trials and pages) ---
// Store snapshots, not indices, so favorites survive when operationsHistory resets between trials
// favorites: Array<{ id: string, pattern: number[][], op?: string, meta?: { opFn?: string, operands?: { a?: number[][], b?: number[][], input?: number[][] } }, createdAt: number }>

// Load favorites from localStorage
function loadFavoritesFromStorage() {
    try {
        const stored = localStorage.getItem('patternHelpers');
        if (stored) {
            return JSON.parse(stored);
        }
    } catch (e) {
        console.warn('Failed to load favorites from localStorage:', e);
    }
    return [];
}

// Save favorites to localStorage
function saveFavoritesToStorage() {
    try {
        localStorage.setItem('patternHelpers', JSON.stringify(favorites));
    } catch (e) {
        console.warn('Failed to save favorites to localStorage:', e);
    }
}

function patternsEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        const ra = a[i], rb = b[i];
        if (!ra || !rb || ra.length !== rb.length) return false;
        for (let j = 0; j < ra.length; j++) {
            if (ra[j] !== rb[j]) return false;
        }
    }
    return true;
}

// Calculate visual features of a pattern for cognitive analysis
function isPatternFavorited(pattern) {
    return favorites.some(f => patternsEqual(f.pattern, pattern));
}

function addFavoriteFromEntry(entry) {
    if (!entry || !entry.pattern) return;
    const pattern = entry.pattern;
    if (isPatternFavorited(pattern)) return; // no duplicates
    const id = `fav_${Date.now()}_${Math.floor(Math.random()*1000)}`;
    const snapshot = {
        id,
        pattern: JSON.parse(JSON.stringify(pattern)),
        op: entry.operation || '',
        meta: {
            opFn: entry.opFn || undefined,
            operands: entry.operands ? {
                a: entry.operands.a ? JSON.parse(JSON.stringify(entry.operands.a)) : undefined,
                b: entry.operands.b ? JSON.parse(JSON.stringify(entry.operands.b)) : undefined,
                input: entry.operands.input ? JSON.parse(JSON.stringify(entry.operands.input)) : undefined
            } : undefined
        },
        createdAt: Date.now()
    };
    favorites.push(snapshot);
    saveFavoritesToStorage(); // Persist to localStorage
    
    // Record favorite action for cognitive analysis with complete pattern data
    if (currentTrialRecord) {
        if (!currentTrialRecord.favoriteActions) {
            currentTrialRecord.favoriteActions = [];
        }
        
        currentTrialRecord.favoriteActions.push({
            action: 'add',
            favoriteId: id,
            operation: entry.operation,
            pattern: JSON.parse(JSON.stringify(pattern)), // Complete 10x10 matrix
            opFn: entry.opFn,
            operands: entry.operands ? {
                a: entry.operands.a ? JSON.parse(JSON.stringify(entry.operands.a)) : undefined,
                b: entry.operands.b ? JSON.parse(JSON.stringify(entry.operands.b)) : undefined,
                input: entry.operands.input ? JSON.parse(JSON.stringify(entry.operands.input)) : undefined
            } : undefined,
            timestamp: Date.now()
        });
    }
}

function removeFavoriteById(id) {
    // Record favorite removal for cognitive analysis
    if (currentTrialRecord) {
        if (!currentTrialRecord.favoriteActions) {
            currentTrialRecord.favoriteActions = [];
        }
        currentTrialRecord.favoriteActions.push({
            action: 'remove',
            favoriteId: id,
            timestamp: Date.now()
        });
    }
    
    favorites = favorites.filter(f => f.id !== id);
    saveFavoritesToStorage(); // Persist to localStorage
}

function toggleFavoriteFromWorkflow(idx) {
    const entry = operationsHistory[idx];
    if (!entry || !entry.pattern) return;
    if (isPatternFavorited(entry.pattern)) {
        // remove the first matching favorite by pattern
        const found = favorites.find(f => patternsEqual(f.pattern, entry.pattern));
        if (found) removeFavoriteById(found.id);
    } else {
        addFavoriteFromEntry(entry);
    }
    renderWorkflow();
    checkTutorialProgress();
}

// Helpers header '+' action: favorite the latest step if available
function addLastToFavorites() {
    if (!operationsHistory || operationsHistory.length === 0) {
        showToast('No steps yet. Perform an operation first.', 'warning');
        return;
    }
    const idx = operationsHistory.length - 1;
    const entry = operationsHistory[idx];
    if (!entry || !entry.pattern) {
        showToast('Nothing to favorite.', 'warning');
        return;
    }
    if (isPatternFavorited(entry.pattern)) {
        showToast('Already in favorites.', 'info');
        return;
    }
    addFavoriteFromEntry(entry);
    renderFavoritesShelf();
    showToast('Added latest step to helpers.', 'info');
}

function getFavoritePatterns() {
    // return shallow copy to avoid external mutation
    return favorites.slice();
}

// --- END FAVORITES SYSTEM ---
// --- FAVORITES SHELF RENDERING & CONTROLS ---
function renderFavoritesShelf() {
    const shelf = document.getElementById('favoritesShelf');
    if (!shelf) return;
    shelf.innerHTML = '';
    const list = getFavoritePatterns();
    if (list.length === 0) {
        shelf.innerHTML = '<div class="helpers-empty">Favorite a step to reuse it here.</div>';
        return;
    }

    // Render favorites as minimalist primitive-style buttons with delete option
    list.forEach(fav => {
        const { id, pattern } = fav;
        
        // Wrapper for button + delete button
        const wrapper = document.createElement('div');
        wrapper.className = 'helper-item-wrapper';
        wrapper.style.position = 'relative';
        wrapper.style.display = 'inline-block';
        
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'primitive-btn helper-primitive';
        btn.title = 'Use from helpers';
        const iconSpan = document.createElement('span');
        iconSpan.className = 'btn-icon';
        const icon = renderThumbnail(pattern, 3.5);
        iconSpan.appendChild(icon);
        btn.appendChild(iconSpan);
        btn.addEventListener('click', () => useFavoritePattern(id, pattern));
        btn.addEventListener('keydown', (evt) => {
            if (evt.key === 'Enter' || evt.key === ' ') {
                evt.preventDefault();
                useFavoritePattern(id, pattern);
            }
        });
        
        // Delete button (always visible)
        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'helper-delete-btn';
        deleteBtn.innerHTML = '×';
        deleteBtn.title = 'Remove from helpers';
        deleteBtn.style.cssText = 'position:absolute;top:-4px;right:-4px;width:18px;height:18px;border-radius:50%;background:#ef4444;color:white;border:none;cursor:pointer;font-size:14px;line-height:1;padding:0;z-index:10;';
        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            removeFavoriteById(id);
            renderFavoritesShelf();
            renderWorkflow();
        });
        
        wrapper.appendChild(btn);
        wrapper.appendChild(deleteBtn);
        shelf.appendChild(wrapper);
    });
}

function useFavoritePattern(id, pattern) {
    // Find the favorite metadata for complete logging
    const favorite = favorites.find(f => f.id === id);
    
    // Record favorite usage for cognitive analysis with complete pattern data
    if (currentTrialRecord) {
        if (!currentTrialRecord.favoriteActions) {
            currentTrialRecord.favoriteActions = [];
        }
        
        const context = pendingBinaryOp ? 'binary' : (pendingUnaryOp ? 'unary' : 'none');
        
        currentTrialRecord.favoriteActions.push({
            action: 'use',
            favoriteId: id,
            context: context,
            operation: favorite ? favorite.op : undefined,
            pattern: JSON.parse(JSON.stringify(pattern)), // Complete 10x10 matrix being reused
            opFn: favorite && favorite.meta ? favorite.meta.opFn : undefined,
            operands: favorite && favorite.meta && favorite.meta.operands ? {
                a: favorite.meta.operands.a ? JSON.parse(JSON.stringify(favorite.meta.operands.a)) : undefined,
                b: favorite.meta.operands.b ? JSON.parse(JSON.stringify(favorite.meta.operands.b)) : undefined,
                input: favorite.meta.operands.input ? JSON.parse(JSON.stringify(favorite.meta.operands.input)) : undefined
            } : undefined,
            usedAs: context === 'binary' ? (inlinePreview.aPattern ? 'operandB' : 'operandA') : (context === 'unary' ? 'unaryInput' : 'unknown'),
            timestamp: Date.now()
        });
    }
    
    let filled = null;
    if (pendingBinaryOp) {
        const { aSource, bSource } = resolveBinaryOperandSources();
        if (!aSource) {
            inlinePreview.aPattern = pattern;
            inlinePreview.aIndex = null;
            inlinePreview.aFromFavorite = true; // Mark that operand A came from favorites
            filled = 'a';
        } else if (!bSource) {
            inlinePreview.bPattern = pattern;
            inlinePreview.bIndex = null;
            inlinePreview.bFromFavorite = true; // Mark that operand B came from favorites
            filled = 'b';
        } else {
            showToast('Both operands are already selected.', 'warning');
            return;
        }
        createBinaryPreview();
        renderWorkflow();
        updateAllButtonStates();
        // visual pulse on corresponding operand box and toast
        if (filled) {
            pulseOperandBox(filled);
            showToast(`Filled operand ${filled.toUpperCase()} from Favorites`, 'info', 1600);
        }
        renderFavoritesShelf();
    } else if (pendingUnaryOp) {
        unaryPreviewState.source = {
            type: 'favorite',
            index: null,
            pattern: pattern,
            origin: 'favorite'
        };
        unaryModeJustEntered = false;
        workflowSelections = [];
        createUnaryPreview();
        renderWorkflow();
        updateAllButtonStates();
        pulseOperandBox('u');
        showToast('Filled unary input from Favorites', 'info', 1600);
        renderFavoritesShelf();
    } else {
        showToast('⚠️ Please select an operation (binary or unary) before using a helper.', 'warning');
    }
    checkTutorialProgress();
    if (!pendingBinaryOp && !pendingUnaryOp) {
        renderFavoritesShelf();
    }
}

function pulseOperandBox(which) {
    let el = null;
    if (which === 'a') el = document.getElementById('binaryOperandA');
    else if (which === 'b') el = document.getElementById('binaryOperandB');
    else el = document.getElementById('unaryOperandBox');
    if (!el) return;
    const cls = which === 'a' ? 'operand-pulse-a' : which === 'b' ? 'operand-pulse-b' : 'operand-pulse-u';
    el.classList.remove('operand-pulse-a', 'operand-pulse-b', 'operand-pulse-u');
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), 700);
}

// --- END FAVORITES SHELF RENDERING & CONTROLS ---
function createInlinePreviewState() {
    return {
        op: null,
        aIndex: null,
        bIndex: null,
        aPattern: null, // temp operand from primitives (not logged)
        bPattern: null,
        aFromFavorite: false, // track if operand A came from favorites
        bFromFavorite: false  // track if operand B came from favorites
    };
}

function resetInlinePreviewState() {
    inlinePreview = createInlinePreviewState();
}

function createUnaryPreviewState() {
    return {
        op: null,
        source: null // { type: 'primitive'|'history'|'workspace', index: number|null, pattern }
    };
}

function resetUnaryPreviewState() {
    unaryPreviewState = createUnaryPreviewState();
}

function setWorkspaceGlow(isActive) {
    const workspaceEl = document.getElementById('workspace');
    if (!workspaceEl) return;
    if (isActive) {
        workspaceEl.classList.add('preview-glow');
    } else {
        workspaceEl.classList.remove('preview-glow');
    }
}

function resolveBinaryOperandSources() {
    const sources = [];

    if (inlinePreview.aPattern) {
        sources.push({ slot: 'a', type: 'primitive', pattern: inlinePreview.aPattern, index: null, origin: 'aPattern' });
    }
    if (inlinePreview.bPattern) {
        sources.push({ slot: 'b', type: 'primitive', pattern: inlinePreview.bPattern, index: null, origin: 'bPattern' });
    }
    if (typeof inlinePreview.aIndex === 'number' && operationsHistory[inlinePreview.aIndex]) {
        sources.push({ slot: 'a', type: 'history', pattern: operationsHistory[inlinePreview.aIndex].pattern, index: inlinePreview.aIndex, origin: 'aIndex' });
    }
    if (typeof inlinePreview.bIndex === 'number' && operationsHistory[inlinePreview.bIndex]) {
        sources.push({ slot: 'b', type: 'history', pattern: operationsHistory[inlinePreview.bIndex].pattern, index: inlinePreview.bIndex, origin: 'bIndex' });
    }

    workflowSelections
        // 工作流选择按点击顺序记录在数组中，保留顺序即可
        .slice()
        .forEach(idx => {
            if (typeof idx !== 'number' || !operationsHistory[idx]) return;
            const already = sources.some(src => src.type === 'history' && src.index === idx);
            if (!already) {
                sources.push({ slot: null, type: 'history', pattern: operationsHistory[idx].pattern, index: idx, origin: 'selection' });
            }
        });

    let aSource = sources.find(src => src.slot === 'a');
    let bSource = sources.find(src => src.slot === 'b');

    const remaining = sources.filter(src => src !== aSource && src !== bSource);
    if (!aSource && remaining.length) {
        aSource = remaining.shift();
    }
    if (!bSource && remaining.length) {
        bSource = remaining.shift();
    }

    // If only one operand is available, always place it in the left slot
    if (!aSource && bSource) {
        aSource = bSource;
        bSource = null;
    }

    return { aSource, bSource };
}

function resolveUnaryOperandSource() {
    if (unaryPreviewState.source) {
        return unaryPreviewState.source;
    }
    // If unary mode was just entered, don't auto-populate the operand; require explicit user action
    if (unaryModeJustEntered) {
        return null;
    }

    if (workflowSelections.length > 0) {
        const idx = workflowSelections[0];
        if (typeof idx === 'number' && operationsHistory[idx]) {
            return {
                type: 'history',
                index: idx,
                pattern: operationsHistory[idx].pattern,
                origin: 'selection'
            };
        }
    }

    const lastIdx = operationsHistory.length - 1;
    if (lastIdx >= 0 && operationsHistory[lastIdx]) {
        return {
            type: 'history',
            index: lastIdx,
            pattern: operationsHistory[lastIdx].pattern,
            origin: 'implicit-last'
        };
    }

    if (currentPattern) {
        return {
            type: 'workspace',
            index: null,
            pattern: currentPattern,
            origin: 'workspace'
        };
    }

    return {
        type: 'workspace',
        index: null,
        pattern: geomDSL.blank(),
        origin: 'workspace'
    };
}
// preview removed; operations commit immediately

function startExperiment() {
    allTrialsData = [];
    
    // Record task start time for duration calculation
    const taskStartTime = Date.now();
    localStorage.setItem('taskStartTime', String(taskStartTime));
    
    // No randomization option in task page - can be added as URL parameter if needed
    const urlParams = new URLSearchParams(window.location.search);
    const shouldRandomize = urlParams.get('randomize') === 'true';
    
    testOrder = Array.from({length: getTestCaseCount()}, (_, i) => i);
    if (shouldRandomize) {
        testOrder = shuffleArray(testOrder);
    }

    const totalTrials = testOrder.length;
    pointsPerCorrect = 1; // 1 point per correct trial
    totalPoints = 0;
    updatePointsDisplay();
    
    allTrialsData.push({
        metadata: {
            randomized: shouldRandomize,
            order: testOrder,
            pointsPerTask: pointsPerCorrect,
            totalTasks: totalTrials,
            taskStartTime: taskStartTime
        }
    });
    
    loadTrial(0);
}

function loadTrial(index) {
    // ensure testOrder exists; fall back to sequential indices if not set
    if (!Array.isArray(testOrder) || testOrder.length === 0) {
        testOrder = Array.from({ length: getTestCaseCount() }, (_, i) => i);
    }
    const total = testOrder.length;
    // clamp index into valid range
    const clamped = Math.max(0, Math.min(index, total - 1));
    // set the current test index so UI and state remain consistent
    currentTestIndex = clamped;
    const actualIndex = testOrder[currentTestIndex];
    targetPattern = testCases[actualIndex].generate();
    renderPattern(targetPattern, 'targetPattern');
    // clear workspace and workflow/log for the new trial
    resetWorkspace();
    // start with a blank canvas in the workspace by default (do not log blank)
    currentPattern = geomDSL.blank();
    renderPattern(currentPattern, 'workspace', {
        diffMode: pendingBinaryOp,
        basePattern: previewBackupPattern?.pattern
    });
    trialStartTime = Date.now();
    // create a detailed trial record and push to allTrialsData
    currentTrialRecord = {
        trial: currentTestIndex + 1,
        actualProblemIndex: actualIndex,
        testName: testCases[actualIndex].name,
        targetPattern: JSON.parse(JSON.stringify(targetPattern)), // Save target pattern for analysis
        steps: [], // will be populated by addOperation
        operations: [], // summary operation strings
        stepsCount: 0,
        timeSpent: 0,
        success: null,
        submitted: false,
        pointsEarned: 0,
        pointsAwarded: 0,
        startedAt: trialStartTime
    };
    allTrialsData.push(currentTrialRecord);
    
    updateProgressUI(currentTestIndex);

    // 移除默认的 add(blank, operandB) 预览
    // if (!isTutorialMode()) {
    //     seedAddPreviewWithBlankOperand();
    // }
}

// Helper: update progress UI elements consistently from one place
function updateProgressUI(index) {
    const idx = index;
    const total = (Array.isArray(testOrder) && testOrder.length > 0) ? testOrder.length : getTestCaseCount();
    const currentEl = document.getElementById('currentTrial');
    const totalEl = document.getElementById('totalTrials');
    const targetEl = document.getElementById('targetNumber');
    const pctEl = document.getElementById('percentComplete');
    const fillEl = document.getElementById('progressFill');
    
    if (currentEl) {
        currentEl.textContent = idx + 1;
    }
    if (totalEl) {
        totalEl.textContent = total;
    }
    if (targetEl) {
        targetEl.textContent = idx + 1;
    }
    if (pctEl) {
        const pct = Math.round(((idx + 1) / total) * 100) + '%';
        pctEl.textContent = pct;
    }
    if (fillEl) {
        const width = ((idx + 1) / total * 100) + '%';
        fillEl.style.width = width;
    }
}

function getTotalTrials() {
    return (Array.isArray(testOrder) && testOrder.length > 0) ? testOrder.length : getTestCaseCount();
}

// Helper function to record button clicks for cognitive analysis
function logButtonClick(buttonType, operationName, context = {}) {
    if (!currentTrialRecord) return;
    if (!currentTrialRecord.buttonClickActions) {
        currentTrialRecord.buttonClickActions = [];
    }
    currentTrialRecord.buttonClickActions.push({
        buttonType,  // 'primitive', 'transform', 'binary'
        operation: operationName,
        context,  // { currentMode, hasPreview, etc. }
        timestamp: Date.now()
    });
}

function applyPrimitive(name) {
    // Log button click for cognitive analysis
    logButtonClick('primitive', name, {
        pendingBinary: !!pendingBinaryOp,
        pendingUnary: !!pendingUnaryOp
    });

    // Primitives provide operands for pending operations (binary or unary)
    if (!pendingBinaryOp && !pendingUnaryOp) {
        showToast('⚠️ Please select an operation (binary or unary) before choosing a primitive.', 'warning');
        return;
    }

    const pat = geomDSL[name]();

    if (pendingBinaryOp) {
        const { aSource, bSource } = resolveBinaryOperandSources();
        // If two operands are already selected, do not replace them.
        if (aSource && bSource) {
            showToast('Two operands are already selected. Reset or confirm the current operation before adding another.', 'warning');
            return;
        }

        if (!aSource) {
            inlinePreview.aPattern = pat;
            inlinePreview.aIndex = null;
        } else if (!bSource) {
            inlinePreview.bPattern = pat;
            inlinePreview.bIndex = null;
        }
        createBinaryPreview();
    } else if (pendingUnaryOp) {
        console.debug('applyPrimitive: setting unary operand from primitive', name);
        unaryPreviewState.source = {
            type: 'primitive',
            index: null,
            pattern: pat,
            origin: 'primitive'
        };
        // explicit operand provided
        unaryModeJustEntered = false;
        workflowSelections = [];
        createUnaryPreview();
    }

    renderWorkflow();
    updateAllButtonStates();
    checkTutorialProgress();
}

function selectUnaryOp(name) {
    // Log button click for cognitive analysis
    logButtonClick('transform', name, {
        wasActive: pendingUnaryOp === name,
        previousOp: pendingUnaryOp
    });

    const wasActive = pendingUnaryOp === name;

    if (pendingBinaryOp) {
        pendingBinaryOp = null;
        previewPattern = null;
        previewBackupPattern = null;
        resetInlinePreviewState();
    }

    if (workflowSelections.length > 1) {
        workflowSelections = workflowSelections.slice(0, 1);
    }

    if (wasActive) {
        clearUnaryPreview();
        renderWorkflow();
        return;
    }

    pendingUnaryOp = name;
    resetUnaryPreviewState();
    unaryPreviewState.op = name;
    // mark that unary mode was just entered — operand must be provided explicitly
    unaryModeJustEntered = true;
    previewPattern = null;
    previewBackupPattern = null;
    setWorkspaceGlow(false);

    // createUnaryPreview will return no preview until an explicit operand is provided
    createUnaryPreview();
    renderWorkflow();
    updateAllButtonStates();
    updateInlinePreviewPanel();
    checkTutorialProgress();
}

function applyTransform(name) {
    selectUnaryOp(name);
}

function addOperation(op, metadata = {}) {
    // default: simple operation entry
    const now = Date.now();
    const lastTimestamp = operationsHistory.length > 0 
        ? operationsHistory[operationsHistory.length - 1].timestamp 
        : trialStartTime;
    const interval = now - lastTimestamp;
    
    const entry = {
        operation: op,
        pattern: JSON.parse(JSON.stringify(currentPattern)),
        timestamp: now,
        intervalFromLast: interval  // Time since last operation (ms)
    };
    operationsHistory.push(entry);
    // also append a step record into the current trial record if present
    if (currentTrialRecord) {
        const stepEntry = {
            id: `s${Date.now()}_${Math.floor(Math.random()*1000)}`,
            operation: op,
            pattern: JSON.parse(JSON.stringify(currentPattern)),
            timestamp: now,
            intervalFromLast: interval,  // Time since last operation (ms)
            // Save structured operation information for cognitive analysis
            opFn: metadata.opFn || undefined,
            operands: metadata.operands ? {
                a: metadata.operands.a ? JSON.parse(JSON.stringify(metadata.operands.a)) : undefined,
                b: metadata.operands.b ? JSON.parse(JSON.stringify(metadata.operands.b)) : undefined,
                input: metadata.operands.input ? JSON.parse(JSON.stringify(metadata.operands.input)) : undefined
            } : undefined
        };
        currentTrialRecord.steps.push(stepEntry);
        currentTrialRecord.operations.push(op);
        currentTrialRecord.stepsCount = currentTrialRecord.steps.length;
    }
    updateOperationsLog();
    updateAllButtonStates();
    checkTutorialProgress();
}

function updateOperationsLog() {
    renderWorkflow();
}

// Lightweight update: only refresh selection highlights without rebuilding DOM
function updateWorkflowSelectionHighlight() {
    const workflow = document.getElementById('operationsLog');
    if (!workflow) return;
    
    const entries = workflow.querySelectorAll('.operation-thumb');
    entries.forEach((entry, idx) => {
        if (workflowSelections.includes(idx)) {
            entry.classList.add('selected');
        } else {
            entry.classList.remove('selected');
        }
        
        // Update selection badges
        const existingBadge = entry.querySelector('.selection-badge');
        if (existingBadge) {
            existingBadge.remove();
        }
        
        const selPos = workflowSelections.indexOf(idx);
        if (selPos !== -1) {
            const badge = document.createElement('div');
            badge.className = 'selection-badge';
            badge.textContent = (selPos + 1).toString();
            entry.appendChild(badge);
        }
    });
    
    updateInlinePreviewPanel();
}

function renderWorkflow() {
    const workflow = document.getElementById('operationsLog');
    if (!workflow) return;
    workflow.innerHTML = '';
    if (operationsHistory.length === 0) {
        workflow.innerHTML = '<span style="color: #9ca3af; font-size: 0.85rem;">Waiting for operations...</span>';
        return;
    }

    operationsHistory.forEach((item, idx) => {
        const entry = document.createElement('div');
        entry.className = 'operation-thumb';
        if (workflowSelections.includes(idx)) entry.classList.add('selected');

        // --- FAVORITE UI: add-plus button (more visible) and favorited badge ---
        if (!isPatternFavorited(item.pattern)) {
            const favBtn = document.createElement('button');
            favBtn.className = 'favorite-btn favorite-add-btn';
            favBtn.title = 'Add to favorites';
            favBtn.textContent = '+';
            favBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleFavoriteFromWorkflow(idx);
                checkTutorialProgress();
            });
            entry.appendChild(favBtn);
        } else {
            const badge = document.createElement('div');
            badge.className = 'favorite-badge';
            badge.title = 'Favorited';
            badge.textContent = '★';
            entry.appendChild(badge);
        }
        // --- END FAVORITE UI ---

        // No automatic highlighting - only show selected items in blue
        const opText = item.operation || '';

        entry.onclick = () => onWorkflowClick(idx);

        // If operation is in function format like 'add(selected)' or 'add(W1,W2)'
        const binaryMatch = opText.match(/^(add|subtract|overlap)\((.*)\)$/);
        const unaryOps = new Set(['invert', 'reflect_horizontal', 'reflect_vertical', 'reflect_diag']);
        const isUnary = item.opFn && unaryOps.has(item.opFn);
        if (binaryMatch) {
            // 表达式渲染：结果缩略图 + 灰底表达式 token（op( A , B )）
            const fn = binaryMatch[1];
            const svgWrap = document.createElement('div');
            // Use preview-style operand box for result thumbnail
            svgWrap.className = 'operand-box program-result';
            const resultSvg = renderThumbnail(item.pattern, 4);
            svgWrap.appendChild(resultSvg);
            // Click on SVG should trigger the same selection logic as clicking the row

            // 表达式 token 区
            const expr = document.createElement('div');
            expr.className = 'program-expr';
            const opTok = document.createElement('span');
            opTok.className = 'program-expr-op';
            opTok.textContent = getOperationAbbreviation(fn) + '(';
            expr.appendChild(opTok);
            // A operand thumb (reuse preview operand-box style)
            const aTok = document.createElement('div');
            aTok.className = 'operand-box program-operand';
            const aSvg = renderThumbnail(item.operands?.a || item.pattern, 3.5);
            aTok.appendChild(aSvg);
            expr.appendChild(aTok);
            const comma = document.createElement('span');
            comma.className = 'program-expr-comma';
            comma.textContent = ', ';
            expr.appendChild(comma);
            // B operand thumb
            const bTok = document.createElement('div');
            bTok.className = 'operand-box program-operand';
            const bSvg = renderThumbnail(item.operands?.b || item.pattern, 3.5);
            bTok.appendChild(bSvg);
            expr.appendChild(bTok);
            const closeTok = document.createElement('span');
            closeTok.className = 'program-expr-close';
            closeTok.textContent = ')';
            expr.appendChild(closeTok);

            // prepend line number
            const num = document.createElement('div');
            num.className = 'line-number';
            num.textContent = (idx + 1).toString();
            entry.appendChild(num);
            entry.appendChild(svgWrap);
            entry.appendChild(expr);
        } else if (isUnary) {
            const svgWrap = document.createElement('div');
            svgWrap.className = 'operand-box program-result';
            const resultSvg = renderThumbnail(item.pattern, 4);
            svgWrap.appendChild(resultSvg);
            // Click on SVG should trigger the same selection logic as clicking the row

            const expr = document.createElement('div');
            expr.className = 'program-expr';
            const opTok = document.createElement('span');
            opTok.className = 'program-expr-op';
            const unaryName = item.opFn || opText.replace(/\(.*$/, '');
            opTok.textContent = getOperationAbbreviation(unaryName) + '(';
            expr.appendChild(opTok);

            const operandTok = document.createElement('div');
            operandTok.className = 'operand-box program-operand';
            const operandPattern = item.operands?.input || item.pattern;
            const operandSvg = renderThumbnail(operandPattern, 3.5);
            operandTok.appendChild(operandSvg);
            expr.appendChild(operandTok);

            const labelInside = opText.match(/^[^\(]+\((.*)\)$/);
            const labelText = labelInside ? labelInside[1] : '';
            if (labelText && labelText.trim().length > 0 && labelText !== '•') {
                const labelSpan = document.createElement('span');
                labelSpan.className = 'program-expr-label';
                labelSpan.textContent = labelText;
                expr.appendChild(labelSpan);
            }

            const closeTok = document.createElement('span');
            closeTok.className = 'program-expr-close';
            closeTok.textContent = ')';
            expr.appendChild(closeTok);

            const num = document.createElement('div');
            num.className = 'line-number';
            num.textContent = (idx + 1).toString();
            entry.appendChild(num);
            entry.appendChild(svgWrap);
            entry.appendChild(expr);
        } else {
            const svgWrap = document.createElement('div');
            svgWrap.className = 'operand-box program-result';
            // Render primitive result using the same preview-style box
            const thumbSvg = renderThumbnail(item.pattern, 4);
            svgWrap.appendChild(thumbSvg);
            // Click on SVG should trigger the same selection logic as clicking the row

            const label = document.createElement('div');
            label.className = 'thumb-label';
            label.textContent = formatOperationText(item.operation);

            // prepend line number badge
            const num = document.createElement('div');
            num.className = 'line-number';
            num.textContent = (idx + 1).toString();
            entry.appendChild(num);

            entry.appendChild(svgWrap);
            entry.appendChild(label);
        }

        // If this entry is selected, show selection badge with its order (1 or 2)
        const selPos = workflowSelections.indexOf(idx);
        if (selPos !== -1) {
            const badge = document.createElement('div');
            badge.className = 'selection-badge';
            badge.textContent = (selPos + 1).toString();
            entry.appendChild(badge);
        }

        workflow.appendChild(entry);
    });
    // ensure button states are synchronized with current workflow
    updateAllButtonStates();
    // also refresh inline preview UI state
    updateInlinePreviewPanel();
    renderFavoritesShelf();
    checkTutorialProgress();
}

function onWorkflowClick(idx) {
    // Record workflow interaction for cognitive navigation analysis
    if (currentTrialRecord) {
        if (!currentTrialRecord.workflowActions) {
            currentTrialRecord.workflowActions = [];
        }
        currentTrialRecord.workflowActions.push({
            action: 'click',
            index: idx,
            mode: pendingBinaryOp ? 'binary' : (pendingUnaryOp ? 'unary' : 'normal'),
            timestamp: Date.now()
        });
    }
    
    // In binary mode: toggle selection for operands
    // In normal mode: load pattern and clear old selections
    
    if (pendingBinaryOp) {
        // Binary mode: select this item as operand
        toggleWorkflowSelection(idx);
        
        // Recompute preview using any combination of operands
        createBinaryPreview();
        
        updateAllButtonStates();
    } else if (pendingUnaryOp) {
        if (!operationsHistory[idx] || !operationsHistory[idx].pattern) {
            return;
        }
        console.debug('onWorkflowClick: setting unary operand from workflow index', idx);
        workflowSelections = [idx];
        unaryPreviewState.source = {
            type: 'history',
            index: idx,
            pattern: JSON.parse(JSON.stringify(operationsHistory[idx].pattern)),
            origin: 'selection'
        };
        // explicit operand provided
        unaryModeJustEntered = false;
        // Optimized: only update selection state, don't rebuild entire workflow
        updateWorkflowSelectionHighlight();
        createUnaryPreview();
        // updateAllButtonStates already called in renderWorkflow via createUnaryPreview
    } else {
        // Normal mode: toggle selection - click to select, click again to deselect
        if (operationsHistory[idx] && operationsHistory[idx].pattern) {
            // Check if this item is already selected
            const isAlreadySelected = workflowSelections.length === 1 && workflowSelections[0] === idx;
            
            if (isAlreadySelected) {
                // Deselect: clear selection and clear YOUR PATTERN display
                workflowSelections = [];
                currentPattern = null;
                // Clear the workspace canvas
                const workspace = document.getElementById('workspace');
                if (workspace) workspace.innerHTML = '';
                renderWorkflow();
            } else {
                // Select: load pattern and mark as selected
                currentPattern = JSON.parse(JSON.stringify(operationsHistory[idx].pattern));
                renderPattern(currentPattern, 'workspace');
                
                // Mark this item as selected (for transform labeling)
                workflowSelections = [idx];
                renderWorkflow();
            }
        }
    }
}

function toggleWorkflowSelection(idx) {
    const pos = workflowSelections.indexOf(idx);
    const isCurrentlySelected = pos !== -1;
    
    // Check if this action will be blocked before recording
    if (isCurrentlySelected && (pendingBinaryOp || pendingUnaryOp)) {
        // In operation mode, don't allow deselecting operands - use Reset instead
        showToast('Cannot deselect operand. Use ⟲ Reset to cancel the operation.', 'warning');
        // Record the attempted (but blocked) deselect action
        if (currentTrialRecord) {
            if (!currentTrialRecord.workflowActions) {
                currentTrialRecord.workflowActions = [];
            }
            currentTrialRecord.workflowActions.push({
                action: 'deselect_blocked',
                index: idx,
                mode: pendingBinaryOp ? 'binary' : 'unary',
                currentSelections: [...workflowSelections],
                timestamp: Date.now()
            });
        }
        return;
    }
    
    // Check if selection will be blocked (too many operands)
    if (!isCurrentlySelected && pendingBinaryOp && workflowSelections.length >= 2) {
        showToast('Two operands are already selected. Use ⟲ Reset to cancel the operation.', 'warning');
        // Record the attempted (but blocked) selection
        if (currentTrialRecord) {
            if (!currentTrialRecord.workflowActions) {
                currentTrialRecord.workflowActions = [];
            }
            currentTrialRecord.workflowActions.push({
                action: 'select_blocked',
                index: idx,
                reason: 'max_operands',
                currentSelections: [...workflowSelections],
                timestamp: Date.now()
            });
        }
        return;
    }
    
    // Record the actual (successful) selection/deselection
    if (currentTrialRecord) {
        if (!currentTrialRecord.workflowActions) {
            currentTrialRecord.workflowActions = [];
        }
        currentTrialRecord.workflowActions.push({
            action: isCurrentlySelected ? 'deselect' : 'select',
            index: idx,
            currentSelections: [...workflowSelections],
            timestamp: Date.now()
        });
    }
    
    if (pos === -1) {
        // allow up to 2 selections, preserve click order
        if (pendingUnaryOp) {
            workflowSelections = [];
        }
        if (workflowSelections.length >= 2) {
            // non-binary fallback behavior: shift oldest selection
            const removed = workflowSelections.shift();
            if (inlinePreview.aIndex === removed) inlinePreview.aIndex = null;
            if (inlinePreview.bIndex === removed) inlinePreview.bIndex = null;
        }
        workflowSelections.push(idx);
    } else {
        // Normal mode: remove existing selection
        workflowSelections.splice(pos, 1);
        if (inlinePreview.aIndex === idx) inlinePreview.aIndex = null;
        if (inlinePreview.bIndex === idx) inlinePreview.bIndex = null;
    }
    renderWorkflow();
    updateInlinePreviewPanel();
}

// Called when user clicks a binary op button in the bottom bar
function selectBinaryOp(op) {
    // Log button click for cognitive analysis
    logButtonClick('binary', op, {
        wasActive: pendingBinaryOp === op,
        previousOp: pendingBinaryOp
    });

    const prev = pendingBinaryOp;
    
    // Toggle: clicking the same button again cancels binary mode
    if (prev === op) {
        clearBinaryPreview();
    } else {
        // Entering binary mode or switching to different operation
        pendingBinaryOp = op;
        pendingUnaryOp = null;
        resetUnaryPreviewState();
        
        // Clear selections when entering or switching
        workflowSelections = [];
        
        // Only clear preview if there was one, but don't reset pendingBinaryOp
        previewPattern = null;
        previewBackupPattern = null;
        resetInlinePreviewState();
    }
    
    renderWorkflow();
    updateAllButtonStates();
    updateInlinePreviewPanel();
    checkTutorialProgress();
}

// Unified button state management for intuitive interaction
function updateAllButtonStates() {
    const isBinaryMode = (pendingBinaryOp !== null);
    const isUnaryMode = (pendingUnaryOp !== null);
    
    // === PRIMITIVE BUTTONS ===
    // Enabled when an operation (binary or unary) is pending
    const prims = document.querySelectorAll('.primitive-btn');
    prims.forEach(b => {
        if (isBinaryMode || isUnaryMode) {
            b.classList.remove('disabled');
            b.classList.add('enabled');
            b.title = b.getAttribute('data-original-title') || 'Create a pattern to use in the current operation';
        } else {
            // Normal mode: primitives are disabled
            b.classList.add('disabled');
            b.classList.remove('enabled');
            b.title = 'Select an operation first to use primitives';
        }
    });
    
    // === UNARY BUTTONS ===
    const unaryButtons = document.querySelectorAll('.unary-btn');
    unaryButtons.forEach(btn => {
        const op = btn.getAttribute('data-op');
        btn.classList.remove('disabled');
        btn.classList.add('enabled');
        btn.title = btn.getAttribute('data-original-title') || '';

        if (pendingUnaryOp === op) {
            btn.classList.add('selected');
        } else {
            btn.classList.remove('selected');
        }
    });
    
    // === BINARY BUTTONS ===
    // Always enabled - user can decide to do binary operations at any time
    const bins = ['add','subtract','overlap'];
    bins.forEach(name => {
        const btn = document.getElementById('bin-' + name);
        if (!btn) return;
        
        // Visual state: selected or not
        if (pendingBinaryOp === name) {
            btn.classList.add('selected');
            btn.classList.remove('disabled');
            btn.classList.add('enabled');
            btn.title = btn.getAttribute('data-original-title') || '';
        } else {
            btn.classList.remove('selected');
            btn.classList.remove('disabled');
            btn.classList.add('enabled');
            btn.title = btn.getAttribute('data-original-title') || '';
        }
    });
    
    // === SUBMIT BUTTON ===
    // Rules:
    // 1) Disable when there's an unconfirmed operation.
    // 2) Disable when currentPattern is blank (no user prompt/toast).
    // 3) If we already submitted for this trial, keep disabled until the user creates a new non-empty pattern.
    const submitBtn = document.querySelector('.program-submit');
    if (submitBtn) {
        const hasUnconfirmedOperation = (isBinaryMode || isUnaryMode) && previewPattern !== null;

        // TEMPORARILY DISABLED FOR TESTING: Allow blank pattern submission and re-submission
        // let hasInk = false;
        // try {
        //     hasInk = Array.isArray(currentPattern)
        //         && currentPattern.some(row => Array.isArray(row) && row.some(cell => !!cell));
        // } catch (_) {
        //     hasInk = false;
        // }

        // const alreadySubmittedThisTrial = !!(currentTrialRecord && currentTrialRecord.submitted === true);

        // const shouldDisable = hasUnconfirmedOperation || !hasInk || (alreadySubmittedThisTrial && !hasInk);
        const shouldDisable = hasUnconfirmedOperation; // Allow blank + re-submit for testing
        submitBtn.disabled = shouldDisable;
        submitBtn.style.opacity = shouldDisable ? '0.5' : '1';
        submitBtn.style.cursor = shouldDisable ? 'not-allowed' : 'pointer';
        // Keep titles minimal (no extra prompts). Existing tooltip text is fine.
        submitBtn.title = 'Submit your answer and proceed to next pattern';
    }
    
    // === STATUS BAR & HINT TEXT ===
}

function applySelectedBinary() {
    // Confirm handler should route here: if a previewPattern exists, commit it
    if (!previewPattern) {
        showToast('No preview available to confirm', 'warning');
        return;
    }
    // commit preview to history
    currentPattern = JSON.parse(JSON.stringify(previewPattern));
    renderPattern(currentPattern, 'workspace');

    function operandLabel(opnd) {
        if (!opnd) return '•';
        const found = operationsHistory.findIndex(e => JSON.stringify(e.pattern) === JSON.stringify(opnd));
        if (found >= 0) return `${found+1}`;
        return '•';
    }

    // determine operands again for labeling (they were stored on preview)
    const a = previewBackupPattern && previewBackupPattern.operands ? previewBackupPattern.operands.a : null;
    const b = previewBackupPattern && previewBackupPattern.operands ? previewBackupPattern.operands.b : null;
    const labelA = operandLabel(a);
    const labelB = operandLabel(b);

    // 在 Program 中希望以“缩略图表达式”显示，因此 operation 文本保留，同时在 entry 上放置结构化字段
    const opText = `${pendingBinaryOp}(${labelA}, ${labelB})`;
    addOperation(opText, {
        opFn: pendingBinaryOp,
        operands: { a: a, b: b }
    });
    const last = operationsHistory[operationsHistory.length - 1];
    last.opFn = pendingBinaryOp;
    last.operands = { a: a, b: b };
    
    // Mark if any operand came from favorites
    if (inlinePreview.aFromFavorite || inlinePreview.bFromFavorite) {
        last.helperUsed = true;
    }
    
    // Auto-select the newly added operation (last line)
    workflowSelections = [operationsHistory.length - 1];

    // clear preview state and exit binary mode
    clearBinaryPreview();
    renderWorkflow();
    checkTutorialProgress();
}

function createBinaryPreview() {
    if (!pendingBinaryOp) {
        previewPattern = null;
        previewBackupPattern = null;
        setWorkspaceGlow(false);
        updateInlinePreviewPanel();
        return;
    }

    const { aSource, bSource } = resolveBinaryOperandSources();
    const aPattern = aSource && aSource.pattern;
    const bPattern = bSource && bSource.pattern;

    // If we have first operand but not second, show the first operand in YOUR PATTERN
    if (aPattern && !bPattern) {
        previewPattern = null;
        previewBackupPattern = null;
        currentPattern = JSON.parse(JSON.stringify(aPattern));
        renderPattern(currentPattern, 'workspace');
        setWorkspaceGlow(false);
        updateInlinePreviewPanel();
        return;
    }

    // If we don't have any operands, restore to last committed pattern
    if (!aPattern || !bPattern) {
        previewPattern = null;
        previewBackupPattern = null;
        const base = (operationsHistory.length > 0) ? operationsHistory[operationsHistory.length - 1].pattern : geomDSL.blank();
        currentPattern = JSON.parse(JSON.stringify(base));
        renderPattern(currentPattern, 'workspace');
        setWorkspaceGlow(false);
        updateInlinePreviewPanel();
        return;
    }

    const func = transDSL[pendingBinaryOp];
    if (!func) {
        showToast('Unknown binary operation', 'error');
        setWorkspaceGlow(false);
        return;
    }

    const base = (operationsHistory.length > 0) ? operationsHistory[operationsHistory.length - 1].pattern : geomDSL.blank();
    previewBackupPattern = {
        pattern: JSON.parse(JSON.stringify(base)),
        operands: {
            a: JSON.parse(JSON.stringify(aPattern)),
            b: JSON.parse(JSON.stringify(bPattern))
        }
    };

    inlinePreview.op = pendingBinaryOp;
    inlinePreview.aIndex = (aSource && aSource.type === 'history') ? aSource.index : null;
    inlinePreview.bIndex = (bSource && bSource.type === 'history') ? bSource.index : null;

    previewPattern = func(JSON.parse(JSON.stringify(aPattern)), JSON.parse(JSON.stringify(bPattern)));
    currentPattern = JSON.parse(JSON.stringify(previewPattern));
    renderPattern(currentPattern, 'workspace');
    setWorkspaceGlow(true);

    updateInlinePreviewPanel();
}

function createUnaryPreview() {
    if (!pendingUnaryOp) {
        previewPattern = null;
        previewBackupPattern = null;
        resetUnaryPreviewState();
        setWorkspaceGlow(false);
        updateInlinePreviewPanel();
        return;
    }

    const source = resolveUnaryOperandSource();
    if (!source || !source.pattern) {
        previewPattern = null;
        previewBackupPattern = null;
        const base = (operationsHistory.length > 0)
            ? operationsHistory[operationsHistory.length - 1].pattern
            : (currentPattern || geomDSL.blank());
        currentPattern = JSON.parse(JSON.stringify(base));
        renderPattern(currentPattern, 'workspace');
        setWorkspaceGlow(false);
        updateInlinePreviewPanel();
        return;
    }

    const func = transDSL[pendingUnaryOp];
    if (typeof func !== 'function') {
        showToast('Unknown unary operation', 'error');
        setWorkspaceGlow(false);
        return;
    }

    const base = (operationsHistory.length > 0)
        ? operationsHistory[operationsHistory.length - 1].pattern
        : (currentPattern || geomDSL.blank());

    previewBackupPattern = {
        pattern: JSON.parse(JSON.stringify(base)),
        operands: {
            input: JSON.parse(JSON.stringify(source.pattern))
        },
        mode: 'unary',
        operandSource: {
            type: source.type,
            index: source.index ?? null,
            origin: source.origin || null
        }
    };

    unaryPreviewState.op = pendingUnaryOp;
    unaryPreviewState.source = {
        type: source.type,
        index: source.index ?? null,
        pattern: JSON.parse(JSON.stringify(source.pattern)),
        origin: source.origin || null
    };

    previewPattern = func(JSON.parse(JSON.stringify(source.pattern)));
    currentPattern = JSON.parse(JSON.stringify(previewPattern));
    renderPattern(currentPattern, 'workspace');
    setWorkspaceGlow(true);
    updateInlinePreviewPanel();
}

function clearBinaryPreview() {
    previewPattern = null;
    previewBackupPattern = null;
    resetInlinePreviewState();
    resetUnaryPreviewState();
    setWorkspaceGlow(false);
    
    // restore workspace to last committed pattern if available
    const base = (operationsHistory.length > 0) ? operationsHistory[operationsHistory.length - 1].pattern : geomDSL.blank();
    currentPattern = JSON.parse(JSON.stringify(base));
    renderPattern(currentPattern, 'workspace');
    
    // Clear pending operation (keep selections as set by caller)
    pendingBinaryOp = null;
    pendingUnaryOp = null;
    
    updateAllButtonStates();
    updateInlinePreviewPanel();
}

function clearUnaryPreview() {
    previewPattern = null;
    previewBackupPattern = null;
    resetUnaryPreviewState();
    setWorkspaceGlow(false);

    const base = (operationsHistory.length > 0)
        ? operationsHistory[operationsHistory.length - 1].pattern
        : geomDSL.blank();
    currentPattern = JSON.parse(JSON.stringify(base));
    renderPattern(currentPattern, 'workspace');

    pendingUnaryOp = null;

    updateAllButtonStates();
    updateInlinePreviewPanel();
}

function applySelectedUnary() {
    if (!pendingUnaryOp || !previewPattern) {
        showToast('No preview available to confirm', 'warning');
        return;
    }

    const sourceSnapshot = previewBackupPattern && previewBackupPattern.operands
        ? previewBackupPattern.operands.input
        : (unaryPreviewState.source && unaryPreviewState.source.pattern);
    const operandSourceMeta = previewBackupPattern && previewBackupPattern.operandSource
        ? previewBackupPattern.operandSource
        : (unaryPreviewState.source
            ? {
                type: unaryPreviewState.source.type,
                index: unaryPreviewState.source.index ?? null,
                origin: unaryPreviewState.source.origin || null
            }
            : null);

    currentPattern = JSON.parse(JSON.stringify(previewPattern));
    renderPattern(currentPattern, 'workspace');

    let operandLabel = '•';
    if (operandSourceMeta && typeof operandSourceMeta.index === 'number') {
        operandLabel = `${operandSourceMeta.index + 1}`;
    }

    const operandCopy = (sourceSnapshot !== undefined && sourceSnapshot !== null)
        ? JSON.parse(JSON.stringify(sourceSnapshot))
        : null;

    const opText = `${pendingUnaryOp}(${operandLabel})`;
    addOperation(opText, {
        opFn: pendingUnaryOp,
        operands: { input: operandCopy }
    });
    const last = operationsHistory[operationsHistory.length - 1];
    last.opFn = pendingUnaryOp;
    last.operands = { input: operandCopy };
    last.operandSource = operandSourceMeta;
    
    // Mark if operand came from favorites
    if (operandSourceMeta && operandSourceMeta.type === 'favorite') {
        last.helperUsed = true;
    }

    // Auto-select the newly added operation (last line)
    workflowSelections = [operationsHistory.length - 1];
    clearUnaryPreview();
    renderWorkflow();
    checkTutorialProgress();
}

function confirmPendingOperation() {
    // Record preview confirmation for cognitive planning analysis
    if (currentTrialRecord && (pendingBinaryOp || pendingUnaryOp)) {
        if (!currentTrialRecord.previewActions) {
            currentTrialRecord.previewActions = [];
        }
        currentTrialRecord.previewActions.push({
            action: 'confirm',
            operationType: pendingBinaryOp ? pendingBinaryOp : pendingUnaryOp,
            timestamp: Date.now()
        });
    }
    
    if (pendingBinaryOp) {
        applySelectedBinary();
    } else if (pendingUnaryOp) {
        applySelectedUnary();
    } else {
        showToast('Select an operation to confirm.', 'warning');
    }
}

function resetPendingOperation() {
    // Record preview cancellation for cognitive planning analysis
    if (currentTrialRecord && (pendingBinaryOp || pendingUnaryOp)) {
        if (!currentTrialRecord.previewActions) {
            currentTrialRecord.previewActions = [];
        }
        currentTrialRecord.previewActions.push({
            action: 'cancel',
            operationType: pendingBinaryOp ? pendingBinaryOp : pendingUnaryOp,
            timestamp: Date.now()
        });
    }
    
    if (pendingBinaryOp) {
        if (previewBackupPattern && previewBackupPattern.pattern) {
            currentPattern = JSON.parse(JSON.stringify(previewBackupPattern.pattern));
            renderPattern(currentPattern, 'workspace');
        }
        pendingBinaryOp = null;
        workflowSelections = [];
        previewPattern = null;
        previewBackupPattern = null;
        resetInlinePreviewState();
        resetUnaryPreviewState();
        setWorkspaceGlow(false);
        updateAllButtonStates();
        updateInlinePreviewPanel();
        renderWorkflow();
    } else if (pendingUnaryOp) {
        if (previewBackupPattern && previewBackupPattern.pattern) {
            currentPattern = JSON.parse(JSON.stringify(previewBackupPattern.pattern));
            renderPattern(currentPattern, 'workspace');
        } else {
            const base = (operationsHistory.length > 0)
                ? operationsHistory[operationsHistory.length - 1].pattern
                : geomDSL.blank();
            currentPattern = JSON.parse(JSON.stringify(base));
            renderPattern(currentPattern, 'workspace');
        }
        pendingUnaryOp = null;
        workflowSelections = [];
        previewPattern = null;
        previewBackupPattern = null;
        resetUnaryPreviewState();
        setWorkspaceGlow(false);
        updateAllButtonStates();
        updateInlinePreviewPanel();
        renderWorkflow();
    }
}

// Inline preview panel: keep UI synchronized with current binary mode state
function updateInlinePreviewPanel() {
    const panel = document.getElementById('binaryPreviewPanel');
    const header = document.querySelector('#binaryPreviewPanel .binary-preview-header');
    const title = document.getElementById('binaryPreviewTitle');
    const body = document.getElementById('binaryPreviewBody');
    const unaryBody = document.getElementById('unaryPreviewBody');
    const opLabel = document.getElementById('binaryInlineOpLabel');
    const aBox = document.getElementById('binaryOperandA');
    const bBox = document.getElementById('binaryOperandB');
    const unaryOpLabel = document.getElementById('unaryInlineOpLabel');
    const unaryOperandBox = document.getElementById('unaryOperandBox');
    const confirmBtn = document.getElementById('binaryConfirmBtn');
    const resetBtn = document.getElementById('binaryResetBtn');
    const placeholder = document.getElementById('binaryPreviewPlaceholder');
    if (!panel || !title || !confirmBtn || !resetBtn) return;

    const isBinaryMode = (pendingBinaryOp !== null);
    const isUnaryMode = (pendingUnaryOp !== null);
    const hasMode = isBinaryMode || isUnaryMode;

    if (placeholder) {
        if (hasMode) {
            placeholder.style.display = 'none';
        } else {
            placeholder.style.display = 'block';
            placeholder.textContent = 'Select an operation to get started';
        }
    }

    if (body) body.style.display = isBinaryMode ? 'flex' : 'none';
    if (unaryBody) unaryBody.style.display = isUnaryMode ? 'flex' : 'none';

    resetBtn.disabled = !hasMode;
    confirmBtn.disabled = true;

    if (!hasMode) {
        if (aBox) aBox.innerHTML = '';
        if (bBox) bBox.innerHTML = '';
        if (unaryOperandBox) unaryOperandBox.innerHTML = '';
        if (opLabel) opLabel.textContent = 'add(';
        if (unaryOpLabel) unaryOpLabel.textContent = '';
        title.textContent = '';
        if (header) header.classList.add('is-hidden');
        setWorkspaceGlow(false);
        return;
    }

    if (isBinaryMode) {
        const { aSource, bSource } = resolveBinaryOperandSources();
        const opMessages = {
            add: {
                label: 'ADD',
                hint: 'ADD – combine two patterns and keep all filled cells.'
            },
            subtract: {
                label: 'SUBTRACT',
                hint: 'SUBTRACT – choose a base pattern, then remove the second.'
            },
            overlap: {
                label: 'OVERLAP',
                hint: 'OVERLAP – keep only the overlapping cells from both patterns.'
            }
        };
        const opConfig = opMessages[pendingBinaryOp] || opMessages.add;
        title.textContent = opConfig.hint;
        if (header) header.classList.toggle('is-hidden', !title.textContent.trim());
        
        // Use abbreviated operation name
        const opAbbrev = getOperationAbbreviation(pendingBinaryOp);
        if (opLabel) {
            opLabel.textContent = `${opAbbrev}(`;
            opLabel.style.textAlign = 'center';
        }

        if (aBox) {
            aBox.innerHTML = '';
            if (aSource && aSource.pattern) {
                const svg = renderThumbnail(aSource.pattern, 4);
                svg.style.width = '48px';
                svg.style.height = '48px';
                aBox.appendChild(svg);
            }
        }

        if (bBox) {
            bBox.innerHTML = '';
            if (bSource && bSource.pattern) {
                const svg = renderThumbnail(bSource.pattern, 4);
                svg.style.width = '48px';
                svg.style.height = '48px';
                bBox.appendChild(svg);
            }
        }

        const resolvedAPattern = aSource ? aSource.pattern : null;
        const resolvedBPattern = bSource ? bSource.pattern : null;
        const canPreview = !!resolvedAPattern && !!resolvedBPattern && !!pendingBinaryOp;
        const hasPreview = canPreview && !!previewPattern;
        confirmBtn.disabled = !hasPreview;
        setWorkspaceGlow(hasPreview);
    } else if (isUnaryMode) {
        const source = resolveUnaryOperandSource();
        const unaryMessages = {
            invert: {
                label: 'INVERT',
                hint: 'INVERT – flip filled and empty cells in the selected pattern.'
            },
            reflect_horizontal: {
                label: 'FLIP H',
                hint: 'FLIP H – reflect the pattern top ↔ bottom.'
            },
            reflect_vertical: {
                label: 'FLIP V',
                hint: 'FLIP V – reflect the pattern left ↔ right.'
            },
            reflect_diag: {
                label: 'FLIP D',
                hint: 'FLIP D – reflect the pattern across the diagonal.'
            }
        };

        const config = unaryMessages[pendingUnaryOp] || { label: pendingUnaryOp, hint: 'Unary transform preview.' };
        title.textContent = config.hint;
        if (header) header.classList.toggle('is-hidden', !title.textContent.trim());
        
        // Use abbreviated operation name
        const opAbbrev = getOperationAbbreviation(pendingUnaryOp);
        if (unaryOpLabel) {
            unaryOpLabel.textContent = `${opAbbrev}(`;
            unaryOpLabel.style.textAlign = 'center';
        }

        if (unaryOperandBox) {
            unaryOperandBox.innerHTML = '';
            if (source && source.pattern) {
                const svg = renderThumbnail(source.pattern, 4);
                svg.style.width = '48px';
                svg.style.height = '48px';
                unaryOperandBox.appendChild(svg);
            }
        }

        const hasPreview = !!previewPattern && !!(source && source.pattern);
        confirmBtn.disabled = !hasPreview;
        setWorkspaceGlow(hasPreview);
    }
}

function undoLast() {
    if (operationsHistory.length > 0) {
        const removed = operationsHistory.pop();
        
        // Record undo action for cognitive analysis
        if (currentTrialRecord) {
            if (!currentTrialRecord.undoActions) {
                currentTrialRecord.undoActions = [];
            }
            currentTrialRecord.undoActions.push({
                type: 'undo',
                removedStep: removed.operation,
                removedStepIndex: operationsHistory.length,
                timestamp: Date.now()
            });
        }
        
        // Clear workflow selections that reference removed items
        workflowSelections = workflowSelections.filter(idx => idx < operationsHistory.length);
        
        if (operationsHistory.length > 0) {
            currentPattern = operationsHistory[operationsHistory.length - 1].pattern;
            renderPattern(currentPattern, 'workspace');
        } else {
            currentPattern = geomDSL.blank();
            renderPattern(currentPattern, 'workspace');
        }
        updateOperationsLog();
        renderWorkflow();
        updateAllButtonStates();
    }
}

function seedAddPreviewWithBlankOperand() {
    pendingBinaryOp = null;
    pendingUnaryOp = null;
    selectBinaryOp('add');
    inlinePreview.aPattern = geomDSL.blank();
    inlinePreview.aIndex = null;
    inlinePreview.bPattern = null;
    inlinePreview.bIndex = null;
    workflowSelections = [];
    previewPattern = null;
    previewBackupPattern = null;
    setWorkspaceGlow(false);
    createBinaryPreview();
    updateAllButtonStates();
    updateInlinePreviewPanel();
}

function resetWorkspace() {
    // Record reset action for cognitive analysis
    if (currentTrialRecord) {
        if (!currentTrialRecord.undoActions) {
            currentTrialRecord.undoActions = [];
        }
        currentTrialRecord.undoActions.push({
            type: 'reset',
            stepsCleared: operationsHistory.length,
            timestamp: Date.now()
        });
    }
    
    currentPattern = geomDSL.blank();
    renderPattern(currentPattern, 'workspace');
    operationsHistory = [];
    workflowSelections = [];
    pendingBinaryOp = null;
    pendingUnaryOp = null;
    previewPattern = null;
    previewBackupPattern = null;
    resetInlinePreviewState();
    resetUnaryPreviewState();
    setWorkspaceGlow(false);
    updateOperationsLog();
    renderWorkflow();
    // reflect strict gating state after reset
    updateAllButtonStates();
    updateInlinePreviewPanel();
}

// ============ PREVIOUS TRIAL VIEWING SYSTEM ============
// View previous trial to add helpers retrospectively
function viewPreviousTrial() {
    if (!appState.previousTrialHistory) {
        showToast('No previous trial available', 'warning');
        return;
    }
    
    // Save current trial state before switching
    appState.currentTrialHistory = {
        operationsHistory: JSON.parse(JSON.stringify(operationsHistory)),
        pattern: JSON.parse(JSON.stringify(currentPattern)),
        targetPattern: JSON.parse(JSON.stringify(targetPattern)),
        workflowSelections: JSON.parse(JSON.stringify(workflowSelections)),
        timestamp: Date.now()
    };
    
    // Load previous trial
    appState.isViewingPreviousTrial = true;
    operationsHistory = JSON.parse(JSON.stringify(appState.previousTrialHistory.operationsHistory));
    currentPattern = JSON.parse(JSON.stringify(appState.previousTrialHistory.pattern));
    targetPattern = JSON.parse(JSON.stringify(appState.previousTrialHistory.targetPattern));
    
    // Render the previous trial (read-only except for adding helpers)
    renderPattern(currentPattern, 'workspace');
    renderPattern(targetPattern, 'targetPattern');
    renderWorkflow();
    updateAllButtonStates();
    updateInlinePreviewPanel();
    
    // Disable editing buttons, only allow helper addition
    disableEditingButtons();
    
    updatePreviousTrialButton();
}

// Return to current trial
function returnToCurrentTrial() {
    if (!appState.currentTrialHistory) {
        showToast('No current trial to return to', 'warning');
        return;
    }
    
    appState.isViewingPreviousTrial = false;
    
    // Restore current trial state
    operationsHistory = JSON.parse(JSON.stringify(appState.currentTrialHistory.operationsHistory));
    currentPattern = JSON.parse(JSON.stringify(appState.currentTrialHistory.pattern));
    targetPattern = JSON.parse(JSON.stringify(appState.currentTrialHistory.targetPattern));
    workflowSelections = JSON.parse(JSON.stringify(appState.currentTrialHistory.workflowSelections));
    
    // Re-render
    renderPattern(currentPattern, 'workspace');
    renderPattern(targetPattern, 'targetPattern');
    renderWorkflow();
    updateAllButtonStates();
    updateInlinePreviewPanel();
    
    // Re-enable editing
    enableEditingButtons();
    
    updatePreviousTrialButton();
}

// Update the visibility and text of the previous trial button
function updatePreviousTrialButton() {
    const btn = document.getElementById('previousTrialBtn');
    if (!btn) return;
    
    if (appState.isViewingPreviousTrial) {
        btn.textContent = '← Return to Current';
        btn.onclick = returnToCurrentTrial;
        btn.style.display = 'inline-block';
        btn.style.background = '#10b981'; // Green
    } else if (appState.previousTrialHistory) {
        btn.textContent = '← View Previous';
        btn.onclick = viewPreviousTrial;
        btn.style.display = 'inline-block';
        btn.style.background = '#3b82f6'; // Blue
    } else {
        btn.style.display = 'none';
    }
}

// Disable editing buttons when viewing previous trial
function disableEditingButtons() {
    // Disable all operation buttons
    document.querySelectorAll('.operations-section button, .primitives-section button').forEach(btn => {
        if (!btn.classList.contains('favorite-add-btn')) {
            btn.disabled = true;
            btn.style.opacity = '0.5';
            btn.style.cursor = 'not-allowed';
        }
    });
    
    // Disable confirm/reset/submit buttons
    const confirmBtn = document.getElementById('binaryConfirmBtn');
    const resetBtn = document.getElementById('binaryResetBtn');
    const submitBtn = document.getElementById('submitBtn');
    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.style.opacity = '0.5';
    }
    if (resetBtn) {
        resetBtn.disabled = true;
        resetBtn.style.opacity = '0.5';
    }
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.style.opacity = '0.5';
    }
}

// Re-enable editing buttons when returning to current trial
function enableEditingButtons() {
    // Remove disabled state and clear inline opacity styles
    document.querySelectorAll('.operations-section button, .primitives-section button').forEach(btn => {
        btn.disabled = false;
        btn.style.opacity = ''; // Clear inline opacity style
        btn.style.cursor = 'pointer';
    });
    
    // Re-enable confirm/reset/submit buttons and clear their opacity
    const confirmBtn = document.getElementById('binaryConfirmBtn');
    const resetBtn = document.getElementById('binaryResetBtn');
    const submitBtn = document.getElementById('submitBtn');
    if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.style.opacity = ''; // Clear inline opacity
    }
    if (resetBtn) {
        resetBtn.disabled = false;
        resetBtn.style.opacity = ''; // Clear inline opacity
    }
    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.style.opacity = ''; // Clear inline opacity
    }
    
    // Let the system recalculate button states based on current state
    updateAllButtonStates();
}

function submitAnswer() {
    // No prompt/toast requested: just ignore if blank.
    if (!currentPattern) {
        const submitBtn = document.getElementById('submitBtn');
        if (submitBtn) submitBtn.disabled = true;
        return;
    }

    // Treat all-zeros as blank pattern
    try {
        const hasInk = Array.isArray(currentPattern)
            && currentPattern.some(row => Array.isArray(row) && row.some(cell => !!cell));
        if (!hasInk) {
            const submitBtn = document.getElementById('submitBtn');
            if (submitBtn) submitBtn.disabled = true;
            return;
        }
    } catch (_) {
        const submitBtn = document.getElementById('submitBtn');
        if (submitBtn) submitBtn.disabled = true;
        return;
    }

    const match = JSON.stringify(currentPattern) === JSON.stringify(targetPattern);
    const previouslySuccessful = currentTrialRecord?.success === true;

    const modal = document.getElementById('feedbackModal');
    const icon = document.getElementById('feedbackIcon');
    const message = document.getElementById('feedbackMessage');

    let pointsAwardedThisSubmission = 0;
    const eligibleForPoints = match && !previouslySuccessful;
    if (eligibleForPoints) {
        pointsAwardedThisSubmission = pointsPerCorrect; // Award 10 points per correct answer
        totalPoints += pointsAwardedThisSubmission;
        updatePointsDisplay();
    }

    // Record trial data
    if (currentTrialRecord) {
        const previousPointsEarned = currentTrialRecord.pointsEarned || 0;
        currentTrialRecord.operations = operationsHistory.map(h => h.operation);
        currentTrialRecord.stepsCount = operationsHistory.length;
        currentTrialRecord.timeSpent = Date.now() - trialStartTime;
        currentTrialRecord.success = match;
        currentTrialRecord.submitted = true;
        const trialEarned = match ? Math.max(previousPointsEarned, pointsAwardedThisSubmission) : previousPointsEarned;
        currentTrialRecord.pointsEarned = trialEarned;
        currentTrialRecord.pointsAwarded = pointsAwardedThisSubmission;
        currentTrialRecord.totalPointsAfter = totalPoints;
    }

    // NEW: persist progress after every trial submission so partial/return uploads include completed trials.
    // This is intentionally lightweight: it writes the existing allTrialsData snapshot to localStorage.
    saveTaskDataToLocalStorage();

    // After a submission, keep submit disabled until the user creates a new non-empty pattern.
    const submitBtn = document.getElementById('submitBtn');
    if (submitBtn) submitBtn.disabled = true;

    // Show centered modal feedback
    if (modal && icon && message) {
        const totalDisplay = formatPoints(totalPoints);
        if (match) {
            icon.textContent = '✓';
            icon.className = 'feedback-icon success';
            const lines = [];
            if (pointsAwardedThisSubmission > 0) {
                lines.push(`Correct! +${formatPoints(pointsAwardedThisSubmission)} point${pointsAwardedThisSubmission > 1 ? 's' : ''}.`);
            } else if (previouslySuccessful) {
                lines.push('Correct! Point was already awarded for this trial.');
            } else {
                lines.push('Correct!');
            }
            lines.push(`Used ${operationsHistory.length} operations.`);
            lines.push(`Score: ${totalDisplay}/${POINTS_MAX}`);
            message.textContent = lines.join('\n');
        } else {
            icon.textContent = '';
            icon.className = 'feedback-icon error';
            const lines = [
                'Not quite right. 0 points this round.',
                `Used ${operationsHistory.length} operations.`,
                `Score: ${totalDisplay}/${POINTS_MAX}`
            ];
            message.textContent = lines.join('\n');
        }

        modal.classList.add('show');

        setTimeout(() => {
            modal.classList.remove('show');
            if (currentTestIndex < getTotalTrials() - 1) {
                // Save current trial history before moving to next trial
                appState.previousTrialHistory = {
                    operationsHistory: JSON.parse(JSON.stringify(operationsHistory)),
                    pattern: JSON.parse(JSON.stringify(currentPattern)),
                    targetPattern: JSON.parse(JSON.stringify(targetPattern)),
                    trialNumber: currentTestIndex + 1,
                    timestamp: Date.now()
                };
                
                const nextIndex = currentTestIndex + 1;
                // loadTrial already calls resetWorkspace(), so no need to call it here
                loadTrial(nextIndex);
                
                // Show the "View Previous" button after first trial
                updatePreviousTrialButton();
            } else {
                showCompletionModal();
            }
        }, 2000);
    }
}

function initializeApp() {
    // Clear helpers at the start of real task (don't carry over from tutorial)
    favorites = [];
    localStorage.removeItem('patternHelpers');
    saveFavoritesToStorage();
    
    initializePrimitiveIcons();
    initializePreviewControllers();
    bindButtonInteractions();
    registerKeyboardShortcuts();
    updateInlinePreviewPanel();
    renderFavoritesShelf();
    updatePointsDisplay();
}

function initializePreviewControllers() {
    pendingBinaryOp = null;
    pendingUnaryOp = null;
    resetInlinePreviewState();
    resetUnaryPreviewState();
    updateAllButtonStates();
}

function bindButtonInteractions() {
    document.querySelectorAll('.primitive-btn[data-op]').forEach(btn => {
        btn.addEventListener('dblclick', () => {
            const op = btn.getAttribute('data-op');
            applyPrimitive(op);
        });
    });

    document.querySelectorAll('.binary-btn[data-op]').forEach(btn => {
        btn.addEventListener('dblclick', () => {
            if (btn.classList.contains('disabled')) return;
            const op = btn.getAttribute('data-op');
            selectBinaryOp(op);
        });
    });

    document.querySelectorAll('.transform-btn, .primitive-btn').forEach(btn => {
        if (!btn.getAttribute('data-original-title') && btn.title) {
            btn.setAttribute('data-original-title', btn.title);
        }
    });
}

function handleExperimentShortcut(event) {
    if (!previewPattern) return;
    if (event.key === 'Enter') {
        event.preventDefault();
        confirmPendingOperation();
    } else if (event.key === 'Escape' || event.key === 'Esc') {
        event.preventDefault();
        resetPendingOperation();
    }
}

function registerKeyboardShortcuts() {
    document.addEventListener('keydown', handleExperimentShortcut);
}

// Run on initial load: initialize and auto-start
document.addEventListener('DOMContentLoaded', () => {
    // Check if we need to clear favorites when switching from freeplay to puzzle
    if (localStorage.getItem('clearFavoritesOnLoad') === 'true') {
        localStorage.removeItem('favorites');
        localStorage.removeItem('patternHelpers');
        favorites = [];
        localStorage.removeItem('clearFavoritesOnLoad');
        console.log('Cleared favorites/helpers when switching from freeplay to puzzle phase');
    }
    
    initializeApp();
    startExperiment();
    
    // Initialize previous trial button
    updatePreviousTrialButton();
});

Object.assign(globalScope, {
    startExperiment,
    selectBinaryOp,
    applyTransform,
    applyPrimitive,
    confirmPendingOperation,
    resetPendingOperation,
    submitAnswer,
    addLastToFavorites,
    undoLast,
    resetWorkspace,
    downloadTaskDataOnly,
    enterFreePlayMode
});
