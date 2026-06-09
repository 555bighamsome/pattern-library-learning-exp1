<?php
// save_data.php - Backend API to save experiment data to database
//
// Security notes:
// - Do NOT hard-code DB credentials in this repo.
// - Restrict CORS origins to your deployment domains.
//
// Configure allowed origins (edit to match your GitHub Pages + your server domain)
$allowed_origins = [
    'https://555bighamsome.github.io',
    'https://555bighamsome.github.io/',
    'https://bococo-81.inf.ed.ac.uk',
    'https://bococo-81.inf.ed.ac.uk/',
];

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '' && in_array($origin, $allowed_origins, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
}
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json');

// Simple request id for correlating client-side Network logs with server responses
$request_id = bin2hex(random_bytes(8));

// Handle preflight OPTIONS request
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Only accept POST requests
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Method not allowed']);
    exit();
}

// Database configuration
// Preferred: create a file named `db_config.php` next to this file (NOT committed) that returns an array.
// Fallback: environment variables DB_HOST/DB_NAME/DB_USER/DB_PASS.
$configFile = __DIR__ . '/db_config.php';
$dbConfig = null;
if (is_readable($configFile)) {
    $dbConfig = require $configFile;
}

$db_host = $dbConfig['host'] ?? getenv('DB_HOST') ?: 'localhost';
$db_name = $dbConfig['name'] ?? getenv('DB_NAME') ?: '';
$db_user = $dbConfig['user'] ?? getenv('DB_USER') ?: '';
$db_pass = $dbConfig['pass'] ?? getenv('DB_PASS') ?: '';

if ($db_name === '' || $db_user === '' || $db_pass === '') {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'requestId' => $request_id,
        'error' => 'Server misconfigured: missing DB_NAME/DB_USER/DB_PASS',
        'hasDbConfigFile' => is_readable($configFile),
        'origin' => $origin,
        'host' => $_SERVER['HTTP_HOST'] ?? null
    ]);
    exit();
}

try {
    // Connect to database
    $pdo = new PDO(
        "mysql:host=$db_host;dbname=$db_name;charset=utf8mb4",
        $db_user,
        $db_pass,
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false
        ]
    );

    // Get JSON data from request
    $input = file_get_contents('php://input');
    $data = json_decode($input, true);

    if (!$data) {
        throw new Exception('Invalid JSON data');
    }

    // Validate required fields
    if (!isset($data['participantId'])) {
        throw new Exception('Missing required field: participantId');
    }

    // Extract data
    $participant_id = $data['participantId'];
    $prolific_id = isset($data['prolificId']) ? $data['prolificId'] : null;
    
    // Extract comprehension data
    $comprehensionObj = isset($data['comprehensionData']) ? $data['comprehensionData'] : null;
    $comprehension_data = $comprehensionObj !== null ? json_encode($comprehensionObj) : null;

    // If DB schema is not migrated yet (no prolific_id column), we keep compatibility by
    // embedding prolificId into JSON blobs as an extra field.
    $taskObj = isset($data['taskData']) ? $data['taskData'] : null;
    $freeplayObj = isset($data['freeplayData']) ? $data['freeplayData'] : null;
    if ($prolific_id !== null) {
        if (is_array($taskObj)) {
            $taskObj['prolificId'] = $prolific_id;
        }
        if (is_array($freeplayObj)) {
            $freeplayObj['prolificId'] = $prolific_id;
        }
    }
    
    // Extract debrief data (it may be embedded in taskData or freeplayData)
    // and REMOVE it from task/freeplay to avoid duplicate storage
    $debriefObj = null;
    if (is_array($taskObj) && isset($taskObj['debrief'])) {
        $debriefObj = $taskObj['debrief'];
        unset($taskObj['debrief']);  // Remove debrief from task data
    } elseif (is_array($freeplayObj) && isset($freeplayObj['debrief'])) {
        $debriefObj = $freeplayObj['debrief'];
        unset($freeplayObj['debrief']);  // Remove debrief from freeplay data
    }
    $debrief_data = $debriefObj !== null ? json_encode($debriefObj) : null;
    
    $task_data = $taskObj !== null ? json_encode($taskObj) : null;
    $freeplay_data = $freeplayObj !== null ? json_encode($freeplayObj) : null;
    
    // Extract task_correct_count from taskData
    $task_correct_count = 0;
    if (is_array($taskObj) && isset($taskObj['trials'])) {
        foreach ($taskObj['trials'] as $trial) {
            if (isset($trial['success']) && $trial['success'] === true) {
                $task_correct_count++;
            }
        }
    }
    
    // Extract freeplay_duration_minutes from freeplayData
    // Duration is stored in sessions[].totalDuration (milliseconds)
    $freeplay_duration_minutes = null;
    if (is_array($freeplayObj) && isset($freeplayObj['sessions']) && is_array($freeplayObj['sessions'])) {
        $totalMs = 0;
        foreach ($freeplayObj['sessions'] as $session) {
            if (isset($session['totalDuration'])) {
                $totalMs += $session['totalDuration'];
            }
        }
        if ($totalMs > 0) {
            $freeplay_duration_minutes = round($totalMs / 60000, 2);
        }
    }

    // Insert into database - use experiment_data_v2 table
    $sql = "INSERT INTO experiment_data_v2 
        (participant_id, prolific_id, comprehension_data, task_data, task_correct_count, freeplay_data, freeplay_duration_minutes, debrief_data) 
        VALUES 
        (:participant_id, :prolific_id, :comprehension_data, :task_data, :task_correct_count, :freeplay_data, :freeplay_duration_minutes, :debrief_data)";
    
    $stmt = $pdo->prepare($sql);
    $stmt->execute([
        ':participant_id' => $participant_id,
        ':prolific_id' => $prolific_id,
        ':comprehension_data' => $comprehension_data,
        ':task_data' => $task_data,
        ':task_correct_count' => $task_correct_count,
        ':freeplay_data' => $freeplay_data,
        ':freeplay_duration_minutes' => $freeplay_duration_minutes,
        ':debrief_data' => $debrief_data
    ]);

    $insert_id = $pdo->lastInsertId();

    // Success response
    echo json_encode([
        'success' => true,
        'requestId' => $request_id,
        'message' => 'Data saved successfully',
        'id' => $insert_id
    ]);

} catch (PDOException $e) {
    // Database error
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'requestId' => $request_id,
        'error' => 'Database error: ' . $e->getMessage()
    ]);
} catch (Exception $e) {
    // Other errors
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'requestId' => $request_id,
        'error' => $e->getMessage()
    ]);
}
?>
