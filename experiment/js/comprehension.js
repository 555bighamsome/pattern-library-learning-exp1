// Comprehension check logic

// API endpoint for saving data
const API_ENDPOINT = 'https://bococo-81.inf.ed.ac.uk/save_data.php';

// Only puzzleFirst condition is used now
const condition = 'puzzleFirst';
console.log('Comprehension - Condition:', condition);

const checkBtn = document.getElementById("check-btn");
const checks = ["check1", "check2", "check3", "check4"];
// Correct answers: b, b, c, b
const answers = ["b", "b", "c", "b"];
const questionLabels = ["goal", "points", "helpers_persist", "helpers_preview"];

// Track attempts
let attemptCount = 0;
let allAttempts = [];

const passBtn = document.getElementById("pass-btn");
const retryBtn = document.getElementById("retry-btn");

checkBtn.onclick = () => checkComprehension();
// Redirect based on condition
passBtn.onclick = () => {
    // Clear all tutorial helpers before entering main experiment
    localStorage.removeItem('patternHelpers_tutorial');
    localStorage.removeItem('patternHelpers');
    localStorage.removeItem('favorites');
    console.log('Cleared all tutorial helpers before main experiment');
    
    // Always go to task first (only puzzleFirst condition now)
    location.href = "task.html";
};
retryBtn.onclick = () => location.href = "instruction.html";

// Prevent browser back button from bypassing the instructions
// If user fails and tries to go back, redirect to instructions
window.addEventListener('load', () => {
    // Mark that the page has been visited
    if (!sessionStorage.getItem('comprehension_visited')) {
        sessionStorage.setItem('comprehension_visited', 'true');
    }
    
    // Prevent going back to avoid re-attempting without reading instructions
    window.history.pushState(null, '', window.location.href);
    window.addEventListener('popstate', () => {
        // If user tries to go back, redirect to instructions
        window.location.href = 'instruction.html';
    });
});

document.getElementById("prequiz").onchange = () => {
    if (isFilled()) {
        checkBtn.disabled = false;
    }
};

function checkComprehension() {
    attemptCount++;
    let allCorrect = true;
    
    // Record this attempt
    const attemptData = {
        attemptNumber: attemptCount,
        timestamp: new Date().toISOString(),
        responses: {},
        errors: []
    };
    
    for (let i = 0; i < checks.length; i++) {
        const selected = document.querySelector(`input[name="${checks[i]}"]:checked`);
        const selectedValue = selected ? selected.value : null;
        const isCorrect = selectedValue === answers[i];
        
        attemptData.responses[questionLabels[i]] = {
            question: checks[i],
            selected: selectedValue,
            correct: answers[i],
            isCorrect: isCorrect
        };
        
        if (!isCorrect) {
            allCorrect = false;
            attemptData.errors.push({
                question: questionLabels[i],
                selected: selectedValue,
                correct: answers[i]
            });
        }
    }
    
    attemptData.passed = allCorrect;
    allAttempts.push(attemptData);
    
    // Save to localStorage for later submission with experiment data
    localStorage.setItem('comprehensionAttempts', JSON.stringify(allAttempts));
    
    // If failed, upload the error data immediately
    if (!allCorrect) {
        uploadComprehensionAttempt(attemptData);
    } else {
        // On success, upload final summary
        uploadComprehensionSummary();
    }
    
    showPostCheckPage(allCorrect);
}

// Upload a single failed attempt - submit full row to database
async function uploadComprehensionAttempt(attemptData) {
    try {
        // Generate participant ID if not exists
        let participantId = localStorage.getItem('participantId');
        if (!participantId) {
            participantId = 'P_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
            localStorage.setItem('participantId', participantId);
        }
        
        // Build full payload matching database schema
        const payload = {
            participantId: participantId,
            prolificId: localStorage.getItem('prolificId') || null,
            comprehensionData: {
                status: 'failed',
                attemptNumber: attemptData.attemptNumber,
                timestamp: attemptData.timestamp,
                responses: attemptData.responses,
                errors: attemptData.errors
            },
            taskData: null,      // No task data yet
            freeplayData: null,  // No freeplay data yet
            debriefData: null    // No debrief data yet
        };
        
        const response = await fetch(API_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const result = await response.json();
        console.log('Comprehension failed attempt uploaded:', result);
    } catch (error) {
        console.error('Failed to upload comprehension attempt:', error);
    }
}

// Upload final summary when passed - but don't create a new row
// The final data will be submitted with the full experiment data on debrief page
async function uploadComprehensionSummary() {
    // Just save to localStorage, will be included in final submission
    const summaryData = {
        status: 'passed',
        totalAttempts: attemptCount,
        allAttempts: allAttempts,
        passedAt: new Date().toISOString()
    };
    localStorage.setItem('comprehensionAttempts', JSON.stringify(summaryData));
    console.log('Comprehension passed - data saved to localStorage for final submission');
}

function showPostCheckPage(isPass) {
    document.getElementById("comprehension").style.display = "none";
    
    if (isPass) {
        document.getElementById("pass").style.display = "block";
    } else {
        document.getElementById("retry").style.display = "block";
    }
}

function isFilled() {
    for (let i = 0; i < checks.length; i++) {
        const selected = document.querySelector(`input[name="${checks[i]}"]:checked`);
        if (!selected) {
            return false;
        }
    }
    return true;
}
