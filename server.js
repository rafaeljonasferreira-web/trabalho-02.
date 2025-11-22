const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

const GAME_SETTINGS = {
    WIDTH: 600,
    HEIGHT: 400,
    PLAYER_SIZE: 30,
    MOVE_SPEED: 3,
    ITEM_RADIUS: 15,
    TICK_INTERVAL: 1000 / 60
};

let activePlayers = {};
let fieldItems = [];
let matchStats = {
    totalItemsCollected: 0
};

io.on('connection', (socket) => {
    console.log(`New player connected: ${socket.id}`);

    activePlayers[socket.id] = {
        x: 50,
        y: 50,
        color: generateRandomColor(),
        name: `Player${Object.keys(activePlayers).length + 1}`,
        score: 0,
        input: { left: false, right: false, up: false, down: false },
        lastUpdate: Date.now()
    };

    socket.emit('currentPlayers', activePlayers);
    socket.emit('currentItems', fieldItems);

    socket.broadcast.emit('newPlayer', { id: socket.id, ...activePlayers[socket.id] });

    socket.on('keyUpdate', (keysState) => {
        const player = activePlayers[socket.id];
        if (!player) return;

        player.input = keysState;
    });

    socket.on('move', (direction) => {
        const player = activePlayers[socket.id];
        if (!player) return;

        const previousX = player.x;
        const previousY = player.y;

        let nextX = player.x;
        let nextY = player.y;

        if (direction === 'left') nextX -= GAME_SETTINGS.MOVE_SPEED;
        if (direction === 'right') nextX += GAME_SETTINGS.MOVE_SPEED;
        if (direction === 'up') nextY -= GAME_SETTINGS.MOVE_SPEED;
        if (direction === 'down') nextY += GAME_SETTINGS.MOVE_SPEED;

        nextX = Math.max(
            0,
            Math.min(nextX, GAME_SETTINGS.WIDTH - GAME_SETTINGS.PLAYER_SIZE)
        );
        nextY = Math.max(
            0,
            Math.min(nextY, GAME_SETTINGS.HEIGHT - GAME_SETTINGS.PLAYER_SIZE)
        );

        let blocked = false;
        for (const otherId in activePlayers) {
            if (otherId === socket.id) continue;
            const other = activePlayers[otherId];

            if (hasPlayerOverlap(nextX, nextY, other.x, other.y)) {
                blocked = true;
                break;
            }
        }

        if (!blocked && (nextX !== previousX || nextY !== previousY)) {
            player.x = nextX;
            player.y = nextY;

            handleItemPickup(socket.id, player);

            io.emit('playerMoved', { id: socket.id, x: player.x, y: player.y });
        }
    });

    socket.on('setPlayerName', (rawName) => {
        const player = activePlayers[socket.id];
        if (!player) return;

        const trimmed = rawName && rawName.trim();
        if (trimmed) {
            player.name = trimmed;
            io.emit('playerNameChanged', { id: socket.id, name: player.name });
        }
    });

    socket.on('setPlayerColor', (newColor) => {
        const player = activePlayers[socket.id];
        if (player && newColor) {
            player.color = newColor;
            io.emit('playerColorChanged', { id: socket.id, color: newColor });
        }
    });

    socket.on('disconnect', () => {
        const player = activePlayers[socket.id];
        if (player) {
            console.log(`Player left: ${player.name} (${socket.id})`);
            io.emit('playerDisconnected', { id: socket.id, name: player.name });
            delete activePlayers[socket.id];
        }
    });
});

