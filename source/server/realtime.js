import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { checkSafetyText } from './safetyFilter.js';

const MAX_CHAT_HISTORY = 100;
const MAX_ACTIVITY_HISTORY = 80;

export function createRealtimeServer(httpServer, store) {
    const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
    const rooms = new Map();

    function getOrCreateRoom(projectId) {
        let room = rooms.get(projectId);
        if (!room) {
            room = {
                clients: new Map(),
                groupTest: {
                    active: false,
                    startedBy: null,
                    startedAt: null,
                    revision: null
                },
                chat: [],
                activity: []
            };
            rooms.set(projectId, room);
        }
        return room;
    }

    function send(ws, payload) {
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(payload));
        }
    }

    function broadcast(room, payload, excludeClientId = null) {
        const serialized = JSON.stringify(payload);
        for (const [id, client] of room.clients.entries()) {
            if (excludeClientId && id === excludeClientId) continue;
            if (client.ws.readyState === WebSocket.OPEN) {
                client.ws.send(serialized);
            }
        }
    }

    function serializeClient(client) {
        return {
            clientId: client.clientId,
            memberKey: client.memberKey,
            displayName: client.displayName,
            role: client.role,
            color: client.color,
            avatar: client.avatar || 'preset:cat',
            presence: client.presence
        };
    }

    function sanitizeCursor(raw) {
        if (!raw || typeof raw !== 'object') return null;
        return {
            space: raw.space === 'blockly' ? 'blockly' : 'viewport',
            wx: Number.isFinite(raw.wx) ? Number(raw.wx) : 0,
            wy: Number.isFinite(raw.wy) ? Number(raw.wy) : 0,
            nx: Number.isFinite(raw.nx) ? Math.max(0, Math.min(1, Number(raw.nx))) : 0,
            ny: Number.isFinite(raw.ny) ? Math.max(0, Math.min(1, Number(raw.ny))) : 0,
            targetName: typeof raw.targetName === 'string' ? raw.targetName.slice(0, 64) : 'Sprite1',
            tab: ['code', 'costumes', 'sounds'].includes(raw.tab) ? raw.tab : 'code',
            down: Boolean(raw.down),
            visible: raw.visible !== false,
            at: Date.now()
        };
    }

    function sanitizeBlockDrag(raw) {
        if (!raw || typeof raw !== 'object') return null;
        if (!['start', 'move', 'end'].includes(raw.phase)) return null;
        return {
            phase: raw.phase,
            blockId: typeof raw.blockId === 'string' ? raw.blockId.slice(0, 80) : '',
            origBlockId: typeof raw.origBlockId === 'string' ? raw.origBlockId.slice(0, 80) : '',
            targetName: typeof raw.targetName === 'string' ? raw.targetName.slice(0, 64) : 'Sprite1',
            wx: Number.isFinite(raw.wx) ? Number(raw.wx) : 0,
            wy: Number.isFinite(raw.wy) ? Number(raw.wy) : 0,
            dropWx: Number.isFinite(raw.dropWx) ? Number(raw.dropWx) : 0,
            dropWy: Number.isFinite(raw.dropWy) ? Number(raw.dropWy) : 0,
            finalWx: Number.isFinite(raw.finalWx) ? Number(raw.finalWx) : 0,
            finalWy: Number.isFinite(raw.finalWy) ? Number(raw.finalWy) : 0,
            width: Number.isFinite(raw.width) ? Math.max(40, Math.min(480, Number(raw.width))) : 140,
            height: Number.isFinite(raw.height) ? Math.max(24, Math.min(320, Number(raw.height))) : 44,
            color: typeof raw.color === 'string' ? raw.color.slice(0, 24) : '#4C97FF',
            secondaryColor: typeof raw.secondaryColor === 'string' ? raw.secondaryColor.slice(0, 24) : '#3373CC',
            label: typeof raw.label === 'string' ? raw.label.slice(0, 48) : '',
            isNew: Boolean(raw.isNew),
            snapped: Boolean(raw.snapped),
            deleted: Boolean(raw.deleted),
            svgMarkup: typeof raw.svgMarkup === 'string' && raw.svgMarkup.length <= 50000 ? raw.svgMarkup : '',
            vbX: Number.isFinite(raw.vbX) ? Number(raw.vbX) : 0,
            vbY: Number.isFinite(raw.vbY) ? Number(raw.vbY) : 0,
            vbW: Number.isFinite(raw.vbW) ? Number(raw.vbW) : 0,
            vbH: Number.isFinite(raw.vbH) ? Number(raw.vbH) : 0,
            at: Date.now()
        };
    }

    function pushActivity(room, text, byName) {
        const entry = {
            id: crypto.randomUUID(),
            text,
            byName,
            at: Date.now()
        };
        room.activity.push(entry);
        if (room.activity.length > MAX_ACTIVITY_HISTORY) {
            room.activity.shift();
        }
        return entry;
    }

    function getRoomState(projectId) {
        const room = rooms.get(projectId);
        if (!room) {
            return {
                groupTest: { active: false, startedBy: null, startedAt: null, revision: null },
                onlineClients: [],
                chat: [],
                activity: []
            };
        }
        return {
            groupTest: { ...room.groupTest },
            onlineClients: Array.from(room.clients.values()).map(serializeClient),
            chat: [...room.chat],
            activity: [...room.activity]
        };
    }

    function refreshClientAuth(client) {
        const project = store.getProject(client.projectId);
        if (!project) return null;
        const member = project.members[client.memberKey];
        if (!member || member.kicked) return null;
        client.role = member.role;
        client.displayName = member.displayName;
        client.color = member.color;
        client.avatar = member.avatar || 'preset:cat';
        return { project, member };
    }

    wss.on('connection', (ws, req) => {
        const url = new URL(req.url || '/ws', 'http://localhost');
        const token = url.searchParams.get('token');
        const auth = store.verifyToken(token);

        if (!auth) {
            ws.close(4001, 'Invalid or expired session token.');
            return;
        }

        const { projectId, memberKey, member, project } = auth;
        if (member.kicked) {
            ws.close(4003, 'You have been removed from this project.');
            return;
        }

        const room = getOrCreateRoom(projectId);
        const clientId = crypto.randomUUID();
        const client = {
            clientId,
            ws,
            projectId,
            memberKey,
            displayName: member.displayName,
            role: member.role,
            color: member.color,
            avatar: member.avatar || 'preset:cat',
            presence: {
                activeTarget: 'Sprite1',
                activeTab: 'code',
                status: member.role === 'tester' ? 'testing' : (member.role === 'viewer' ? 'viewing' : 'editing')
            }
        };

        room.clients.set(clientId, client);

        send(ws, {
            type: 'room:init',
            clientId,
            member: {
                memberKey: member.memberKey,
                displayName: member.displayName,
                role: member.role,
                color: member.color,
                avatar: member.avatar || 'preset:cat'
            },
            projectMeta: store.sanitizeProjectForClient(project, member.role),
            revision: project.revision,
            clients: Array.from(room.clients.values()).map(serializeClient),
            groupTest: { ...room.groupTest },
            chat: project.allowChat ? [...room.chat] : [],
            activity: [...room.activity]
        });

        broadcast(room, {
            type: 'presence:joined',
            client: serializeClient(client)
        }, clientId);

        ws.on('message', raw => {
            let msg;
            try {
                msg = JSON.parse(raw.toString('utf8'));
            } catch {
                send(ws, { type: 'error', message: 'Malformed JSON message.' });
                return;
            }

            const current = refreshClientAuth(client);
            if (!current) {
                send(ws, { type: 'member:kicked', reason: 'Removed from project.' });
                ws.close(4003, 'Removed from project.');
                return;
            }

            const { project: liveProject, member: liveMember } = current;

            switch (msg.type) {
            case 'presence:update': {
                if (msg.presence && typeof msg.presence === 'object') {
                    client.presence = {
                        activeTarget: typeof msg.presence.activeTarget === 'string'
                            ? msg.presence.activeTarget.slice(0, 64)
                            : client.presence.activeTarget,
                        activeTab: typeof msg.presence.activeTab === 'string'
                            ? msg.presence.activeTab.slice(0, 24)
                            : client.presence.activeTab,
                        status: ['editing', 'testing', 'viewing'].includes(msg.presence.status)
                            ? msg.presence.status
                            : client.presence.status
                    };
                    broadcast(room, {
                        type: 'presence:updated',
                        client: serializeClient(client)
                    }, clientId);
                }
                break;
            }

            case 'project:patch': {
                if (liveMember.role !== 'owner' && liveMember.role !== 'editor') {
                    send(ws, {
                        type: 'error',
                        code: 'FORBIDDEN_ROLE',
                        message: `Your role (${liveMember.role}) cannot edit this project.`
                    });
                    return;
                }
                if (room.groupTest.active) {
                    send(ws, {
                        type: 'error',
                        code: 'GROUP_TEST_LOCKED',
                        message: 'Editing is paused while a Group Test is active.'
                    });
                    return;
                }
                try {
                    const result = store.applyTargetPatch(projectId, msg.patch);
                    const summary = typeof msg.summary === 'string' && msg.summary.trim()
                        ? msg.summary.trim().slice(0, 120)
                        : 'Updated project';
                    const activityEntry = pushActivity(room, `${liveMember.displayName}: ${summary}`, liveMember.displayName);

                    send(ws, {
                        type: 'project:ack',
                        revision: result.revision,
                        clientPatchId: msg.clientPatchId || null,
                        activityEntry
                    });

                    broadcast(room, {
                        type: 'project:patched',
                        revision: result.revision,
                        patch: msg.patch,
                        blockEvents: Array.isArray(msg.blockEvents) ? msg.blockEvents : [],
                        senderId: clientId,
                        senderName: liveMember.displayName,
                        summary,
                        activityEntry
                    }, clientId);
                } catch (err) {
                    send(ws, {
                        type: 'error',
                        code: err.code || 'PATCH_FAILED',
                        message: err.message
                    });
                }
                break;
            }

            case 'group-test:start': {
                if (liveMember.role !== 'owner') {
                    send(ws, {
                        type: 'error',
                        code: 'OWNER_ONLY',
                        message: 'Only the project owner can start a Group Test.'
                    });
                    return;
                }
                room.groupTest = {
                    active: true,
                    startedBy: liveMember.displayName,
                    startedAt: Date.now(),
                    revision: liveProject.revision
                };
                const activityEntry = pushActivity(room, `${liveMember.displayName} started a Group Test`, liveMember.displayName);
                broadcast(room, {
                    type: 'group-test:start',
                    groupTest: { ...room.groupTest },
                    activityEntry
                });
                break;
            }

            case 'group-test:restart': {
                if (liveMember.role !== 'owner') {
                    send(ws, {
                        type: 'error',
                        code: 'OWNER_ONLY',
                        message: 'Only the project owner can restart everyone.'
                    });
                    return;
                }
                if (!room.groupTest.active) {
                    send(ws, {
                        type: 'error',
                        code: 'NO_ACTIVE_GROUP_TEST',
                        message: 'No active Group Test to restart.'
                    });
                    return;
                }
                const activityEntry = pushActivity(room, `${liveMember.displayName} restarted the Group Test`, liveMember.displayName);
                broadcast(room, {
                    type: 'group-test:restart',
                    by: liveMember.displayName,
                    at: Date.now(),
                    activityEntry
                });
                break;
            }

            case 'group-test:end': {
                if (liveMember.role !== 'owner') {
                    send(ws, {
                        type: 'error',
                        code: 'OWNER_ONLY',
                        message: 'Only the project owner can end a Group Test.'
                    });
                    return;
                }
                room.groupTest = {
                    active: false,
                    startedBy: null,
                    startedAt: null,
                    revision: null
                };
                const activityEntry = pushActivity(room, `${liveMember.displayName} ended the Group Test`, liveMember.displayName);
                broadcast(room, {
                    type: 'group-test:end',
                    by: liveMember.displayName,
                    revision: liveProject.revision,
                    groupTest: { ...room.groupTest },
                    activityEntry
                });
                break;
            }

            case 'chat:send': {
                if (!liveProject.allowChat) {
                    send(ws, {
                        type: 'error',
                        code: 'CHAT_DISABLED',
                        message: 'Chat is disabled by the project owner.'
                    });
                    return;
                }
                const text = String(msg.text || '').trim().slice(0, 500);
                if (!text) return;
                const safety = checkSafetyText(text, 'Chat message');
                if (!safety.ok) {
                    send(ws, {
                        type: 'error',
                        code: safety.code,
                        message: safety.message,
                        reason: safety.reason
                    });
                    return;
                }
                const entry = {
                    id: crypto.randomUUID(),
                    memberKey: liveMember.memberKey,
                    displayName: liveMember.displayName,
                    role: liveMember.role,
                    color: liveMember.color,
                    avatar: liveMember.avatar || 'preset:cat',
                    text,
                    at: Date.now()
                };
                room.chat.push(entry);
                if (room.chat.length > MAX_CHAT_HISTORY) {
                    room.chat.shift();
                }
                broadcast(room, {
                    type: 'chat:message',
                    message: entry
                });
                break;
            }

            case 'live:signal': {
                const targetClientId = typeof msg.targetClientId === 'string' ? msg.targetClientId : '';
                const targetClient = room.clients.get(targetClientId);
                if (targetClient && targetClient.ws.readyState === WebSocket.OPEN) {
                    send(targetClient.ws, {
                        type: 'live:signal',
                        fromClientId: clientId,
                        targetClientId,
                        signalType: msg.signalType,
                        data: msg.data
                    });
                }
                break;
            }

            case 'cursor:update': {
                const cursor = sanitizeCursor(msg.cursor);
                if (!cursor) break;
                client.cursor = cursor;
                broadcast(room, {
                    type: 'cursor:updated',
                    clientId,
                    memberKey: liveMember.memberKey,
                    displayName: liveMember.displayName,
                    color: liveMember.color,
                    avatar: liveMember.avatar || 'preset:cat',
                    cursor
                }, clientId);
                break;
            }

            case 'block:drag': {
                const drag = sanitizeBlockDrag(msg.drag);
                if (!drag) break;
                client.activeDrag = drag.phase === 'end' ? null : drag;
                broadcast(room, {
                    type: 'block:drag',
                    clientId,
                    memberKey: liveMember.memberKey,
                    displayName: liveMember.displayName,
                    color: liveMember.color,
                    drag
                }, clientId);
                break;
            }

            default:
                break;
            }
        });

        ws.on('close', () => {
            room.clients.delete(clientId);
            broadcast(room, {
                type: 'presence:left',
                clientId,
                memberKey
            });
            // Keep room state (including groupTest / chat / activity) across brief reconnects.
        });
    });

    function broadcastRoleChange(projectId, memberKey, newRole) {
        const room = rooms.get(projectId);
        if (!room) return;
        for (const client of room.clients.values()) {
            if (client.memberKey === memberKey) {
                client.role = newRole;
            }
        }
        const project = store.getProject(projectId);
        const member = project?.members?.[memberKey];
        const activityEntry = pushActivity(
            room,
            `${member?.displayName || memberKey}'s role changed to ${newRole}`,
            project?.ownerName || 'Owner'
        );
        broadcast(room, {
            type: 'member:role-updated',
            memberKey,
            newRole,
            activityEntry
        });
    }

    function kickMemberFromRoom(projectId, memberKey) {
        const room = rooms.get(projectId);
        if (!room) return;
        const activityEntry = pushActivity(room, `${memberKey} was removed by owner`, 'Owner');
        for (const [id, client] of room.clients.entries()) {
            if (client.memberKey === memberKey) {
                send(client.ws, {
                    type: 'member:kicked',
                    reason: 'You were removed from the project by the owner.'
                });
                client.ws.close(4003, 'Removed by owner.');
                room.clients.delete(id);
            }
        }
        broadcast(room, {
            type: 'member:removed',
            memberKey,
            activityEntry
        });
    }

    function broadcastProjectReload(projectId, revision, byName, summary = 'Imported .sb3 project') {
        const room = rooms.get(projectId);
        if (!room) return;
        const activityEntry = pushActivity(room, `${byName}: ${summary}`, byName);
        broadcast(room, {
            type: 'project:reload',
            revision,
            byName,
            summary,
            activityEntry
        });
    }

    function broadcastProjectSettings(projectId, projectMeta, byName, summary = 'Updated project settings') {
        const room = rooms.get(projectId);
        if (!room) return;
        if (!projectMeta.allowChat) {
            room.chat = [];
        }
        const activityEntry = pushActivity(room, `${byName}: ${summary}`, byName);
        broadcast(room, {
            type: 'project:settings-updated',
            projectMeta: {
                allowNonScratch: Boolean(projectMeta.allowNonScratch),
                allowChat: Boolean(projectMeta.allowChat),
                defaultRole: projectMeta.defaultRole
            },
            byName,
            summary,
            activityEntry
        });
    }

    function revokeNonOwnerSessions(projectId) {
        const room = rooms.get(projectId);
        if (!room) return;
        for (const [id, client] of room.clients.entries()) {
            if (client.role === 'owner') continue;
            send(client.ws, {
                type: 'session:revoked',
                reason: 'The project password was changed by the owner. Please sign in again.'
            });
            client.ws.close(4001, 'Password changed.');
            room.clients.delete(id);
        }
    }

    function broadcastPublishState(projectId, publishedMeta, byName, summary = 'Updated Project Space status') {
        const room = rooms.get(projectId);
        if (!room) return;
        const activityEntry = pushActivity(room, `${byName}: ${summary}`, byName);
        broadcast(room, {
            type: 'project:publish-updated',
            published: publishedMeta,
            byName,
            summary,
            activityEntry
        });
    }

    function broadcastProjectDeleted(projectId) {
        const room = rooms.get(projectId);
        if (!room) return;
        for (const [id, client] of room.clients.entries()) {
            send(client.ws, {
                type: 'project:deleted',
                message: 'This project was deleted by the owner.'
            });
            client.ws.close(4004, 'Project deleted.');
            room.clients.delete(id);
        }
        rooms.delete(projectId);
    }

    return {
        wss,
        getRoomState,
        broadcastRoleChange,
        kickMemberFromRoom,
        broadcastProjectReload,
        broadcastProjectSettings,
        revokeNonOwnerSessions,
        broadcastPublishState,
        broadcastProjectDeleted
    };
}
