<?php
// Soubor: api.php
header('Content-Type: application/json');

$file = 'users.json';

// Funkce pro načtení databáze
function getUsers($file) {
    if (file_exists($file)) {
        $content = file_get_contents($file);
        return json_decode($content, true) ?? [];
    }
    return [];
}

// Funkce pro uložení databáze
function saveUsers($file, $data) {
    file_put_contents($file, json_encode($data, JSON_PRETTY_PRINT));
}

// Zpracování požadavku
$input = json_decode(file_get_contents('php://input'), true);
$action = $input['action'] ?? '';

$users = getUsers($file);

// --- 1. REGISTRACE ---
if ($action === 'register') {
    $username = $input['username'];
    $password = $input['password'];

    if (isset($users[$username])) {
        echo json_encode(["status" => "error", "message" => "Uživatel již existuje."]);
    } else {
        // Vytvoříme nového uživatele a heslo bezpečně zakódujeme
        $users[$username] = [
            'password' => password_hash($password, PASSWORD_DEFAULT),
            'progress' => []
        ];
        saveUsers($file, $users);
        echo json_encode(["status" => "success", "message" => "Registrace úspěšná! Nyní se přihlas."]);
    }
    exit;
}

// --- 2. PŘIHLÁŠENÍ ---
if ($action === 'login') {
    $username = $input['username'];
    $password = $input['password'];

    if (isset($users[$username])) {
        // Ověříme, zda heslo sedí k uloženému hash kódu
        if (password_verify($password, $users[$username]['password'])) {
            echo json_encode([
                "status" => "success", 
                "progress" => $users[$username]['progress']
            ]);
        } else {
            echo json_encode(["status" => "error", "message" => "Špatné heslo."]);
        }
    } else {
        echo json_encode(["status" => "error", "message" => "Uživatel neexistuje."]);
    }
    exit;
}

// --- 3. ULOŽENÍ POSTUPU (SAVE) ---
if ($action === 'save_progress') {
    $username = $input['username'];
    $progress = $input['progress'];

    if (isset($users[$username])) {
        // Aktualizujeme jen postup, heslo necháme být
        $users[$username]['progress'] = $progress;
        saveUsers($file, $users);
        echo json_encode(["status" => "success"]);
    } else {
        echo json_encode(["status" => "error", "message" => "Uživatel nenalezen."]);
    }
    exit;
}

echo json_encode(["status" => "error", "message" => "Neplatná akce"]);
?>