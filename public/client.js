const gameSocket = io();
const gameCanvas = document.getElementById('gameCanvas');
const canvasContext = gameCanvas.getContext('2d');

let playerState = {};
let itemState = [];
let matchRunning = false;
let currentColorChoice = '#FF6B6B';

let keyState = { left: false, right: false, up: false, down: false };
let animationHandle;

const setupSection = document.getElementById('setupScreen');
const matchContainer = document.getElementById('gameContainer');
const playerNameField = document.getElementById('playerName');
const joinMatchButton = document.getElementById('joinGame');
const scoreBoardElement = document.getElementById('scoreList');
const notificationContainer = document.getElementById('notificationList');

document.querySelectorAll('.color-option').forEach(option => {
    option.addEventListener('click', () => {
        const previouslySelected = document.querySelector('.color-option.selected');
        if (previouslySelected) {
            previouslySelected.classList.remove('selected');
        }
        option.classList.add('selected');
        currentColorChoice = option.dataset.color;
    });
});

// --- Fluxo de entrada no jogo ---
joinMatchButton.addEventListener('click', () => {
    const typedName = playerNameField.value.trim();

    if (typedName) {
        gameSocket.emit('setPlayerName', typedName);
        gameSocket.emit('setPlayerColor', currentColorChoice);

        setupSection.style.display = 'none';
        matchContainer.style.display = 'flex';
        matchRunning = true;

        startMatchLoop();
    } else {
        alert('Por favor, digite seu nome!');
    }
});

playerNameField.addEventListener('keypress', (event) => {
    if (event.key === 'Enter') {
        joinMatchButton.click();
    }
});

// --- Eventos recebidos do servidor ---
gameSocket.on('currentPlayers', (serverPlayers) => {
    playerState = serverPlayers;
    if (matchRunning) {
        drawScene();
        refreshScoreboard();
    }
});

gameSocket.on('currentItems', (items) => {
    itemState = items;
    if (matchRunning) {
        drawScene();
    }
});

gameSocket.on('newPlayer', (player) => {
    playerState[player.id] = player;

    if (matchRunning) {
        drawScene();
        refreshScoreboard();
        pushNotification(`${player.name} entrou no jogo!`, 'join');
    }
});

gameSocket.on('playerMoved', (data) => {
    if (playerState[data.id]) {
        playerState[data.id].x = data.x;
        playerState[data.id].y = data.y;

        if (matchRunning) {
            drawScene();
        }
    }
});

gameSocket.on('playersUpdate', (positionsSnapshot) => {
    for (const playerId in positionsSnapshot) {
        if (playerState[playerId]) {
            playerState[playerId].x = positionsSnapshot[playerId].x;
            playerState[playerId].y = positionsSnapshot[playerId].y;
        }
    }

    if (matchRunning) {
        drawScene();
    }
});

gameSocket.on('playerDisconnected', (data) => {
    if (playerState[data.id]) {
        pushNotification(`${data.name} saiu do jogo!`, 'leave');
        delete playerState[data.id];

        if (matchRunning) {
            drawScene();
            refreshScoreboard();
        }
    }
});

gameSocket.on('playerNameChanged', (data) => {
    if (playerState[data.id]) {
        playerState[data.id].name = data.name;

        if (matchRunning) {
            drawScene();
            refreshScoreboard();
        }
    }
});

gameSocket.on('playerColorChanged', (data) => {
    if (playerState[data.id]) {
        playerState[data.id].color = data.color;

        if (matchRunning) {
            drawScene();
        }
    }
});

gameSocket.on('newItem', (item) => {
    itemState.push(item);
    if (matchRunning) {
        drawScene();
    }
});

gameSocket.on('itemCollected', (data) => {
    itemState = itemState.filter(item => item.id !== data.itemId);

    if (playerState[data.playerId]) {
        playerState[data.playerId].score = data.score;
        pushNotification(`${data.playerName} coletou um item! (+10 pontos)`, 'score');

        if (matchRunning) {
            drawScene();
            refreshScoreboard();
        }
    }
});

// --- Controles de teclado ---
document.addEventListener('keydown', (event) => {
    if (!matchRunning) return;

    let changed = false;

    if (event.key === 'ArrowLeft' && !keyState.left) {
        keyState.left = true;
        changed = true;
    }
    if (event.key === 'ArrowRight' && !keyState.right) {
        keyState.right = true;
        changed = true;
    }
    if (event.key === 'ArrowUp' && !keyState.up) {
        keyState.up = true;
        changed = true;
    }
    if (event.key === 'ArrowDown' && !keyState.down) {
        keyState.down = true;
        changed = true;
    }

    if (event.key === 'ArrowLeft') gameSocket.emit('move', 'left');
    if (event.key === 'ArrowRight') gameSocket.emit('move', 'right');
    if (event.key === 'ArrowUp') gameSocket.emit('move', 'up');
    if (event.key === 'ArrowDown') gameSocket.emit('move', 'down');

    if (changed) {
        gameSocket.emit('keyUpdate', keyState);
    }
});