function updateLoop() {
    const now = Date.now();
    let stateChanged = false;

    for (const playerId in activePlayers) {
        const player = activePlayers[playerId];
        const input = player.input;

        if (!input || (!input.left && !input.right && !input.up && !input.down)) {
            continue;
        }

        const prevX = player.x;
        const prevY = player.y;
        let x = player.x;
        let y = player.y;

        if (input.left) x -= GAME_SETTINGS.MOVE_SPEED;
        if (input.right) x += GAME_SETTINGS.MOVE_SPEED;
        if (input.up) y -= GAME_SETTINGS.MOVE_SPEED;
        if (input.down) y += GAME_SETTINGS.MOVE_SPEED;

        x = Math.max(0, Math.min(x, GAME_SETTINGS.WIDTH - GAME_SETTINGS.PLAYER_SIZE));
        y = Math.max(0, Math.min(y, GAME_SETTINGS.HEIGHT - GAME_SETTINGS.PLAYER_SIZE));

        let collisionDetected = false;
        for (const otherId in activePlayers) {
            if (otherId === playerId) continue;

            const otherPlayer = activePlayers[otherId];
            if (hasPlayerOverlap(x, y, otherPlayer.x, otherPlayer.y)) {
                collisionDetected = true;
                break;
            }
        }

        if (!collisionDetected && (x !== prevX || y !== prevY)) {
            player.x = x;
            player.y = y;
            player.lastUpdate = now;

            handleItemPickup(playerId, player);

            stateChanged = true;
        }
    }

    if (stateChanged) {
        const snapshot = {};
        for (const playerId in activePlayers) {
            snapshot[playerId] = {
                x: activePlayers[playerId].x,
                y: activePlayers[playerId].y
            };
        }
        io.emit('playersUpdate', snapshot);
    }
}

setInterval(updateLoop, GAME_SETTINGS.TICK_INTERVAL);

function generateRandomColor() {
    const hexDigits = '0123456789ABCDEF';
    let hexColor = '#';
    for (let i = 0; i < 6; i++) {
        hexColor += hexDigits[Math.floor(Math.random() * 16)];
    }
    return hexColor;
}

function hasPlayerOverlap(x1, y1, x2, y2) {
    const size = GAME_SETTINGS.PLAYER_SIZE;
    return (
        x1 < x2 + size &&
        x1 + size > x2 &&
        y1 < y2 + size &&
        y1 + size > y2
    );
}

function handleItemPickup(playerId, player) {
    for (let i = fieldItems.length - 1; i >= 0; i--) {
        const item = fieldItems[i];

        const centerPlayerX = player.x + GAME_SETTINGS.PLAYER_SIZE / 2;
        const centerPlayerY = player.y + GAME_SETTINGS.PLAYER_SIZE / 2;
        const dx = centerPlayerX - item.x;
        const dy = centerPlayerY - item.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        const sumRadius = GAME_SETTINGS.PLAYER_SIZE / 2 + GAME_SETTINGS.ITEM_RADIUS / 2;

        if (distance < sumRadius) {
            fieldItems.splice(i, 1);
            activePlayers[playerId].score += 10;
            matchStats.totalItemsCollected++;

            io.emit('itemCollected', {
                playerId: playerId,
                itemId: item.id,
                score: activePlayers[playerId].score,
                playerName: activePlayers[playerId].name
            });

            setTimeout(spawnItemAtRandomPosition, 2000);
        }
    }
}

function spawnItemAtRandomPosition() {
    const item = {
        id: Date.now() + Math.random(),
        x: Math.random() * (GAME_SETTINGS.WIDTH - GAME_SETTINGS.ITEM_RADIUS),
        y: Math.random() * (GAME_SETTINGS.HEIGHT - GAME_SETTINGS.ITEM_RADIUS),
        color: '#FFD700'
    };

    fieldItems.push(item);
    io.emit('newItem', item);
}

function getLeaderboard() {
    return Object.values(activePlayers)
        .sort((a, b) => b.score - a.score)
        .slice(0, 10)
        .map(player => ({
            name: player.name,
            score: player.score
        }));
}

function initializeGame() {
    for (let i = 0; i < 3; i++) {
        setTimeout(() => spawnItemAtRandomPosition(), i * 1000);
    }
}

server.listen(3000, () => {
    console.log('Server running on http://localhost:3000');
    initializeGame();
});
