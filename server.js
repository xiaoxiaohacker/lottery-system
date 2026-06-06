const express = require('express');
const path = require('path');
const fs = require('fs');
const http = require('http');
const socketIO = require('socket.io');
const os = require('os');

const app = express();
const server = http.createServer(app);
const io = socketIO(server);

app.use(express.static(path.join(__dirname, 'public')));

const DATA_FILE = path.join(__dirname, 'data.json');

let participants = [];
let winnersHistory = [];
let awards = [
    { id: 'a1', name: '一等奖', prize: 'iPhone 15 Pro', total: 1, remaining: 1 },
    { id: 'a2', name: '二等奖', prize: 'AirPods Pro', total: 2, remaining: 2 },
    { id: 'a3', name: '三等奖', prize: '小米手环9', total: 3, remaining: 3 }
];
let currentAwardId = 'a1';

function loadData() {
    try {
        if (fs.existsSync(DATA_FILE)) {
            const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
            participants = data.participants || [];
            winnersHistory = data.winnersHistory || [];
            if (data.awards && Array.isArray(data.awards)) {
                awards = data.awards;
                awards.forEach(a => { if (a.remaining === undefined) a.remaining = a.total; });
            }
            currentAwardId = data.currentAwardId || (awards.length > 0 ? awards[0].id : null);
            console.log('✅ 数据加载成功，奖项数量:', awards.length);
        } else {
            console.log('📄 未找到数据文件，使用默认数据');
        }
    } catch (err) {
        console.error('加载数据出错:', err);
    }
}

function saveData() {
    const data = { participants, winnersHistory, awards, currentAwardId };
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function broadcastParticipants() { io.emit('participants_update', participants); }
function broadcastHistory() { io.emit('history_update', winnersHistory); }
function broadcastAwards() { io.emit('awards_update', { awards, currentAwardId }); }

io.on('connection', (socket) => {
    console.log('新客户端连接:', socket.id);
    socket.emit('participants_update', participants);
    socket.emit('history_update', winnersHistory);
    socket.emit('awards_update', { awards, currentAwardId });

    socket.on('join_lottery', (name) => {
        if (!name || name.trim() === '') return socket.emit('error_msg', '姓名不能为空');
        const trimmedName = name.trim();
        if (participants.includes(trimmedName)) return socket.emit('error_msg', '该姓名已参与');
        participants.push(trimmedName);
        saveData();
        broadcastParticipants();
        io.emit('toast_msg', `🎉 ${trimmedName} 加入抽奖池！`);
    });

    socket.on('register_host', () => {
        socket.isHost = true;
        console.log('🎤 主持人已注册');
        socket.emit('host_registered', true);
    });

    socket.on('add_award', (newAward) => {
        if (!socket.isHost) return;
        const id = 'a' + Date.now() + Math.random().toString(36).substr(2, 4);
        awards.push({
            id, name: newAward.name, prize: newAward.prize,
            total: newAward.total, remaining: newAward.total
        });
        if (!currentAwardId) currentAwardId = id;
        saveData();
        broadcastAwards();
        io.emit('toast_msg', `➕ 已添加奖项：${newAward.name}`);
    });

    socket.on('delete_award', (awardId) => {
        if (!socket.isHost) return;
        const idx = awards.findIndex(a => a.id === awardId);
        if (idx !== -1) {
            const removed = awards.splice(idx, 1)[0];
            if (currentAwardId === awardId) currentAwardId = awards.length ? awards[0].id : null;
            saveData();
            broadcastAwards();
            io.emit('toast_msg', `❌ 已删除奖项：${removed.name}`);
        }
    });

    socket.on('update_award', (updated) => {
        if (!socket.isHost) return;
        const award = awards.find(a => a.id === updated.id);
        if (award) {
            if (updated.name) award.name = updated.name;
            if (updated.prize) award.prize = updated.prize;
            if (updated.total && updated.total > 0) {
                award.total = updated.total;
                award.remaining = updated.total;
            }
            saveData();
            broadcastAwards();
            io.emit('toast_msg', `✏️ 已更新奖项：${award.name}`);
        }
    });

    socket.on('reset_award', (awardId) => {
        if (!socket.isHost) return;
        const award = awards.find(a => a.id === awardId);
        if (award) {
            award.remaining = award.total;
            saveData();
            broadcastAwards();
            io.emit('toast_msg', `🔄 已重置 ${award.name} 剩余名额为 ${award.total}`);
        }
    });

    socket.on('set_current_award', (awardId) => {
        if (!socket.isHost) return;
        if (awards.some(a => a.id === awardId)) {
            currentAwardId = awardId;
            saveData();
            broadcastAwards();
            const award = awards.find(a => a.id === awardId);
            io.emit('toast_msg', `🎚️ 当前奖项切换为：${award.name}`);
        }
    });

    // 核心抽奖逻辑
    socket.on('draw_by_level', () => {
        console.log('收到 draw_by_level 请求, isHost:', socket.isHost);
        if (!socket.isHost) {
            socket.emit('error_msg', '只有主持人可以抽奖');
            return;
        }
        if (!currentAwardId) {
            socket.emit('error_msg', '请先添加奖项');
            return;
        }
        const award = awards.find(a => a.id === currentAwardId);
        if (!award) {
            socket.emit('error_msg', '当前奖项不存在');
            return;
        }
        if (award.remaining <= 0) {
            socket.emit('error_msg', `${award.name} 已无剩余名额，请重置或切换奖项`);
            return;
        }
        if (participants.length === 0) {
            socket.emit('error_msg', '暂无参与者，请等待观众扫码加入');
            return;
        }
        let drawCount = Math.min(award.remaining, participants.length);
        if (drawCount === 0) return;

        // 随机抽取
        const shuffled = [...participants];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        const winners = shuffled.slice(0, drawCount);
        participants = participants.filter(p => !winners.includes(p));
        award.remaining -= drawCount;

        const records = winners.map(winner => ({
            levelName: award.name,
            prizeName: award.prize,
            winnerName: winner,
            time: new Date().toLocaleString()
        }));
        winnersHistory.unshift(...records);
        if (winnersHistory.length > 50) winnersHistory = winnersHistory.slice(0, 50);

        saveData();
        broadcastParticipants();
        broadcastHistory();
        broadcastAwards();

        console.log(`🎲 抽取 ${drawCount} 人: ${winners.join(',')} -> ${award.name}`);
        io.emit('winners_drawn', { winners, award });
        io.emit('toast_msg', `🏆 恭喜 ${winners.join('、')} 获得 ${award.name}：${award.prize}！`);
    });

    socket.on('remove_participant', (name) => {
        if (!socket.isHost) return;
        const idx = participants.indexOf(name);
        if (idx !== -1) {
            participants.splice(idx, 1);
            saveData();
            broadcastParticipants();
            io.emit('toast_msg', `❌ 已将 ${name} 移出抽奖池`);
        }
    });
});

function getLocalIP() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) return iface.address;
        }
    }
    return 'localhost';
}

const PORT = process.env.PORT || 80;
loadData();
server.listen(PORT, '0.0.0.0', () => {
    const localIP = getLocalIP();
    console.log(`🚀 抽奖系统运行在:`);
    console.log(`   本机访问: http://localhost:${PORT}/host.html`);
    console.log(`   局域网访问: http://${localIP}:${PORT}/host.html`);
    console.log(`   观众参与页: http://${localIP}:${PORT}/guest.html`);
});