document.addEventListener('keyup', (event) => {
    if (!matchRunning) return;

    let changed = false;

    if (event.key === 'ArrowLeft' && keyState.left) {
        keyState.left = false;
        changed = true;
    }
    if (event.key === 'ArrowRight' && keyState.right) {
        keyState.right = false;
        changed = true;
    }
    if (event.key === 'ArrowUp' && keyState.up) {
        keyState.up = false;
        changed = true;
    }
    if (event.key === 'ArrowDown' && keyState.down) {
        keyState.down = false;
        changed = true;
    }

    if (changed) {
        gameSocket.emit('keyUpdate', keyState);
    }
});

// --- Renderização do jogo ---
function drawScene() {
    canvasContext.clearRect(0, 0, gameCanvas.width, gameCanvas.height);

    // Grade de fundo
    canvasContext.strokeStyle = '#f5f5f5';
    canvasContext.lineWidth = 0.5;

    for (let x = 0; x < gameCanvas.width; x += 40) {
        canvasContext.beginPath();
        canvasContext.moveTo(x, 0);
        canvasContext.lineTo(x, gameCanvas.height);
        canvasContext.stroke();
    }

    for (let y = 0; y < gameCanvas.height; y += 40) {
        canvasContext.beginPath();
        canvasContext.moveTo(0, y);
        canvasContext.lineTo(gameCanvas.width, y);
        canvasContext.stroke();
    }

    // Itens
    itemState.forEach(item => {
        canvasContext.shadowColor = item.color;
        canvasContext.shadowBlur = 10;
        canvasContext.fillStyle = item.color;
        canvasContext.beginPath();
        canvasContext.arc(item.x + 7.5, item.y + 7.5, 7.5, 0, 2 * Math.PI);
        canvasContext.fill();
        canvasContext.shadowBlur = 0;
    });

    // Jogadores
    Object.values(playerState).forEach((player) => {
        // sombra
        canvasContext.fillStyle = 'rgba(0, 0, 0, 0.2)';
        canvasContext.fillRect(player.x + 2, player.y + 2, 30, 30);

        // corpo do jogador
        canvasContext.fillStyle = player.color;
        canvasContext.fillRect(player.x, player.y, 30, 30);

        canvasContext.strokeStyle = '#fff';
        canvasContext.lineWidth = 2;
        canvasContext.strokeRect(player.x, player.y, 30, 30);

        // barra com nome
        canvasContext.fillStyle = 'rgba(0, 0, 0, 0.7)';
        canvasContext.fillRect(player.x - 10, player.y - 20, 50, 15);

        canvasContext.fillStyle = '#fff';
        canvasContext.font = 'bold 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        canvasContext.textAlign = 'center';
        canvasContext.fillText(player.name, player.x + 15, player.y - 9);

        // barra com pontos
        canvasContext.fillStyle = 'rgba(0, 0, 0, 0.7)';
        canvasContext.fillRect(player.x - 5, player.y + 35, 40, 12);

        canvasContext.fillStyle = '#FFD700';
        canvasContext.font = 'bold 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        canvasContext.fillText(`${player.score}pts`, player.x + 15, player.y + 44);
    });
}

function startMatchLoop() {
    if (animationHandle) {
        cancelAnimationFrame(animationHandle);
    }

    function frame() {
        drawScene();
        animationHandle = requestAnimationFrame(frame);
    }

    frame();
}

// --- UI: placar e notificações ---
function refreshScoreboard() {
    const sorted = Object.values(playerState)
        .sort((a, b) => b.score - a.score);

    scoreBoardElement.innerHTML = sorted
        .map((player, index) =>
            `<div class="score-item">
                <span class="score-rank">${index + 1}</span>
                <span class="score-name">${player.name}</span>
                <span class="score-points">${player.score}pts</span>
            </div>`
        )
        .join('');
}

function pushNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = 'notification';
    notification.style.borderLeft =
        type === 'join' ? '3px solid #4CAF50' :
        type === 'leave' ? '3px solid #f44336' :
        type === 'score' ? '3px solid #FFD700' :
        '3px solid #2196F3';

    const timestamp = new Date().toLocaleTimeString();
    notification.innerHTML = `<small>${timestamp}</small><br>${message}`;

    notificationContainer.insertBefore(notification, notificationContainer.firstChild);

    // Mantém apenas as últimas 20 notificações
    while (notificationContainer.children.length > 20) {
        notificationContainer.removeChild(notificationContainer.lastChild);
    }
}
