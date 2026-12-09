const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    maxHttpBufferSize: 1e7
});

const PORT = process.env.PORT || 3000;
const APP_TIMEZONE = 'Asia/Kolkata';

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
let latestCallAlert = null;

function formatISTTime(dateObj = new Date()) {
    return dateObj.toLocaleTimeString('en-IN', {
        timeZone: APP_TIMEZONE,
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
    }).toUpperCase();
}

function escapeHTML(str) {
    if (typeof str !== 'string') return '';
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

app.get('/recent-updates', (req, res) => {
    const password = String(req.query.password || '').trim();
    const since = Number(req.query.since || 0);
    const currentUser = PASSWORD_USER_MAP[password];

    if (!currentUser) {
        return res.status(401).json({ error: 'Invalid password' });
    }

    const partner = currentUser === 'Pandhari' ? 'Rajashri' : 'Pandhari';
    const partnerMessages = messageHistory.filter(
        msg => msg.sender === partner && !msg.deleted && Number(msg.createdAt || 0) > since
    );

    let callAlert = null;
    if (latestCallAlert && latestCallAlert.to === currentUser && Number(latestCallAlert.createdAt || 0) > since) {
        callAlert = latestCallAlert;
    }

    return res.json({
        user: currentUser,
        partner: partner,
        serverNow: Date.now(),
        messages: partnerMessages,
        callAlert: callAlert
    });
});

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
            background: radial-gradient(circle at top, #2d1430 0%, #120913 75%);
        }

        .login-card {
            background: rgba(45, 20, 48, 0.85);
            backdrop-filter: blur(10px);
            padding: 30px 25px;
            border-radius: 16px;
            width: 100%;
            max-width: 360px;
            box-shadow: 0 8px 32px rgba(255, 64, 129, 0.25);
            text-align: center;
            border: 1px solid rgba(255, 128, 171, 0.25);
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
            background: rgba(26, 9, 29, 0.9);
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
            background-color: rgba(31, 11, 36, 0.94);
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

        .call-actions {
            display: flex;
            align-items: center;
            gap: 10px;
        }

        .call-btn {
            background: rgba(255, 64, 129, 0.14);
            border: 1px solid rgba(255, 128, 171, 0.32);
            color: #ff80ab;
            border-radius: 50%;
            width: 38px;
            height: 38px;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: 0.2s;
        }

        .call-btn:active {
            transform: scale(0.95);
        }

        .call-btn svg {
            width: 20px;
            height: 20px;
            stroke: currentColor;
            fill: none;
            stroke-width: 2;
            stroke-linecap: round;
            stroke-linejoin: round;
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
            background: radial-gradient(circle at center, #250f28 0%, #120913 85%);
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
            box-shadow: 0 2px 5px rgba(0,0,0,0.4);
        }

        .message.sent {
            align-self: flex-end;
            background: linear-gradient(135deg, rgba(136, 14, 79, 0.92) 0%, rgba(173, 20, 87, 0.92) 100%);
            color: #fff;
            border-top-right-radius: 2px;
        }

        .message.received {
            align-self: flex-start;
            background-color: rgba(38, 16, 42, 0.9);
            color: #f3e5f5;
            border-top-left-radius: 2px;
            border: 1px solid rgba(255,128,171,0.15);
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
            color: rgba(255,255,255,0.65);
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
            fill: rgba(255,255,255,0.65);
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
            background-color: rgba(31, 11, 36, 0.94);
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

        #call-modal {
            display: none;
            position: fixed;
            inset: 0;
            background: rgba(12, 4, 15, 0.96);
            z-index: 200;
            flex-direction: column;
            justify-content: space-between;
            padding: 24px 18px;
        }

        .call-header {
            text-align: center;
            margin-top: 12px;
        }

        .call-partner-title {
            font-size: 24px;
            color: #ff80ab;
            font-weight: 700;
        }

        .call-state-text {
            font-size: 14px;
            color: #d1b3ff;
            margin-top: 6px;
        }

        .video-stage {
            position: relative;
            flex: 1;
            margin: 18px 0;
            border-radius: 16px;
            overflow: hidden;
            background: #1a091d;
            border: 1px solid rgba(255,128,171,0.25);
            display: flex;
            align-items: center;
            justify-content: center;
        }

        #remote-video {
            width: 100%;
            height: 100%;
            object-fit: cover;
        }

        #local-video {
            position: absolute;
            right: 12px;
            bottom: 12px;
            width: 105px;
            height: 150px;
            border-radius: 12px;
            object-fit: cover;
            border: 2px solid #ff4081;
            background: #000;
            transform: scaleX(-1);
        }

        .call-controls {
            display: flex;
            justify-content: center;
            align-items: center;
            gap: 18px;
            margin-bottom: 16px;
        }

        .ctrl-icon-btn {
            width: 52px;
            height: 52px;
            border-radius: 50%;
            border: none;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            color: #fff;
            background: #38143d;
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
        }

        .ctrl-icon-btn.active-mode {
            background: #c2185b;
        }

        .ctrl-icon-btn svg {
            width: 24px;
            height: 24px;
            stroke: currentColor;
            fill: none;
            stroke-width: 2;
            stroke-linecap: round;
            stroke-linejoin: round;
        }

        .accept-icon-btn {
            background: #2e7d32;
        }

        .hangup-icon-btn {
            background: #d32f2f;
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

            <div class="call-actions">
                <button class="call-btn" aria-label="Voice Call" title="Voice Call" onclick="startCall(false)">
                    <svg viewBox="0 0 24 24">
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
                    </svg>
                </button>
                <button class="call-btn" aria-label="Video Call" title="Video Call" onclick="startCall(true)">
                    <svg viewBox="0 0 24 24">
                        <rect x="2" y="5" width="14" height="14" rx="2" ry="2"/>
                        <polygon points="16 10 22 6 22 18 16 14 16 10"/>
                    </svg>
                </button>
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

    <div id="call-modal">
        <div class="call-header">
            <div id="call-partner-label" class="call-partner-title">Partner</div>
            <div id="call-status-label" class="call-state-text">Connecting...</div>
        </div>

        <div class="video-stage">
            <video id="remote-video" autoplay playsinline></video>
            <video id="local-video" autoplay playsinline muted></video>
        </div>

        <div class="call-controls">
            <button id="accept-call-btn" class="ctrl-icon-btn accept-icon-btn" aria-label="Accept Call" title="Accept" style="display:none;" onclick="acceptIncomingCall()">
                <svg viewBox="0 0 24 24">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
                </svg>
            </button>
            <button id="speaker-btn" class="ctrl-icon-btn" aria-label="Toggle Speaker" title="Speaker" onclick="toggleSpeakerCall()">
                <svg id="speaker-icon-svg" viewBox="0 0 24 24">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
                </svg>
            </button>
            <button id="mute-btn" class="ctrl-icon-btn" aria-label="Mute Mic" title="Mute" onclick="toggleMuteCall()">
                <svg id="mute-icon-svg" viewBox="0 0 24 24">
                    <rect x="9" y="2" width="6" height="11" rx="3"/>
                    <path d="M5 10v1a7 7 0 0 0 14 0v-1"/>
                    <line x1="12" y1="18" x2="12" y2="22"/>
                    <line x1="8" y1="22" x2="16" y2="22"/>
                </svg>
            </button>
            <button class="ctrl-icon-btn hangup-icon-btn" aria-label="End Call" title="End" onclick="endCall(true)">
                <svg viewBox="0 0 24 24">
                    <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/>
                    <line x1="23" y1="1" x2="1" y2="23"/>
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

        let peerConnection = null;
        let localStream = null;
        let pendingOffer = null;
        let pendingVideoCall = false;
        let isMuted = false;
        let isSpeakerOn = false;

        const LOGIN_STORAGE_KEY = 'rajashri_chat_session_v1';
        const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

        const rtcConfig = {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' }
            ]
        };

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

        const callModal = document.getElementById('call-modal');
        const callPartnerLabel = document.getElementById('call-partner-label');
        const callStatusLabel = document.getElementById('call-status-label');
        const remoteVideo = document.getElementById('remote-video');
        const localVideo = document.getElementById('local-video');
        const acceptCallBtn = document.getElementById('accept-call-btn');
        const speakerBtn = document.getElementById('speaker-btn');
        const speakerIconSvg = document.getElementById('speaker-icon-svg');
        const muteBtn = document.getElementById('mute-btn');
        const muteIconSvg = document.getElementById('mute-icon-svg');

        function setNativeCallState(active, speakerEnabled) {
            try {
                if (window.AndroidBridge && typeof window.AndroidBridge.setCallState === 'function') {
                    window.AndroidBridge.setCallState(!!active, !!speakerEnabled);
                }
            } catch (e) {}
        }

        function setNativeSpeaker(speakerEnabled) {
            try {
                if (window.AndroidBridge && typeof window.AndroidBridge.setSpeakerphone === 'function') {
                    window.AndroidBridge.setSpeakerphone(!!speakerEnabled);
                }
            } catch (e) {}
        }

        function getSavedSessionPassword() {
            try {
                let raw = null;
                if (window.AndroidBridge && typeof window.AndroidBridge.getSavedSession === 'function') {
                    raw = window.AndroidBridge.getSavedSession();
                } else {
                    raw = localStorage.getItem(LOGIN_STORAGE_KEY);
                }
                if (!raw) return null;
                const parsed = JSON.parse(raw);
                if (!parsed || !parsed.password || !parsed.savedAt) return null;
                if (Date.now() - Number(parsed.savedAt) > THIRTY_DAYS_MS) {
                    clearSavedSessionPassword();
                    return null;
                }
                return String(parsed.password);
            } catch (e) {
                return null;
            }
        }

        function saveCredentialsForBackground(password) {
            const payload = JSON.stringify({
                password: password,
                savedAt: Date.now()
            });
            try {
                localStorage.setItem(LOGIN_STORAGE_KEY, payload);
            } catch (e) {}
            try {
                if (window.AndroidBridge && typeof window.AndroidBridge.saveSessionPassword === 'function') {
                    window.AndroidBridge.saveSessionPassword(password);
                }
            } catch (e) {}
        }

        function clearSavedSessionPassword() {
            try {
                localStorage.removeItem(LOGIN_STORAGE_KEY);
            } catch (e) {}
            try {
                if (window.AndroidBridge && typeof window.AndroidBridge.clearSessionPassword === 'function') {
                    window.AndroidBridge.clearSessionPassword();
                }
            } catch (e) {}
        }

        function triggerNativeNotification(title, body) {
            try {
                if (window.AndroidBridge && typeof window.AndroidBridge.showNotification === 'function') {
                    window.AndroidBridge.showNotification(title, body);
                    return;
                }
            } catch (e) {}

            if ('Notification' in window && Notification.permission === 'granted') {
                try {
                    new Notification(title, { body: body });
                } catch (e) {}
            }
        }

        function requestBrowserNotificationPermission() {
            if ('Notification' in window && Notification.permission === 'default') {
                Notification.requestPermission().catch(() => {});
            }
        }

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
            requestBrowserNotificationPermission();
            initSocket(password);
        }

        loginBtn.addEventListener('click', handleLogin);

        pwdInput.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                handleLogin();
            }
        });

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

            socket.on('connect_error', (err) => {
                clearSavedSessionPassword();
                loginScreen.style.display = 'flex';
                chatScreen.style.display = 'none';
                showError(
                    err.message ||
                    'Chukicha Password! Parat try kara.'
                );
                socket.disconnect();
            });

            socket.on('login_success', (data) => {
                currentUser = data.username;
                saveCredentialsForBackground(password);
                loginScreen.style.display = 'none';
                chatScreen.style.display = 'flex';

                partnerName =
                    currentUser === 'Pandhari'
                        ? 'Rajashri'
                        : 'Pandhari';

                chatPartnerName.textContent = partnerName;

                updatePartnerStatus(
                    data.onlineUsers.includes(partnerName),
                    data.lastSeen
                );

                messagesContainer.innerHTML = '';
                data.history.forEach(appendMessage);
                scrollToBottom();

                socket.emit('mark_history_seen');
            });

            socket.on('user_status_change', (data) => {
                if (data.username === partnerName) {
                    updatePartnerStatus(
                        data.online,
                        data.lastSeen
                    );
                }
            });

            socket.on('receive_message', (msg) => {
                appendMessage(msg);
                scrollToBottom();

                if (msg.sender === partnerName) {
                    playBeep();
                    const previewText = msg.text
                        ? msg.text
                        : (msg.image ? '📷 Photo sent' : (msg.audio ? '🎤 Voice message' : 'New message'));
                    triggerNativeNotification(partnerName, previewText);
                    socket.emit('mark_as_seen', msg.id);
                }
            });

            socket.on('message_updated', (data) => {
                const msgDiv = document.getElementById('msg-' + data.id);
                if (msgDiv) {
                    if (data.deleted) {
                        msgDiv.classList.add('deleted');
                        msgDiv.querySelector('.msg-body').textContent = 'This message was deleted';
                    } else if (data.text) {
                        msgDiv.querySelector('.msg-body').textContent = data.text + ' (edited)';
                    }
                }
            });

            socket.on('reaction_update', (data) => {
                const badge = document.getElementById('reaction-' + data.messageId);
                if (badge) {
                    badge.textContent = data.reaction;
                    badge.classList.toggle('active', !!data.reaction);
                }
            });

            socket.on('user_typing', (data) => {
                if (data.username === partnerName) {
                    if (data.typing) {
                        partnerStatus.textContent = 'Typing...';
                        partnerStatus.classList.add('typing');
                    } else {
                        partnerStatus.textContent = 'Online';
                        partnerStatus.classList.remove('typing');
                    }
                }
            });

            socket.on('message_seen_update', (data) => {
                if (data.viewer === partnerName) {
                    const messageElement = document.getElementById('msg-' + data.messageId);
                    if (messageElement && messageElement.classList.contains('sent')) {
                        messageElement.classList.add('seen');
                    }
                }
            });

            socket.on('history_seen_update', (data) => {
                if (data.viewer === partnerName) {
                    const sentMessages = messagesContainer.querySelectorAll('.message.sent:not(.seen)');
                    sentMessages.forEach(msg => msg.classList.add('seen'));
                }
            });

            socket.on('incoming_call', (data) => {
                pendingOffer = data.offer;
                pendingVideoCall = !!data.video;
                isSpeakerOn = pendingVideoCall;
                updateSpeakerButtonUI();
                setNativeCallState(true, isSpeakerOn);
                callPartnerLabel.textContent = data.from || partnerName;
                callStatusLabel.textContent = pendingVideoCall ? 'Incoming Video Call...' : 'Incoming Voice Call...';
                acceptCallBtn.style.display = 'flex';
                callModal.style.display = 'flex';
                triggerNativeNotification(
                    data.from || partnerName,
                    pendingVideoCall ? 'Incoming Video Call' : 'Incoming Voice Call'
                );
            });

            socket.on('call_answered', async (data) => {
                if (peerConnection && data.answer) {
                    await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
                    callStatusLabel.textContent = 'Connected';
                }
            });

            socket.on('ice_candidate', async (data) => {
                if (peerConnection && data.candidate) {
                    try {
                        await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
                    } catch (e) {}
                }
            });

            socket.on('call_ended', () => {
                cleanupCallLocal();
            });
        }

        window.addEventListener('DOMContentLoaded', () => {
            const savedPwd = getSavedSessionPassword();
            if (savedPwd) {
                pwdInput.value = savedPwd;
                initSocket(savedPwd);
            }
        });

        async function createPeerConnection(isVideo) {
            peerConnection = new RTCPeerConnection(rtcConfig);

            localStream = await navigator.mediaDevices.getUserMedia({
                audio: true,
                video: isVideo ? { facingMode: 'user' } : false
            });

            localVideo.srcObject = localStream;
            localVideo.style.display = isVideo ? 'block' : 'none';
            remoteVideo.style.display = isVideo ? 'block' : 'none';

            isSpeakerOn = !!isVideo;
            updateSpeakerButtonUI();
            setNativeCallState(true, isSpeakerOn);

            localStream.getTracks().forEach(track => {
                peerConnection.addTrack(track, localStream);
            });

            peerConnection.ontrack = (event) => {
                if (event.streams && event.streams[0]) {
                    remoteVideo.srcObject = event.streams[0];
                }
            };

            peerConnection.onicecandidate = (event) => {
                if (event.candidate && socket && partnerName) {
                    socket.emit('ice_candidate', {
                        to: partnerName,
                        candidate: event.candidate
                    });
                }
            };
        }

        async function startCall(isVideo) {
            if (!socket || !partnerName) return alert('Pehle chat mein login karein.');
            try {
                acceptCallBtn.style.display = 'none';
                callPartnerLabel.textContent = partnerName;
                callStatusLabel.textContent = isVideo ? 'Calling (Video)...' : 'Calling (Voice)...';
                callModal.style.display = 'flex';

                await createPeerConnection(isVideo);
                const offer = await peerConnection.createOffer();
                await peerConnection.setLocalDescription(offer);

                socket.emit('call_user', {
                    to: partnerName,
                    from: currentUser,
                    offer: offer,
                    video: isVideo
                });
            } catch (err) {
                alert('Mic/Camera permission zaroori hai call ke liye.');
                cleanupCallLocal();
            }
        }

        async function acceptIncomingCall() {
            if (!pendingOffer || !socket) return;
            try {
                acceptCallBtn.style.display = 'none';
                callStatusLabel.textContent = 'Connecting...';

                await createPeerConnection(pendingVideoCall);
                await peerConnection.setRemoteDescription(new RTCSessionDescription(pendingOffer));
                const answer = await peerConnection.createAnswer();
                await peerConnection.setLocalDescription(answer);

                socket.emit('answer_call', {
                    to: partnerName,
                    answer: answer
                });
                callStatusLabel.textContent = 'Connected';
                pendingOffer = null;
            } catch (err) {
                alert('Call connect nahi ho paya.');
                endCall(true);
            }
        }

        function updateSpeakerButtonUI() {
            if (isSpeakerOn) {
                speakerBtn.classList.add('active-mode');
                speakerBtn.setAttribute('title', 'Speaker On');
                speakerIconSvg.innerHTML =
                    '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>' +
                    '<path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>' +
                    '<path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>';
            } else {
                speakerBtn.classList.remove('active-mode');
                speakerBtn.setAttribute('title', 'Earpiece');
                speakerIconSvg.innerHTML =
                    '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>' +
                    '<line x1="23" y1="9" x2="17" y2="15"/>' +
                    '<line x1="17" y1="9" x2="23" y2="15"/>';
            }
        }

        function toggleSpeakerCall() {
            isSpeakerOn = !isSpeakerOn;
            updateSpeakerButtonUI();
            setNativeSpeaker(isSpeakerOn);
        }

        function updateMuteButtonUI() {
            if (isMuted) {
                muteBtn.classList.add('active-mode');
                muteBtn.setAttribute('aria-label', 'Unmute Mic');
                muteBtn.setAttribute('title', 'Unmute');
                muteIconSvg.innerHTML =
                    '<line x1="1" y1="1" x2="23" y2="23"/>' +
                    '<path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/>' +
                    '<path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/>' +
                    '<line x1="12" y1="19" x2="12" y2="23"/>' +
                    '<line x1="8" y1="23" x2="16" y2="23"/>';
            } else {
                muteBtn.classList.remove('active-mode');
                muteBtn.setAttribute('aria-label', 'Mute Mic');
                muteBtn.setAttribute('title', 'Mute');
                muteIconSvg.innerHTML =
                    '<rect x="9" y="2" width="6" height="11" rx="3"/>' +
                    '<path d="M5 10v1a7 7 0 0 0 14 0v-1"/>' +
                    '<line x1="12" y1="18" x2="12" y2="22"/>' +
                    '<line x1="8" y1="22" x2="16" y2="22"/>';
            }
        }

        function toggleMuteCall() {
            if (!localStream) return;
            isMuted = !isMuted;
            localStream.getAudioTracks().forEach(track => {
                track.enabled = !isMuted;
            });
            updateMuteButtonUI();
        }

        function endCall(notifyPartner) {
            if (notifyPartner && socket && partnerName) {
                socket.emit('end_call', { to: partnerName });
            }
            cleanupCallLocal();
        }

        function cleanupCallLocal() {
            if (peerConnection) {
                peerConnection.close();
                peerConnection = null;
            }
            if (localStream) {
                localStream.getTracks().forEach(track => track.stop());
                localStream = null;
            }
            localVideo.srcObject = null;
            remoteVideo.srcObject = null;
            pendingOffer = null;
            isMuted = false;
            isSpeakerOn = false;
            updateMuteButtonUI();
            updateSpeakerButtonUI();
            setNativeCallState(false, false);
            acceptCallBtn.style.display = 'none';
            callModal.style.display = 'none';
        }

        function updatePartnerStatus(isOnline, lastSeenTime) {
            if (partnerStatus.classList.contains('typing')) return;

            if (isOnline) {
                partnerStatus.textContent = 'Online';
                partnerStatus.classList.add('online');
                statusDot.classList.add('online');
            } else {
                const timeStr = lastSeenTime ? 'Last seen ' + lastSeenTime : 'Offline';
                partnerStatus.textContent = timeStr;
                partnerStatus.classList.remove('online');
                statusDot.classList.remove('online');
            }
        }

        const seenSvg =
            '<svg viewBox="0 0 24 24">' +
            '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10' +
            ' 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41' +
            'L10 14.17l7.59-7.59L19 8l-9 9z"/>' +
            '</svg>';

        function openModal(src) {
            document.getElementById('modal-img').src = src;
            document.getElementById('img-modal').style.display = 'flex';
        }

        function showContextMenu(e, msg) {
            e.preventDefault();
            selectedMessageData = msg;
            const isSent = msg.sender === currentUser;

            document.getElementById('edit-opt-btn').style.display =
                isSent && !msg.deleted && msg.text ? 'block' : 'none';

            document.getElementById('del-opt-btn').style.display =
                isSent && !msg.deleted ? 'block' : 'none';

            actionMenu.style.left = Math.min(e.pageX, window.innerWidth - 120) + 'px';
            actionMenu.style.top = Math.min(e.pageY, window.innerHeight - 100) + 'px';
            actionMenu.style.display = 'flex';
        }

        function triggerReply() {
            activeReplyId = selectedMessageData.id;
            replyText.textContent = 'Replying to: ' + (selectedMessageData.text || 'Media');
            replyBar.style.display = 'flex';
            actionMenu.style.display = 'none';
        }

        function cancelReply() {
            activeReplyId = null;
            replyBar.style.display = 'none';
        }

        function triggerEdit() {
            actionMenu.style.display = 'none';
            const newText = prompt('Edit message:', selectedMessageData.text);
            if (newText && newText.trim()) {
                socket.emit('edit_message', {
                    messageId: selectedMessageData.id,
                    newText: newText.trim()
                });
            }
        }

        function triggerDelete() {
            actionMenu.style.display = 'none';
            if (confirm('Delete this message for everyone?')) {
                socket.emit('delete_message', {
                    messageId: selectedMessageData.id
                });
            }
        }

        function toggleReaction(msgId) {
            socket.emit('toggle_reaction', {
                messageId: msgId,
                reaction: '❤️'
            });
        }

        function appendMessage(msg) {
            const div = document.createElement('div');
            const isSent = msg.sender === currentUser;

            div.className =
                'message ' +
                (isSent ? 'sent' : 'received') +
                (msg.deleted ? ' deleted' : '');

            if (isSent && msg.seenBy.includes(partnerName)) {
                div.classList.add('seen');
            }

            div.id = 'msg-' + msg.id;
            div.ondblclick = () => toggleReaction(msg.id);
            div.oncontextmenu = (e) => showContextMenu(e, msg);

            let contentHTML = '';

            if (msg.replyTo) {
                contentHTML += '<div class="quoted-reply">Replying to a message</div>';
            }

            if (msg.deleted) {
                contentHTML += '<div class="msg-body">This message was deleted</div>';
            } else if (msg.image) {
                contentHTML +=
                    '<img src="' + msg.image + '" class="chat-image" ' +
                    'onclick="openModal(\\'' + msg.image + '\\')" />';
            } else if (msg.audio) {
                contentHTML +=
                    '<audio controls class="audio-player" src="' + msg.audio + '"></audio>';
            } else {
                contentHTML += '<div class="msg-body">' + msg.text + '</div>';
            }

            const reactionActive = msg.reaction ? 'active' : '';
            const reactionText = msg.reaction || '';

            div.innerHTML =
                contentHTML +
                '<div id="reaction-' + msg.id + '" class="reaction-badge ' + reactionActive + '">' +
                reactionText +
                '</div>' +
                '<div class="message-meta-wrapper">' +
                '<div class="time">' + msg.time + '</div>' +
                (isSent ? '<div class="seen-icon">' + seenSvg + '</div>' : '') +
                '</div>';

            messagesContainer.appendChild(div);
        }

        function sendMessage() {
            const text = messageInput.value.trim();
            if (!text || !socket) return;

            socket.emit('send_message', {
                text,
                replyToId: activeReplyId
            });

            messageInput.value = '';
            cancelReply();
            handleTyping(true);
        }

        function handleImageUpload(e) {
            const file = e.target.files[0];
            if (!file || !socket) return;

            if (file.size > 5 * 1024 * 1024) {
                return alert('Image 5MB pekhsha lahan pahije');
            }

            const reader = new FileReader();
            reader.onload = function(evt) {
                socket.emit('send_message', {
                    image: evt.target.result,
                    replyToId: activeReplyId
                });
                cancelReply();
            };
            reader.readAsDataURL(file);
            e.target.value = '';
        }

        async function toggleAudioRecording() {
            const micBtn = document.getElementById('mic-btn');

            if (!isRecording) {
                try {
                    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                    mediaRecorder = new MediaRecorder(stream);
                    audioChunks = [];

                    mediaRecorder.ondataavailable = e => audioChunks.push(e.data);
                    mediaRecorder.onstop = () => {
                        const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
                        const reader = new FileReader();
                        reader.onload = function(evt) {
                            socket.emit('send_message', {
                                audio: evt.target.result,
                                replyToId: activeReplyId
                            });
                            cancelReply();
                        };
                        reader.readAsDataURL(audioBlob);
                    };

                    mediaRecorder.start();
                    isRecording = true;
                    micBtn.classList.add('rec-active');
                } catch(err) {
                    alert('Mic permission zaroori hai.');
                }
            } else {
                mediaRecorder.stop();
                isRecording = false;
                micBtn.classList.remove('rec-active');
            }
        }

        function handleTyping(stopImmediately = false) {
            if (!socket || !partnerName) return;

            if (stopImmediately) {
                isTyping = false;
                socket.emit('typing_status', false);
                clearTimeout(typingTimeout);
                return;
            }

            if (!isTyping) {
                isTyping = true;
                socket.emit('typing_status', true);
            }

            clearTimeout(typingTimeout);
            typingTimeout = setTimeout(() => {
                isTyping = false;
                socket.emit('typing_status', false);
            }, 1500);
        }

        messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                sendMessage();
            }
        });

        function scrollToBottom(smooth = false) {
            messagesContainer.scrollTo({
                top: messagesContainer.scrollHeight,
                behavior: smooth ? 'smooth' : 'auto'
            });
        }

    </script>
