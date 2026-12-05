const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    maxHttpBufferSize: 1e7
});

const PORT = process.env.PORT || 3000;

// Passwords
const PASSWORD_USER_MAP = {
    'PEC': 'Pandhari',
    'Pillya': 'Rajashri'
};

let messageHistory = [];
const MAX_HISTORY = 100;

const lastSeenMap = new Map();
const userMessageTimes = new Map();
const RATE_LIMIT_MS = 400;
const activeUsers = new Map();

function escapeHTML(str) {
    if (typeof str !== 'string') return '';
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

app.get('/', (req, res) => {
    res.send(`
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>Rajashri & Pandhari Chat ❤️</title>

    <style>
        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        }

        body, html {
            height: 100%;
            width: 100%;
            background-color: #120913;
            color: #f3e5f5;
            overflow: hidden;
        }

        #login-screen {
            display: flex;
            flex-direction: column;
            justify-content: center;
            align-items: center;
            height: 100vh;
            padding: 20px;
            background: linear-gradient(135deg, #1a091d 0%, #0d040e 100%);
        }

        .login-card {
            background: rgba(45, 20, 48, 0.85);
            backdrop-filter: blur(10px);
            padding: 30px 25px;
            border-radius: 16px;
            width: 100%;
            max-width: 360px;
            box-shadow: 0 8px 32px rgba(255, 64, 129, 0.2);
            text-align: center;
            border: 1px solid rgba(255, 128, 171, 0.2);
        }

        .login-card h2 {
            color: #ff80ab;
            margin-bottom: 20px;
            font-size: 26px;
            font-weight: 700;
        }

        .login-card input {
            width: 100%;
            padding: 12px;
            margin-bottom: 15px;
            border: 1px solid #4a154b;
            border-radius: 10px;
            background: #1a091d;
            color: #f3e5f5;
            font-size: 16px;
            outline: none;
            text-align: center;
        }

        .login-card button {
            width: 100%;
            padding: 12px;
            border: none;
            border-radius: 10px;
            background: linear-gradient(45deg, #ff4081, #c2185b);
            color: #fff;
            font-weight: bold;
            font-size: 16px;
            cursor: pointer;
            transition: 0.3s;
            box-shadow: 0 4px 12px rgba(255,64,129,0.3);
        }

        .login-card button:active {
            transform: scale(0.98);
        }

        .error-msg {
            color: #ff5252;
            font-size: 14px;
            margin-bottom: 12px;
            display: none;
        }

        #chat-screen {
            display: none;
            flex-direction: column;
            height: 100vh;
            height: 100dvh;
            position: relative;
            background: #120913;
        }

        .header {
            background-color: #1f0b24;
            padding: 12px 16px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            border-bottom: 1px solid rgba(255, 128, 171, 0.15);
            z-index: 10;
        }

        .user-info {
            display: flex;
            align-items: center;
            gap: 12px;
            flex: 1;
        }

        .status-dot {
            width: 10px;
            height: 10px;
            border-radius: 50%;
            background: #757575;
            flex-shrink: 0;
        }

        .status-dot.online {
            background: #ff4081;
            box-shadow: 0 0 10px #ff4081;
        }

        .user-name-box {
            display: flex;
            flex-direction: column;
        }

        .user-name {
            font-weight: bold;
            font-size: 18px;
            color: #ff80ab;
        }

        .status {
            font-size: 12px;
            color: #b388ff;
        }

        .status.online {
            color: #ff4081;
        }

        .status.typing {
            color: #ff80ab;
            font-style: italic;
        }

        .messages-container {
            flex: 1;
            overflow-y: auto;
            padding: 16px;
            background: radial-gradient(circle at center, #1a091d 0%, #0d040e 100%);
            display: flex;
            flex-direction: column;
            gap: 10px;
            position: relative;
        }

        .message {
            max-width: 80%;
            padding: 8px 12px;
            border-radius: 12px;
            font-size: 15px;
            line-height: 1.4;
            word-wrap: break-word;
            position: relative;
            display: flex;
            flex-direction: column;
            box-shadow: 0 2px 5px rgba(0,0,0,0.3);
        }

        .message.sent {
            align-self: flex-end;
            background: linear-gradient(135deg, #880e4f 0%, #ad1457 100%);
            color: #fff;
            border-top-right-radius: 2px;
        }

        .message.received {
            align-self: flex-start;
            background-color: #26102a;
            color: #f3e5f5;
            border-top-left-radius: 2px;
            border: 1px solid rgba(255,128,171,0.1);
        }

        .message.deleted {
            font-style: italic;
            opacity: 0.7;
        }

        .quoted-reply {
            background: rgba(0,0,0,0.25);
            border-left: 3px solid #ff4081;
            padding: 4px 8px;
            border-radius: 4px;
            font-size: 12px;
            margin-bottom: 4px;
            color: #ff80ab;
        }

        .chat-image {
            max-width: 100%;
            max-height: 250px;
            border-radius: 8px;
            margin-top: 4px;
            cursor: pointer;
            object-fit: cover;
        }

        .audio-player {
            width: 220px;
            height: 36px;
            margin-top: 4px;
        }

        .reaction-badge {
            position: absolute;
            bottom: -8px;
            right: 10px;
            background: #26102a;
            border: 1px solid #ff4081;
            border-radius: 12px;
            padding: 1px 5px;
            font-size: 12px;
            display: none;
        }

        .reaction-badge.active {
            display: block;
        }

        .message-meta-wrapper {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: 4px;
            margin-top: 4px;
        }

        .message .time {
            font-size: 10px;
            color: rgba(255,255,255,0.6);
            text-align: right;
        }

        .seen-icon {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 14px;
            height: 14px;
        }

        .seen-icon svg {
            width: 14px;
            height: 14px;
            fill: rgba(255,255,255,0.6);
        }

        .message.sent.seen .seen-icon svg {
            fill: #ff4081;
        }

        .reply-preview-bar {
            background: #1f0b24;
            padding: 6px 12px;
            display: none;
            align-items: center;
            justify-content: space-between;
            border-top: 1px solid rgba(255,128,171,0.2);
            font-size: 13px;
            color: #ff80ab;
        }

        .reply-preview-bar button {
            background: none;
            border: none;
            color: #ff5252;
            cursor: pointer;
            font-size: 16px;
        }

        .input-area {
            background-color: #1f0b24;
            padding: 10px 14px;
            display: flex;
            align-items: center;
            gap: 8px;
            border-top: 1px solid rgba(255,128,171,0.15);
        }

        .input-area input[type="text"] {
            flex: 1;
            min-width: 0;
            padding: 12px;
            border: 1px solid rgba(255,128,171,0.2);
            border-radius: 20px;
            background: #120913;
            color: #fff;
            font-size: 15px;
            outline: none;
        }

        .icon-btn {
            background: transparent;
            border: none;
            cursor: pointer;
            color: #ff80ab;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 6px;
            flex-shrink: 0;
        }

        .send-btn {
            background: linear-gradient(45deg, #ff4081, #c2185b);
            border: none;
            border-radius: 50%;
            width: 42px;
            height: 42px;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            color: #fff;
            flex-shrink: 0;
            margin-right: 2px;
            box-shadow: 0 2px 8px rgba(255,64,129,0.4);
        }

        .send-btn svg {
            fill: #fff;
            width: 18px;
            height: 18px;
        }

        .rec-active {
            color: #ff5252 !important;
            animation: pulse 1s infinite;
        }

        @keyframes pulse {
            0% { opacity: 1; }
            50% { opacity: 0.4; }
            100% { opacity: 1; }
        }

        #scroll-btn {
            position: absolute;
            bottom: 70px;
            right: 20px;
            background: #26102a;
            color: #ff4081;
            border: 1px solid #ff4081;
            border-radius: 50%;
            width: 36px;
            height: 36px;
            display: none;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            z-index: 5;
        }

        #img-modal {
            display: none;
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.9);
            z-index: 100;
            justify-content: center;
            align-items: center;
        }

        #img-modal img {
            max-width: 95%;
            max-height: 95%;
            border-radius: 8px;
        }

        .action-menu {
            display: none;
            position: absolute;
            background: #26102a;
            border: 1px solid #ff4081;
            border-radius: 8px;
            z-index: 20;
            flex-direction: column;
            overflow: hidden;
        }

        .action-menu button {
            background: none;
            border: none;
            color: #fff;
            padding: 8px 12px;
            text-align: left;
            font-size: 13px;
            cursor: pointer;
        }

        .action-menu button:hover {
            background: #38143d;
        }
    </style>
</head>

<body>

    <div id="login-screen">
        <div class="login-card">
            <h2>Rajashri & Pandhari ❤️</h2>

            <div id="login-error" class="error-msg"></div>

            <input
                type="password"
                id="password-input"
                placeholder="Enter Secret Password"
                autocomplete="off"
            />

            <button type="button" id="login-btn">
                Enter Chat
            </button>
        </div>
    </div>

    <div id="chat-screen">

        <div class="header">
            <div class="user-info">
                <div id="status-dot" class="status-dot"></div>

                <div class="user-name-box">
                    <span id="chat-partner-name" class="user-name">
                        Chat Room
                    </span>

                    <span id="partner-status" class="status">
                        Offline
                    </span>
                </div>
            </div>
        </div>

        <div class="messages-container" id="messages"></div>

        <button id="scroll-btn" onclick="scrollToBottom(true)">
            ↓
        </button>

        <div id="reply-preview-bar" class="reply-preview-bar">
            <span id="reply-preview-text">
                Replying...
            </span>

            <button onclick="cancelReply()">
                ✕
            </button>
        </div>

        <div class="input-area">

            <input
                type="file"
                id="image-input"
                accept="image/*"
                style="display:none;"
                onchange="handleImageUpload(event)"
            />

            <button
                class="icon-btn"
                onclick="document.getElementById('image-input').click()"
            >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5h14v14zm-5.04-6.71l-2.75 3.54-1.96-2.36L6.5 17h11l-3.54-4.71z"/>
                </svg>
            </button>

            <button
                id="mic-btn"
                class="icon-btn"
                onclick="toggleAudioRecording()"
            >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/>
                </svg>
            </button>

            <input
                type="text"
                id="message-input"
                placeholder="Type a message..."
                maxlength="500"
                autocomplete="off"
                oninput="handleTyping()"
            />

            <button
                class="send-btn"
                onclick="sendMessage()"
            >
                <svg viewBox="0 0 24 24">
                    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
                </svg>
            </button>

        </div>
    </div>

    <div id="img-modal" onclick="this.style.display='none'">
        <img id="modal-img" src="" />
    </div>

    <div id="action-menu" class="action-menu">
        <button onclick="triggerReply()">Reply</button>
        <button id="edit-opt-btn" onclick="triggerEdit()">Edit</button>
        <button id="del-opt-btn" onclick="triggerDelete()">Delete</button>
    </div>

    <script src="/socket.io/socket.io.js"></script>

    <script>

        let socket = null;
        let currentUser = '';
        let partnerName = '';
        let isTyping = false;
        let typingTimeout;
        let selectedMessageData = null;
        let activeReplyId = null;
        let mediaRecorder;
        let audioChunks = [];
        let isRecording = false;

        const loginScreen = document.getElementById('login-screen');
        const chatScreen = document.getElementById('chat-screen');
        const loginError = document.getElementById('login-error');
        const pwdInput = document.getElementById('password-input');
        const loginBtn = document.getElementById('login-btn');
        const messagesContainer = document.getElementById('messages');
        const messageInput = document.getElementById('message-input');
        const partnerStatus = document.getElementById('partner-status');
        const chatPartnerName = document.getElementById('chat-partner-name');
        const statusDot = document.getElementById('status-dot');
        const scrollBtn = document.getElementById('scroll-btn');
        const replyBar = document.getElementById('reply-preview-bar');
        const replyText = document.getElementById('reply-preview-text');
        const actionMenu = document.getElementById('action-menu');

        messagesContainer.addEventListener('scroll', () => {
            const distanceToBottom =
                messagesContainer.scrollHeight -
                messagesContainer.scrollTop -
                messagesContainer.clientHeight;

            scrollBtn.style.display =
                distanceToBottom > 150 ? 'flex' : 'none';
        });

        document.addEventListener('click', (e) => {
            if (!actionMenu.contains(e.target)) {
                actionMenu.style.display = 'none';
            }
        });

        function playBeep() {
            try {
                const ctx = new (
                    window.AudioContext ||
                    window.webkitAudioContext
                )();

                const osc = ctx.createOscillator();
                const gain = ctx.createGain();

                osc.type = 'sine';
                osc.frequency.setValueAtTime(
                    587.33,
                    ctx.currentTime
                );

                gain.gain.setValueAtTime(
                    0.1,
                    ctx.currentTime
                );

                osc.connect(gain);
                gain.connect(ctx.destination);

                osc.start();
                osc.stop(ctx.currentTime + 0.15);

            } catch(e) {}
        }

        function showError(msg) {
            loginError.textContent = msg;
            loginError.style.display = 'block';
        }

        function handleLogin() {

            const password = pwdInput.value.trim();

            if (!password) {
                return showError(
                    'Password taklyabina enter nahi hoil!'
                );
            }

            loginError.style.display = 'none';

            initSocket(password);
        }

        loginBtn.addEventListener(
            'click',
            handleLogin
        );

        pwdInput.addEventListener(
            'keydown',
            function(e) {

                if (e.key === 'Enter') {

                    e.preventDefault();

                    handleLogin();
                }
            }
        );

        function initSocket(password) {

            if (socket) {
                socket.disconnect();
            }

            socket = io({
                autoConnect: false,
                auth: {
                    password: password
                }
            });

            socket.connect();

            socket.on(
                'connect_error',
                (err) => {

                    showError(
                        err.message ||
                        'Chukicha Password! Parat try kara.'
                    );

                    socket.disconnect();
                }
            );

            socket.on(
                'login_success',
                (data) => {

                    currentUser = data.username;

                    loginScreen.style.display = 'none';
                    chatScreen.style.display = 'flex';

                    partnerName =
                        currentUser === 'Pandhari'
                            ? 'Rajashri'
                            : 'Pandhari';

                    chatPartnerName.textContent =
                        partnerName;

                    updatePartnerStatus(
                        data.onlineUsers.includes(
                            partnerName
                        ),
                        data.lastSeen
                    );

                    messagesContainer.innerHTML = '';

                    data.history.forEach(
                        appendMessage
                    );

                    scrollToBottom();

                    socket.emit(
                        'mark_history_seen'
                    );
                }
            );

            socket.on(
                'user_status_change',
                (data) => {

                    if (
                        data.username ===
                        partnerName
                    ) {

                        updatePartnerStatus(
                            data.online,
                            data.lastSeen
                        );
                    }
                }
            );

            socket.on(
                'receive_message',
                (msg) => {

                    appendMessage(msg);

                    scrollToBottom();

                    if (
                        msg.sender ===
                        partnerName
                    ) {

                        playBeep();

                        socket.emit(
                            'mark_as_seen',
                            msg.id
                        );
                    }
                }
            );

            socket.on(
                'message_updated',
                (data) => {

                    const msgDiv =
                        document.getElementById(
                            'msg-' + data.id
                        );

                    if (msgDiv) {

                        if (data.deleted) {

                            msgDiv.classList.add(
                                'deleted'
                            );

                            msgDiv.querySelector(
                                '.msg-body'
                            ).textContent =
                                'This message was deleted';

                        } else if (data.text) {

                            msgDiv.querySelector(
                                '.msg-body'
                            ).textContent =
                                data.text +
                                ' (edited)';
                        }
                    }
                }
            );

            socket.on(
                'reaction_update',
                (data) => {

                    const badge =
                        document.getElementById(
                            'reaction-' +
                            data.messageId
                        );

                    if (badge) {

                        badge.textContent =
                            data.reaction;

                        badge.classList.toggle(
                            'active',
                            !!data.reaction
                        );
                    }
                }
            );

            socket.on(
                'user_typing',
                (data) => {

                    if (
                        data.username ===
                        partnerName
                    ) {

                        if (data.typing) {

                            partnerStatus.textContent =
                                'Typing...';

                            partnerStatus.classList.add(
                                'typing'
                            );

                        } else {

                            partnerStatus.textContent =
                                'Online';

                            partnerStatus.classList.remove(
                                'typing'
                            );
                        }
                    }
                }
            );

            socket.on(
                'message_seen_update',
                (data) => {

                    if (
                        data.viewer ===
                        partnerName
                    ) {

                        const messageElement =
                            document.getElementById(
                                'msg-' +
                                data.messageId
                            );

                        if (
                            messageElement &&
                            messageElement.classList.contains(
                                'sent'
                            )
                        ) {

                            messageElement.classList.add(
                                'seen'
                            );
                        }
                    }
                }
            );

            socket.on(
                'history_seen_update',
                (data) => {

                    if (
                        data.viewer ===
                        partnerName
                    ) {

                        const sentMessages =
                            messagesContainer.querySelectorAll(
                                '.message.sent:not(.seen)'
                            );

                        sentMessages.forEach(
                            msg =>
                                msg.classList.add(
                                    'seen'
                                )
                        );
                    }
                }
            );
        }

        function updatePartnerStatus(
            isOnline,
            lastSeenTime
        ) {

            if (
                partnerStatus.classList.contains(
                    'typing'
                )
            ) return;

            if (isOnline) {

                partnerStatus.textContent =
                    'Online';

                partnerStatus.classList.add(
                    'online'
                );

                statusDot.classList.add(
                    'online'
                );

            } else {

                const timeStr =
                    lastSeenTime
                        ? 'Last seen ' +
                          lastSeenTime
                        : 'Offline';

                partnerStatus.textContent =
                    timeStr;

                partnerStatus.classList.remove(
                    'online'
                );

                statusDot.classList.remove(
                    'online'
                );
            }
        }

        const seenSvg =
            '<svg viewBox="0 0 24 24">' +
            '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10' +
            ' 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41' +
            'L10 14.17l7.59-7.59L19 8l-9 9z"/>' +
            '</svg>';

        function openModal(src) {

            document.getElementById(
                'modal-img'
            ).src = src;

            document.getElementById(
                'img-modal'
            ).style.display = 'flex';
        }

        function showContextMenu(e, msg) {

            e.preventDefault();

            selectedMessageData = msg;

            const isSent =
                msg.sender === currentUser;

            document.getElementById(
                'edit-opt-btn'
            ).style.display =
                isSent &&
                !msg.deleted &&
                msg.text
                    ? 'block'
                    : 'none';

            document.getElementById(
                'del-opt-btn'
            ).style.display =
                isSent &&
                !msg.deleted
                    ? 'block'
                    : 'none';

            actionMenu.style.left =
                Math.min(
                    e.pageX,
                    window.innerWidth - 120
                ) + 'px';

            actionMenu.style.top =
                Math.min(
                    e.pageY,
                    window.innerHeight - 100
                ) + 'px';

            actionMenu.style.display =
                'flex';
        }

        function triggerReply() {

            activeReplyId =
                selectedMessageData.id;

            replyText.textContent =
                'Replying to: ' +
                (
                    selectedMessageData.text ||
                    'Media'
                );

            replyBar.style.display =
                'flex';

            actionMenu.style.display =
                'none';
        }

        function cancelReply() {

            activeReplyId = null;

            replyBar.style.display =
                'none';
        }

        function triggerEdit() {

            actionMenu.style.display =
                'none';

            const newText =
                prompt(
                    'Edit message:',
                    selectedMessageData.text
                );

            if (
                newText &&
                newText.trim()
            ) {

                socket.emit(
                    'edit_message',
                    {
                        messageId:
                            selectedMessageData.id,

                        newText:
                            newText.trim()
                    }
                );
            }
        }

        function triggerDelete() {

            actionMenu.style.display =
                'none';

            if (
                confirm(
                    'Delete this message for everyone?'
                )
            ) {

                socket.emit(
                    'delete_message',
                    {
                        messageId:
                            selectedMessageData.id
                    }
                );
            }
        }

        function toggleReaction(msgId) {

            socket.emit(
                'toggle_reaction',
                {
                    messageId: msgId,
                    reaction: '❤️'
                }
            );
        }

        function appendMessage(msg) {

            const div =
                document.createElement('div');

            const isSent =
                msg.sender === currentUser;

            div.className =
                'message ' +
                (isSent
                    ? 'sent'
                    : 'received') +
                (msg.deleted
                    ? ' deleted'
                    : '');

            if (
                isSent &&
                msg.seenBy.includes(
                    partnerName
                )
            ) {

                div.classList.add(
                    'seen'
                );
            }

            div.id =
                'msg-' + msg.id;

            div.ondblclick =
                () => toggleReaction(
                    msg.id
                );

            div.oncontextmenu =
                (e) =>
                    showContextMenu(
                        e,
                        msg
                    );

            let contentHTML = '';

            if (msg.replyTo) {

                contentHTML +=
                    '<div class="quoted-reply">' +
                    'Replying to a message' +
                    '</div>';
            }

            if (msg.deleted) {

                contentHTML +=
                    '<div class="msg-body">' +
                    'This message was deleted' +
                    '</div>';

            } else if (msg.image) {

                contentHTML +=
                    '<img src="' +
                    msg.image +
                    '" class="chat-image" ' +
                    'onclick="openModal(\\'' +
                    msg.image +
                    '\\')" />';

            } else if (msg.audio) {

                contentHTML +=
                    '<audio controls ' +
                    'class="audio-player" src="' +
                    msg.audio +
                    '"></audio>';

            } else {

                contentHTML +=
                    '<div class="msg-body">' +
                    msg.text +
                    '</div>';
            }

            const reactionActive =
                msg.reaction
                    ? 'active'
                    : '';

            const reactionText =
                msg.reaction || '';

            div.innerHTML =
                contentHTML +

                '<div id="reaction-' +
                msg.id +
                '" class="reaction-badge ' +
                reactionActive +
                '">' +
                reactionText +
                '</div>' +

                '<div class="message-meta-wrapper">' +

                '<div class="time">' +
                msg.time +
                '</div>' +

                (
                    isSent
                        ? '<div class="seen-icon">' +
                          seenSvg +
                          '</div>'
                        : ''
                ) +

                '</div>';

            messagesContainer.appendChild(
                div
            );
        }

        function sendMessage() {

            const text =
                messageInput.value.trim();

            if (
                !text ||
                !socket
            ) return;

            socket.emit(
                'send_message',
                {
                    text,
                    replyToId:
                        activeReplyId
                }
            );

            messageInput.value =
                '';

            cancelReply();

            handleTyping(true);
        }

        function handleImageUpload(e) {

            const file =
                e.target.files[0];

            if (
                !file ||
                !socket
            ) return;

            if (
                file.size >
                5 * 1024 * 1024
            ) {

                return alert(
                    'Image 5MB pekhsha lahan pahije'
                );
            }

            const reader =
                new FileReader();

            reader.onload =
                function(evt) {

                    socket.emit(
                        'send_message',
                        {
                            image:
                                evt.target.result,

                            replyToId:
                                activeReplyId
                        }
                    );

                    cancelReply();
                };

            reader.readAsDataURL(
                file
            );

            e.target.value =
                '';
        }

        async function toggleAudioRecording() {

            const micBtn =
                document.getElementById(
                    'mic-btn'
                );

            if (!isRecording) {

                try {

                    const stream =
                        await navigator.mediaDevices.getUserMedia(
                            {
                                audio: true
                            }
                        );

                    mediaRecorder =
                        new MediaRecorder(
                            stream
                        );

                    audioChunks =
                        [];

                    mediaRecorder.ondataavailable =
                        e =>
                            audioChunks.push(
                                e.data
                            );

                    mediaRecorder.onstop =
                        () => {

                            const audioBlob =
                                new Blob(
                                    audioChunks,
                                    {
                                        type:
                                            'audio/webm'
                                    }
                                );

                            const reader =
                                new FileReader();

                            reader.onload =
                                function(evt) {

                                    socket.emit(
                                        'send_message',
                                        {
                                            audio:
                                                evt.target.result,

                                            replyToId:
                                                activeReplyId
                                        }
                                    );

                                    cancelReply();
                                };

                            reader.readAsDataURL(
                                audioBlob
                            );
                        };

                    mediaRecorder.start();

                    isRecording =
                        true;

                    micBtn.classList.add(
                        'rec-active'
                    );

                } catch(err) {

                    alert(
                        'Mic permission zaroori hai.'
                    );
                }

            } else {

                mediaRecorder.stop();

                isRecording =
                    false;

                micBtn.classList.remove(
                    'rec-active'
                );
            }
        }

        function handleTyping(
            stopImmediately = false
        ) {

            if (
                !socket ||
                !partnerName
            ) return;

            if (
                stopImmediately
            ) {

                isTyping =
                    false;

                socket.emit(
                    'typing_status',
                    false
                );

                clearTimeout(
                    typingTimeout
                );

                return;
            }

            if (!isTyping) {

                isTyping =
                    true;

                socket.emit(
                    'typing_status',
                    true
                );
            }

            clearTimeout(
                typingTimeout
            );

            typingTimeout =
                setTimeout(
                    () => {

                        isTyping =
                            false;

                        socket.emit(
                            'typing_status',
                            false
                        );

                    },
                    1500
                );
        }

        messageInput.addEventListener(
            'keypress',
            (e) => {

                if (
                    e.key === 'Enter'
                ) {

                    sendMessage();
                }
            }
        );

        function scrollToBottom(
            smooth = false
        ) {

            messagesContainer.scrollTo(
                {
                    top:
                        messagesContainer.scrollHeight,

                    behavior:
                        smooth
                            ? 'smooth'
                            : 'auto'
                }
            );
        }

    </script>
</body>
</html>
    `);
});

io.use((socket, next) => {

    const password =
        socket.handshake.auth.password;

    const username =
        PASSWORD_USER_MAP[password];

    if (!username) {

        return next(
            new Error(
                'Chukicha password! Invalid login.'
            )
        );
    }

    socket.username =
        username;

    next();
});

io.on('connection', (socket) => {

    const username =
        socket.username;

    activeUsers.set(
        socket.id,
        username
    );

    const connectedUsernames =
        Array.from(
            new Set(
                activeUsers.values()
            )
        );

    const partner =
        username === 'Pandhari'
            ? 'Rajashri'
            : 'Pandhari';

    socket.emit(
        'login_success',
        {
            username:
                username,

            history:
                messageHistory,

            onlineUsers:
                connectedUsernames,

            lastSeen:
                lastSeenMap.get(
                    partner
                ) || null
        }
    );

    socket.broadcast.emit(
        'user_status_change',
        {
            username:
                username,

            online:
                true
        }
    );

    socket.on(
        'send_message',
        (data) => {

            const now =
                Date.now();

            const lastMsgTime =
                userMessageTimes.get(
                    socket.id
                ) || 0;

            if (
                now - lastMsgTime <
                RATE_LIMIT_MS
            ) return;

            userMessageTimes.set(
                socket.id,
                now
            );

            if (!data) return;

            const isPartnerOnline =
                Array.from(
                    activeUsers.values()
                ).includes(
                    partner
                );

            const messageObj = {

                id:
                    Date.now() +
                    Math.random()
                        .toString(36)
                        .substring(2, 5),

                sender:
                    username,

                time:
                    new Date()
                        .toLocaleTimeString(
                            [],
                            {
                                hour:
                                    '2-digit',

                                minute:
                                    '2-digit'
                            }
                        ),

                seenBy:
                    isPartnerOnline
                        ? [partner]
                        : [],

                reaction:
                    null,

                replyTo:
                    data.replyToId ||
                    null,

                deleted:
                    false
            };

            if (
                data.image &&
                typeof data.image ===
                    'string'
            ) {

                messageObj.image =
                    data.image;

            } else if (
                data.audio &&
                typeof data.audio ===
                    'string'
            ) {

                messageObj.audio =
                    data.audio;

            } else if (
                data.text &&
                typeof data.text ===
                    'string'
            ) {

                const trimmedText =
                    data.text.trim();

                if (
                    trimmedText.length === 0 ||
                    trimmedText.length > 500
                ) return;

                messageObj.text =
                    escapeHTML(
                        trimmedText
                    );

            } else {

                return;
            }

            messageHistory.push(
                messageObj
            );

            if (
                messageHistory.length >
                MAX_HISTORY
            ) {

                messageHistory.shift();
            }

            io.emit(
                'receive_message',
                messageObj
            );
        }
    );

    socket.on(
        'edit_message',
        (data) => {

            const msg =
                messageHistory.find(
                    m =>
                        m.id ===
                            data.messageId &&
                        m.sender ===
                            username
                );

            if (
                msg &&
                !msg.deleted
            ) {

                msg.text =
                    escapeHTML(
                        data.newText
                    );

                io.emit(
                    'message_updated',
                    {
                        id:
                            msg.id,

                        text:
                            msg.text
                    }
                );
            }
        }
    );

    socket.on(
        'delete_message',
        (data) => {

            const msg =
                messageHistory.find(
                    m =>
                        m.id ===
                            data.messageId &&
                        m.sender ===
                            username
                );

            if (msg) {

                msg.deleted =
                    true;

                delete msg.text;
                delete msg.image;
                delete msg.audio;

                io.emit(
                    'message_updated',
                    {
                        id:
                            msg.id,

                        deleted:
                            true
                    }
                );
            }
        }
    );

    socket.on(
        'toggle_reaction',
        (data) => {

            const msg =
                messageHistory.find(
                    m =>
                        m.id ===
                        data.messageId
                );

            if (msg) {

                msg.reaction =
                    msg.reaction ===
                    data.reaction
                        ? null
                        : data.reaction;

                io.emit(
                    'reaction_update',
                    {
                        messageId:
                            msg.id,

                        reaction:
                            msg.reaction ||
                            ''
                    }
                );
            }
        }
    );

    socket.on(
        'typing_status',
        (isTyping) => {

            socket.broadcast.emit(
                'user_typing',
                {
                    username:
                        username,

                    typing:
                        isTyping
                }
            );
        }
    );

    socket.on(
        'mark_as_seen',
        (messageId) => {

            const messageIndex =
                messageHistory.findIndex(
                    msg =>
                        msg.id ===
                        messageId
                );

            if (
                messageIndex !== -1 &&
                !messageHistory[
                    messageIndex
                ].seenBy.includes(
                    username
                )
            ) {

                messageHistory[
                    messageIndex
                ].seenBy.push(
                    username
                );

                io.emit(
                    'message_seen_update',
                    {
                        messageId:
                            messageId,

                        viewer:
                            username
                    }
                );
            }
        }
    );

    socket.on(
        'mark_history_seen',
        () => {

            let historyChanged =
                false;

            messageHistory =
                messageHistory.map(
                    msg => {

                        if (
                            msg.sender !==
                                username &&
                            !msg.seenBy.includes(
                                username
                            )
                        ) {

                            msg.seenBy.push(
                                username
                            );

                            historyChanged =
                                true;
                        }

                        return msg;
                    }
                );

            if (historyChanged) {

                io.emit(
                    'history_seen_update',
                    {
                        viewer:
                            username
                    }
                );
            }
        }
    );

    socket.on(
        'disconnect',
        () => {

            activeUsers.delete(
                socket.id
            );

            userMessageTimes.delete(
                socket.id
            );

            const isStillConnected =
                Array.from(
                    activeUsers.values()
                ).includes(
                    username
                );

            if (!isStillConnected) {

                const timeNow =
                    new Date()
                        .toLocaleTimeString(
                            [],
                            {
                                hour:
                                    '2-digit',

                                minute:
                                    '2-digit'
                            }
                        );

                lastSeenMap.set(
                    username,
                    timeNow
                );

                io.emit(
                    'user_status_change',
                    {
                        username:
                            username,

                        online:
                            false,

                        lastSeen:
                            timeNow
                    }
                );
            }
        }
    );
});

server.listen(
    PORT,
    '0.0.0.0',
    () => {

        console.log(`
================================
   RAJASHRI & PANDHARI CHAT ❤️
================================
Server active on port: ${PORT}
`);
    }
);
