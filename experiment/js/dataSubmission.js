// dataSubmission.js - Handle automatic data submission to server

// ⚠️ IMPORTANT: Replace this with your actual PHP endpoint URL
const API_ENDPOINT = 'https://bococo-81.inf.ed.ac.uk/save_data.php';

// --- Minimal-return-safe upload configuration ---
// Goal: if a participant returns/exits early, we still get partial data.
// Version B (“clean”): upload only on exit/background + keep the normal final submission flow.

// Reserved for future use; currently we do not send any session-start marker.
let __sessionStartSent = false;
const ENABLE_SESSION_START_BEACON = false;

function getProlificIdFromStorage() {
    try {
        const v = localStorage.getItem('prolificId');
        return v && v.trim().length > 0 ? v.trim() : null;
    } catch (_) {
        return null;
    }
}

function buildPayload(data) {
    return {
        participantId: data.participantId || generateParticipantId(),
        prolificId: data.prolificId ?? getProlificIdFromStorage(),
        condition: data.condition,
        taskData: data.taskData || null,
        freeplayData: data.freeplayData || null,
        userAgent: navigator.userAgent,
        screenResolution: `${window.screen.width}x${window.screen.height}`,
        submissionTime: new Date().toISOString(),
        // Mark partial submissions so analysis can pick the latest row if needed
        isPartial: Boolean(data.isPartial)
    };
}

/**
 * Submit experiment data to server
 * @param {Object} data - The experiment data to submit
 * @returns {Promise<Object>} - Server response
 */
async function submitDataToServer(data) {
    try {
        console.log('Submitting data to server...');
        
        // Add metadata
        const payload = buildPayload(data);

        const response = await fetch(API_ENDPOINT, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const result = await response.json();
        console.log('Data submitted successfully:', result);
        return result;

    } catch (error) {
        console.error('Failed to submit data to server:', error);
        // Return error but don't stop the experiment
        return {
            success: false,
            error: error.message,
            fallbackToDownload: true
        };
    }
}

/**
 * Generate a unique participant ID if not exists
 */
function generateParticipantId() {
    let participantId = localStorage.getItem('participantId');
    if (!participantId) {
        participantId = 'P_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        localStorage.setItem('participantId', participantId);
    }
    return participantId;
}

/**
 * Submit task data when task phase completes
 */
async function submitTaskData() {
    const taskData = localStorage.getItem('taskExperimentData');
    const condition = localStorage.getItem('experimentCondition') || 'puzzleFirst';
    
    if (!taskData) {
        console.warn('No task data to submit');
        return null;
    }

    return await submitDataToServer({
        participantId: generateParticipantId(),
        prolificId: getProlificIdFromStorage(),
        condition: condition,
        taskData: JSON.parse(taskData),
        freeplayData: null
    });
}

/**
 * Submit freeplay data when freeplay phase completes
 */
async function submitFreeplayData() {
    const freeplayData = localStorage.getItem('freeplayExperimentData');
    const condition = localStorage.getItem('experimentCondition') || 'puzzleFirst';
    
    if (!freeplayData) {
        console.warn('No freeplay data to submit');
        return null;
    }

    return await submitDataToServer({
        participantId: generateParticipantId(),
        prolificId: getProlificIdFromStorage(),
        condition: condition,
        taskData: null,
        freeplayData: JSON.parse(freeplayData)
    });
}

/**
 * Submit combined data (both task and freeplay)
 */
async function submitCombinedData() {
    const taskData = localStorage.getItem('taskExperimentData');
    const freeplayData = localStorage.getItem('freeplayExperimentData');
    const condition = localStorage.getItem('experimentCondition') || 'puzzleFirst';
    
    const payload = {
        participantId: generateParticipantId(),
        prolificId: getProlificIdFromStorage(),
        condition: condition,
        taskData: taskData ? JSON.parse(taskData) : null,
        freeplayData: freeplayData ? JSON.parse(freeplayData) : null
    };

    const result = await submitDataToServer(payload);
    
    // If submission failed, offer download as fallback
    if (result.fallbackToDownload) {
        console.log('Server submission failed, offering download as backup...');
        return {
            success: false,
            shouldDownload: true
        };
    }
    
    return result;
}

// --- Autosave (minimal) ---
function buildCurrentLocalPayload() {
    const condition = localStorage.getItem('experimentCondition') || 'puzzleFirst';
    const taskDataRaw = localStorage.getItem('taskExperimentData');
    const freeplayDataRaw = localStorage.getItem('freeplayExperimentData');
    let taskData = null;
    let freeplayData = null;
    try { taskData = taskDataRaw ? JSON.parse(taskDataRaw) : null; } catch (_) { taskData = null; }
    try { freeplayData = freeplayDataRaw ? JSON.parse(freeplayDataRaw) : null; } catch (_) { freeplayData = null; }

    return buildPayload({
        participantId: generateParticipantId(),
        prolificId: getProlificIdFromStorage(),
        condition,
        taskData,
        freeplayData,
        isPartial: true,
    });
}

function hasAnyLocalExperimentData() {
    try {
        return Boolean(localStorage.getItem('taskExperimentData') || localStorage.getItem('freeplayExperimentData'));
    } catch (_) {
        return false;
    }
}

function sendSessionStartBeaconOnce() {
    if (!ENABLE_SESSION_START_BEACON) return;
    if (__sessionStartSent) return;
    __sessionStartSent = true;
    // Send a tiny marker ASAP so we can see "entered study" even if they return immediately.
    flushPartialDataWithBeacon('session:start');
}

function flushPartialDataWithBeacon(reason) {
    try {
        if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return false;

        const payload = buildCurrentLocalPayload();
        payload.partialReason = reason;

        const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
        return navigator.sendBeacon(API_ENDPOINT, blob);
    } catch (e) {
        console.warn('sendBeacon partial save failed:', e);
        return false;
    }
}

function setupReturnSafeFlushHandlers() {
    // Save on backgrounding / leaving the page.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            // Only flush if there is something to send; avoid empty DB rows.
            if (hasAnyLocalExperimentData()) flushPartialDataWithBeacon('visibility:hidden');
        }
    });
    window.addEventListener('pagehide', () => {
        if (hasAnyLocalExperimentData()) flushPartialDataWithBeacon('pagehide');
    });
}

// Start automatically when this module is loaded.
try {
    setupReturnSafeFlushHandlers();
    sendSessionStartBeaconOnce();
} catch (_) {
    // no-op
}

// Export functions for use in other scripts
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        submitDataToServer,
        submitTaskData,
        submitFreeplayData,
        submitCombinedData,
        generateParticipantId,
        // exported for testing/debug
        flushPartialDataWithBeacon
    };
}
