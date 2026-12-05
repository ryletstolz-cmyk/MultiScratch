(function () {
    'use strict';

    const ICE_SERVERS = [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' }
    ];

    window.MultiScratchLiveMesh = function createLiveMesh({
        getProjectId,
        getMyClientId,
        getMyProfile,
        sendSignal,
        onCursor,
        onBlockDrag,
        onSyncPoke,
        onTransportChange
    }) {
        let activeProjectId = null;
        let bc = null;
        let helloSentForId = null;
        const bcPeers = new Set();

        const peers = new Map(); // remoteClientId -> { pc, dc, iceQueue, outIce, iceTimer, failed }

        function notifyTransportChange() {
            if (typeof onTransportChange === 'function') {
                onTransportChange();
            }
        }

        function postBc(payload) {
            if (!bc) return;
            try {
                bc.postMessage(payload);
            } catch {
                // ignore BroadcastChannel send errors
            }
        }

        function sendHelloIfNeeded() {
            const myId = getMyClientId();
            if (!bc || !myId || helloSentForId === myId) return;
            helloSentForId = myId;
            postBc({ kind: 'bc:hello', clientId: myId });
        }

        function handleIncomingPacket(msg, fromBc = false) {
            if (!msg || typeof msg !== 'object') return;
            const myId = getMyClientId();
            if (!msg.clientId || (myId && msg.clientId === myId)) return;

            if (fromBc && msg.kind !== 'bc:bye' && !bcPeers.has(msg.clientId)) {
                bcPeers.add(msg.clientId);
                cleanupPeer(msg.clientId);
                notifyTransportChange();
            }

            switch (msg.kind) {
            case 'bc:hello': {
                const isNew = !bcPeers.has(msg.clientId);
                bcPeers.add(msg.clientId);
                cleanupPeer(msg.clientId);
                if (myId) {
                    postBc({ kind: 'bc:ack', clientId: myId });
                }
                if (isNew) notifyTransportChange();
                break;
            }
            case 'bc:ack': {
                const isNew = !bcPeers.has(msg.clientId);
                bcPeers.add(msg.clientId);
                cleanupPeer(msg.clientId);
                if (isNew) notifyTransportChange();
                break;
            }
            case 'bc:bye': {
                if (bcPeers.delete(msg.clientId)) {
                    notifyTransportChange();
                }
                break;
            }
            case 'cursor': {
                if (msg.cursor && typeof onCursor === 'function') {
                    onCursor({
                        clientId: msg.clientId,
                        displayName: msg.displayName,
                        color: msg.color,
                        avatar: msg.avatar,
                        cursor: msg.cursor
                    });
                }
                break;
            }
            case 'drag': {
                if (msg.drag && typeof onBlockDrag === 'function') {
                    onBlockDrag({
                        clientId: msg.clientId,
                        displayName: msg.displayName,
                        color: msg.color,
                        drag: msg.drag
                    });
                }
                break;
            }
            case 'poke': {
                if (typeof onSyncPoke === 'function') {
                    onSyncPoke(msg.revision || 0);
                }
                break;
            }
            default:
                break;
            }
        }

        function cleanupPeer(remoteClientId) {
            const entry = peers.get(remoteClientId);
            if (!entry) return;
            if (entry.iceTimer) {
                clearTimeout(entry.iceTimer);
                entry.iceTimer = null;
            }
            if (entry.dc) {
                try { entry.dc.close(); } catch {}
                entry.dc = null;
            }
            if (entry.pc) {
                try { entry.pc.close(); } catch {}
                entry.pc = null;
            }
            peers.delete(remoteClientId);
        }

        function flushOutIce(remoteClientId) {
            const entry = peers.get(remoteClientId);
            if (!entry) return;
            entry.iceTimer = null;
            if (entry.outIce.length === 0) return;
            const batch = entry.outIce.splice(0, entry.outIce.length);
            sendSignal(remoteClientId, 'ice-batch', batch);
        }

        function bindDataChannel(remoteClientId, entry, channel) {
            entry.dc = channel;
            channel.onopen = () => {
                notifyTransportChange();
            };
            channel.onclose = () => {
                if (entry.dc === channel) entry.dc = null;
                notifyTransportChange();
            };
            channel.onerror = () => {
                if (entry.dc === channel) entry.dc = null;
                notifyTransportChange();
            };
            channel.onmessage = ev => {
                try {
                    const parsed = JSON.parse(ev.data);
                    handleIncomingPacket(parsed);
                } catch {
                    // ignore malformed packet
                }
            };
        }

        function getOrCreatePeer(remoteClientId) {
            let entry = peers.get(remoteClientId);
            if (entry && entry.pc) return entry;
            if (typeof RTCPeerConnection !== 'function') return null;

            const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
            entry = {
                pc,
                dc: null,
                iceQueue: [],
                outIce: [],
                iceTimer: null,
                failed: false
            };
            peers.set(remoteClientId, entry);

            pc.onicecandidate = ev => {
                if (!ev.candidate) return;
                entry.outIce.push(ev.candidate);
                if (!entry.iceTimer) {
                    entry.iceTimer = setTimeout(() => flushOutIce(remoteClientId), 60);
                }
            };

            pc.ondatachannel = ev => {
                if (ev && ev.channel) {
                    bindDataChannel(remoteClientId, entry, ev.channel);
                }
            };

            pc.onconnectionstatechange = () => {
                const st = pc.connectionState;
                if (st === 'failed' || st === 'closed') {
                    entry.failed = true;
                    cleanupPeer(remoteClientId);
                    notifyTransportChange();
                } else if (st === 'connected') {
                    notifyTransportChange();
                }
            };

            return entry;
        }

        async function connectToPeerIfInitiator(remoteClientId) {
            const myId = getMyClientId();
            if (!activeProjectId || !myId || !remoteClientId || myId === remoteClientId) return;
            if (bcPeers.has(remoteClientId)) return;
            if (myId >= remoteClientId) return; // lower ID initiates to avoid glare
            if (peers.has(remoteClientId)) return;

            const entry = getOrCreatePeer(remoteClientId);
            if (!entry) return;
            try {
                const channel = entry.pc.createDataChannel('ms-live', {
                    ordered: true
                });
                bindDataChannel(remoteClientId, entry, channel);
                const offer = await entry.pc.createOffer();
                await entry.pc.setLocalDescription(offer);
                sendSignal(remoteClientId, 'offer', entry.pc.localDescription);
            } catch {
                cleanupPeer(remoteClientId);
            }
        }

        async function drainIceQueue(entry) {
            while (entry.iceQueue.length > 0 && entry.pc && entry.pc.remoteDescription) {
                const cand = entry.iceQueue.shift();
                try {
                    await entry.pc.addIceCandidate(new RTCIceCandidate(cand));
                } catch {
                    // ignore transient ICE candidate error
                }
            }
        }

        async function handleSignal(msg) {
            if (!activeProjectId || !msg || !msg.fromClientId) return;
            const fromId = msg.fromClientId;
            if (fromId === getMyClientId() || bcPeers.has(fromId)) return;

            const entry = getOrCreatePeer(fromId);
            if (!entry || !entry.pc) return;

            try {
                if (msg.signalType === 'offer' && msg.data) {
                    if (entry.pc.signalingState !== 'stable') {
                        const myId = getMyClientId();
                        if (myId && myId < fromId) return; // lower ID keeps its own offer
                    }
                    await entry.pc.setRemoteDescription(new RTCSessionDescription(msg.data));
                    await drainIceQueue(entry);
                    const answer = await entry.pc.createAnswer();
                    await entry.pc.setLocalDescription(answer);
                    sendSignal(fromId, 'answer', entry.pc.localDescription);
                } else if (msg.signalType === 'answer' && msg.data) {
                    if (entry.pc.signalingState === 'have-local-offer') {
                        await entry.pc.setRemoteDescription(new RTCSessionDescription(msg.data));
                        await drainIceQueue(entry);
                    }
                } else if (msg.signalType === 'ice' && msg.data) {
                    if (entry.pc.remoteDescription) {
                        await entry.pc.addIceCandidate(new RTCIceCandidate(msg.data));
                    } else {
                        entry.iceQueue.push(msg.data);
                    }
                } else if (msg.signalType === 'ice-batch' && Array.isArray(msg.data)) {
                    for (const cand of msg.data) {
                        if (!cand) continue;
                        if (entry.pc.remoteDescription) {
                            await entry.pc.addIceCandidate(new RTCIceCandidate(cand));
                        } else {
                            entry.iceQueue.push(cand);
                        }
                    }
                }
            } catch {
                // ignore transient WebRTC signaling mismatch
            }
        }

        function start(projectId) {
            const targetProjectId = projectId || (typeof getProjectId === 'function' ? getProjectId() : null);
            if (!targetProjectId) return;
            if (activeProjectId === targetProjectId && bc) {
                sendHelloIfNeeded();
                return;
            }
            stop();
            activeProjectId = targetProjectId;
            if (typeof BroadcastChannel === 'function') {
                try {
                    bc = new BroadcastChannel(`multiscratch_live_${targetProjectId}`);
                    bc.onmessage = ev => handleIncomingPacket(ev.data, true);
                    sendHelloIfNeeded();
                } catch {
                    bc = null;
                }
            }
        }

        function stop() {
            const myId = getMyClientId();
            if (bc && myId) {
                postBc({ kind: 'bc:bye', clientId: myId });
            }
            if (bc) {
                try { bc.close(); } catch {}
                bc = null;
            }
            helloSentForId = null;
            bcPeers.clear();
            for (const cid of Array.from(peers.keys())) {
                cleanupPeer(cid);
            }
            activeProjectId = null;
        }

        function syncPeers(clients) {
            sendHelloIfNeeded();
            const list = Array.isArray(clients) ? clients : [];
            const myId = getMyClientId();
            const activeIds = new Set(list.map(c => c && c.clientId).filter(Boolean));

            for (const cid of Array.from(bcPeers)) {
                if (!activeIds.has(cid)) {
                    bcPeers.delete(cid);
                }
            }
            for (const cid of Array.from(peers.keys())) {
                if (!activeIds.has(cid) || bcPeers.has(cid)) {
                    cleanupPeer(cid);
                }
            }
            if (activeProjectId && myId) {
                for (const c of list) {
                    if (c && c.clientId && c.clientId !== myId) {
                        connectToPeerIfInitiator(c.clientId);
                    }
                }
            }
        }

        function buildEnvelope(kind, extra) {
            const myId = getMyClientId();
            if (!myId) return null;
            const profile = typeof getMyProfile === 'function' ? (getMyProfile() || {}) : {};
            return Object.assign({
                kind,
                clientId: myId,
                displayName: profile.displayName || 'Collaborator',
                color: profile.color || '#4C97FF',
                avatar: profile.avatar || 'preset:cat'
            }, extra);
        }

        function fanOut(envelope) {
            if (!envelope || !activeProjectId) return false;
            let deliveredLocalOrP2p = false;
            if (bc) {
                postBc(envelope);
                if (bcPeers.size > 0) deliveredLocalOrP2p = true;
            }
            if (peers.size > 0) {
                const json = JSON.stringify(envelope);
                for (const entry of peers.values()) {
                    if (entry.dc && entry.dc.readyState === 'open') {
                        try {
                            entry.dc.send(json);
                            deliveredLocalOrP2p = true;
                        } catch {
                            // ignore transient channel send error
                        }
                    }
                }
            }
            return deliveredLocalOrP2p;
        }

        function broadcastCursor(cursor) {
            if (!cursor) return false;
            return fanOut(buildEnvelope('cursor', { cursor }));
        }

        function broadcastBlockDrag(drag) {
            if (!drag) return false;
            return fanOut(buildEnvelope('drag', { drag }));
        }

        function broadcastSyncPoke(revision) {
            return fanOut(buildEnvelope('poke', { revision: revision || 0 }));
        }

        function isPeerDirect(cid) {
            if (bcPeers.has(cid)) return true;
            const entry = peers.get(cid);
            return Boolean(entry && entry.dc && entry.dc.readyState === 'open');
        }

        function needsHttpFallback(clients) {
            const myId = getMyClientId();
            const list = Array.isArray(clients) ? clients : [];
            for (const c of list) {
                if (!c || !c.clientId || c.clientId === myId) continue;
                if (!isPeerDirect(c.clientId)) return true;
            }
            return false;
        }

        function isNegotiating(clients) {
            if (typeof RTCPeerConnection !== 'function') return false;
            const myId = getMyClientId();
            const list = Array.isArray(clients) ? clients : [];
            for (const c of list) {
                if (!c || !c.clientId || c.clientId === myId) continue;
                if (!isPeerDirect(c.clientId)) return true;
            }
            return false;
        }

        return {
            start,
            stop,
            syncPeers,
            handleSignal,
            broadcastCursor,
            broadcastBlockDrag,
            broadcastSyncPoke,
            isPeerDirect,
            needsHttpFallback,
            isNegotiating
        };
    };
})();