</body>
</html>
    `);
});

io.use((socket, next) => {
    const password = socket.handshake.auth.password;
    const username = PASSWORD_USER_MAP[password];

    if (!username) {
        return next(new Error('Chukicha password! Invalid login.'));
    }

    socket.username = username;
    next();
});

io.on('connection', (socket) => {
    const username = socket.username;
    activeUsers.set(socket.id, username);

    const connectedUsernames = Array.from(new Set(activeUsers.values()));
    const partner = username === 'Pandhari' ? 'Rajashri' : 'Pandhari';

    socket.emit('login_success', {
        username: username,
        history: messageHistory,
        onlineUsers: connectedUsernames,
        lastSeen: lastSeenMap.get(partner) || null
    });

    socket.broadcast.emit('user_status_change', {
        username: username,
        online: true
    });

    socket.on('send_message', (data) => {
        const now = Date.now();
        const lastMsgTime = userMessageTimes.get(socket.id) || 0;
        if (now - lastMsgTime < RATE_LIMIT_MS) return;
        userMessageTimes.set(socket.id, now);

        if (!data) return;

        const isPartnerOnline = Array.from(activeUsers.values()).includes(partner);

        const messageObj = {
            id: Date.now() + Math.random().toString(36).substring(2, 5),
            sender: username,
            createdAt: now,
            time: formatISTTime(new Date(now)),
            seenBy: isPartnerOnline ? [partner] : [],
            reaction: null,
            replyTo: data.replyToId || null,
            deleted: false
        };

        if (data.image && typeof data.image === 'string') {
            messageObj.image = data.image;
        } else if (data.audio && typeof data.audio === 'string') {
            messageObj.audio = data.audio;
        } else if (data.text && typeof data.text === 'string') {
            const trimmedText = data.text.trim();
            if (trimmedText.length === 0 || trimmedText.length > 500) return;
            messageObj.text = escapeHTML(trimmedText);
        } else {
            return;
        }

        messageHistory.push(messageObj);
        if (messageHistory.length > MAX_HISTORY) {
            messageHistory.shift();
        }

        io.emit('receive_message', messageObj);
    });

    socket.on('edit_message', (data) => {
        const msg = messageHistory.find(m => m.id === data.messageId && m.sender === username);
        if (msg && !msg.deleted) {
            msg.text = escapeHTML(data.newText);
            io.emit('message_updated', { id: msg.id, text: msg.text });
        }
    });

    socket.on('delete_message', (data) => {
        const msg = messageHistory.find(m => m.id === data.messageId && m.sender === username);
        if (msg) {
            msg.deleted = true;
            delete msg.text;
            delete msg.image;
            delete msg.audio;
            io.emit('message_updated', { id: msg.id, deleted: true });
        }
    });

    socket.on('toggle_reaction', (data) => {
        const msg = messageHistory.find(m => m.id === data.messageId);
        if (msg) {
            msg.reaction = msg.reaction === data.reaction ? null : data.reaction;
            io.emit('reaction_update', { messageId: msg.id, reaction: msg.reaction || '' });
        }
    });

    socket.on('typing_status', (isTyping) => {
        socket.broadcast.emit('user_typing', { username: username, typing: isTyping });
    });

    socket.on('mark_as_seen', (messageId) => {
        const messageIndex = messageHistory.findIndex(msg => msg.id === messageId);
        if (messageIndex !== -1 && !messageHistory[messageIndex].seenBy.includes(username)) {
            messageHistory[messageIndex].seenBy.push(username);
            io.emit('message_seen_update', { messageId: messageId, viewer: username });
        }
    });

    socket.on('mark_history_seen', () => {
        let historyChanged = false;
        messageHistory = messageHistory.map(msg => {
            if (msg.sender !== username && !msg.seenBy.includes(username)) {
                msg.seenBy.push(username);
                historyChanged = true;
            }
            return msg;
        });

        if (historyChanged) {
            io.emit('history_seen_update', { viewer: username });
        }
    });

    socket.on('call_user', (data) => {
        latestCallAlert = {
            to: data.to,
            from: username,
            video: !!data.video,
            createdAt: Date.now()
        };
        for (const [sockId, user] of activeUsers.entries()) {
            if (user === data.to) {
                io.to(sockId).emit('incoming_call', {
                    from: username,
                    offer: data.offer,
                    video: data.video
                });
            }
        }
    });

    socket.on('answer_call', (data) => {
        for (const [sockId, user] of activeUsers.entries()) {
            if (user === data.to) {
                io.to(sockId).emit('call_answered', {
                    from: username,
                    answer: data.answer
                });
            }
        }
    });

    socket.on('ice_candidate', (data) => {
        for (const [sockId, user] of activeUsers.entries()) {
            if (user === data.to) {
                io.to(sockId).emit('ice_candidate', {
                    from: username,
                    candidate: data.candidate
                });
            }
        }
    });

    socket.on('end_call', (data) => {
        for (const [sockId, user] of activeUsers.entries()) {
            if (user === data.to) {
                io.to(sockId).emit('call_ended', { from: username });
            }
        }
    });

    socket.on('disconnect', () => {
        activeUsers.delete(socket.id);
        userMessageTimes.delete(socket.id);

        const isStillConnected = Array.from(activeUsers.values()).includes(username);

        if (!isStillConnected) {
            const timeNow = formatISTTime(new Date());
            lastSeenMap.set(username, timeNow);
            io.emit('user_status_change', {
                username: username,
                online: false,
                lastSeen: timeNow
            });
        }
    });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`
================================
   RAJASHRI & PANDHARI CHAT ❤️
================================
Server active on port: ${PORT}
`);
});
