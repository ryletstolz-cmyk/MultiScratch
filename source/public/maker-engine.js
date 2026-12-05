(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    if (root) {
        root.MultiScratchMakerEngine = api;
    }
}(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    const PRESET_LIST = [
        { id: 'blank-3d', name: 'Blank 3D Studio', category: 'Sandbox' },
        { id: 'obby-3d', name: '3D Parkour Obby', category: 'Platformer' },
        { id: 'arena-3d', name: 'Multiplayer 3D Arena', category: 'Multiplayer' },
        { id: 'racer-3d', name: '3D Neon Runner', category: 'Racing' },
        { id: 'island-3d', name: '3D Island Explorer', category: 'Adventure' }
    ];

    const SKIES = {
        cyber: { top: '#050816', horizon: '#0e2a47', sun: '#06b6d4', stars: true },
        sunset: { top: '#1e1b4b', horizon: '#f97316', sun: '#fde047', stars: true },
        day: { top: '#0284c7', horizon: '#bae6fd', sun: '#fef08a', stars: false },
        space: { top: '#020617', horizon: '#1e1b4b', sun: '#a855f7', stars: true },
        forest: { top: '#064e3b', horizon: '#6ee7b7', sun: '#fde68a', stars: false }
    };

    const GROUNDS = {
        grid: { bg: '#08111e', line: 'rgba(6, 182, 212, 0.34)' },
        grass: { bg: '#15803d', line: 'rgba(134, 239, 172, 0.25)' },
        neon: { bg: '#090d16', line: 'rgba(236, 72, 153, 0.42)' },
        lava: { bg: '#450a0a', line: 'rgba(249, 115, 22, 0.5)' },
        water: { bg: '#0c4a6e', line: 'rgba(56, 189, 248, 0.38)' }
    };

    const BLOCK_CATEGORIES = [
        { id: 'events', label: 'Events', color: '#d97706' },
        { id: 'world', label: '3D World', color: '#0891b2' },
        { id: 'physics', label: 'Camera & Physics', color: '#059669' },
        { id: 'logic', label: 'Logic & Score', color: '#7c3aed' },
        { id: 'multi', label: 'Multiplayer', color: '#ea580c' }
    ];

    const BLOCK_DEFS = {
        // Events (Hat blocks)
        when_start: {
            cat: 'events', hat: true, label: 'When Game Starts',
            parts: ['when game starts'],
            defaults: {}
        },
        when_frame: {
            cat: 'events', hat: true, label: 'Every Frame (60fps)',
            parts: ['every frame while playing'],
            defaults: {}
        },
        when_key: {
            cat: 'events', hat: true, label: 'When Key Pressed',
            parts: ['when key', { key: 'KEY', type: 'select', options: ['space', 'w', 'a', 's', 'd', 'e', 'f', 'up arrow', 'down arrow', 'left arrow', 'right arrow'] }, 'pressed'],
            defaults: { KEY: 'space' }
        },
        when_touch: {
            cat: 'events', hat: true, label: 'When 3D Touch',
            parts: ['when 3D', { key: 'A', type: 'text', width: 72 }, 'touches', { key: 'B', type: 'text', width: 72 }],
            defaults: { A: 'player', B: 'coin_1' }
        },
        when_multi: {
            cat: 'events', hat: true, label: 'When Multiplayer Action',
            parts: ['when multiplayer receives', { key: 'ACTION', type: 'text', width: 74 }],
            defaults: { ACTION: 'tag' }
        },

        // 3D World Commands
        set_sky: {
            cat: 'world', label: 'Set 3D Skybox',
            parts: ['set 3D skybox', { key: 'SKY', type: 'select', options: Object.keys(SKIES) }],
            defaults: { SKY: 'cyber' }
        },
        set_ground: {
            cat: 'world', label: 'Set 3D Ground',
            parts: ['set 3D ground', { key: 'GROUND', type: 'select', options: Object.keys(GROUNDS) }],
            defaults: { GROUND: 'grid' }
        },
        spawn_3d: {
            cat: 'world', label: 'Spawn 3D Object',
            parts: [
                'spawn', { key: 'SHAPE', type: 'select', options: ['box', 'platform', 'sphere', 'pyramid', 'coin', 'tree', 'tower', 'player'] },
                'named', { key: 'NAME', type: 'text', width: 68 },
                'x:', { key: 'X', type: 'number', width: 46 },
                'y:', { key: 'Y', type: 'number', width: 46 },
                'z:', { key: 'Z', type: 'number', width: 46 },
                'size:', { key: 'SIZE', type: 'number', width: 44 },
                'color:', { key: 'COLOR', type: 'color' }
            ],
            defaults: { SHAPE: 'box', NAME: 'crate1', X: 0, Y: 1, Z: 6, SIZE: 2, COLOR: '#06b6d4' }
        },
        move_3d: {
            cat: 'world', label: 'Move 3D Object',
            parts: [
                'move 3D', { key: 'NAME', type: 'text', width: 68 },
                'by x:', { key: 'DX', type: 'number', width: 46 },
                'y:', { key: 'DY', type: 'number', width: 46 },
                'z:', { key: 'DZ', type: 'number', width: 46 }
            ],
            defaults: { NAME: 'player', DX: 0, DY: 0, DZ: 1 }
        },
        set_pos_3d: {
            cat: 'world', label: 'Set 3D Position',
            parts: [
                'set 3D', { key: 'NAME', type: 'text', width: 68 },
                'pos x:', { key: 'X', type: 'number', width: 46 },
                'y:', { key: 'Y', type: 'number', width: 46 },
                'z:', { key: 'Z', type: 'number', width: 46 }
            ],
            defaults: { NAME: 'player', X: 0, Y: 1.5, Z: -2 }
        },
        rotate_3d: {
            cat: 'world', label: 'Rotate 3D Object',
            parts: ['rotate 3D', { key: 'NAME', type: 'text', width: 72 }, 'by', { key: 'DEG', type: 'number', width: 48 }, 'deg'],
            defaults: { NAME: 'coin_1', DEG: 5 }
        },
        set_color_3d: {
            cat: 'world', label: 'Recolor 3D Object',
            parts: ['set 3D', { key: 'NAME', type: 'text', width: 74 }, 'color', { key: 'COLOR', type: 'color' }],
            defaults: { NAME: 'player', COLOR: '#22d3ee' }
        },
        delete_3d: {
            cat: 'world', label: 'Delete 3D Object',
            parts: ['delete 3D object', { key: 'NAME', type: 'text', width: 82 }],
            defaults: { NAME: 'coin_1' }
        },

        // Camera & Physics
        set_camera: {
            cat: 'physics', label: 'Set 3D Camera Mode',
            parts: ['set camera mode', { key: 'MODE', type: 'select', options: ['third-person', 'first-person', 'orbit', 'top-down'] }],
            defaults: { MODE: 'third-person' }
        },
        camera_follow: {
            cat: 'physics', label: 'Camera Follow 3D',
            parts: ['camera follow 3D', { key: 'NAME', type: 'text', width: 74 }],
            defaults: { NAME: 'player' }
        },
        enable_controls: {
            cat: 'physics', label: 'Enable 3D WASD + Jump',
            parts: [
                'enable WASD controls on', { key: 'NAME', type: 'text', width: 68 },
                'speed:', { key: 'SPD', type: 'number', width: 48 },
                'jump:', { key: 'JMP', type: 'number', width: 48 }
            ],
            defaults: { NAME: 'player', SPD: 0.22, JMP: 0.42 }
        },
        jump_3d: {
            cat: 'physics', label: 'Boost / Jump Up',
            parts: ['launch 3D', { key: 'NAME', type: 'text', width: 70 }, 'upward velocity', { key: 'VY', type: 'number', width: 48 }],
            defaults: { NAME: 'player', VY: 0.55 }
        },
        respawn_3d: {
            cat: 'physics', label: 'Reset Fall Below Y',
            parts: ['if 3D', { key: 'NAME', type: 'text', width: 66 }, 'below y:', { key: 'MINY', type: 'number', width: 46 }, 'reset x:', { key: 'X', type: 'number', width: 42 }, 'y:', { key: 'Y', type: 'number', width: 42 }, 'z:', { key: 'Z', type: 'number', width: 42 }],
            defaults: { NAME: 'player', MINY: -12, X: 0, Y: 2, Z: -2 }
        },

        // Logic & Score
        set_var: {
            cat: 'logic', label: 'Set Variable',
            parts: ['set', { key: 'VAR', type: 'text', width: 66 }, 'to', { key: 'VAL', type: 'number', width: 52 }],
            defaults: { VAR: 'Score', VAL: 0 }
        },
        change_var: {
            cat: 'logic', label: 'Change Variable',
            parts: ['change', { key: 'VAR', type: 'text', width: 66 }, 'by', { key: 'DELTA', type: 'number', width: 52 }],
            defaults: { VAR: 'Score', DELTA: 1 }
        },
        if_var_gte: {
            cat: 'logic', label: 'If Variable >= Goal',
            parts: ['if', { key: 'VAR', type: 'text', width: 60 }, '>=', { key: 'GOAL', type: 'number', width: 46 }, 'announce:', { key: 'MSG', type: 'text', width: 105 }],
            defaults: { VAR: 'Score', GOAL: 3, MSG: 'Level Complete!' }
        },
        show_msg: {
            cat: 'logic', label: 'Show 3D Banner',
            parts: ['show banner', { key: 'MSG', type: 'text', width: 130 }],
            defaults: { MSG: 'Go!' }
        },
        play_sound: {
            cat: 'logic', label: 'Play Game Sound',
            parts: ['play sfx', { key: 'SFX', type: 'select', options: ['coin', 'jump', 'laser', 'win', 'hit'] }],
            defaults: { SFX: 'coin' }
        },

        // Multiplayer
        join_room: {
            cat: 'multi', label: 'Join Multiplayer Room',
            parts: ['join 3D room', { key: 'ROOM', type: 'text', width: 74 }, 'as', { key: 'NAME', type: 'text', width: 76 }],
            defaults: { ROOM: 'arena-1', NAME: 'Player' }
        },
        sync_avatar: {
            cat: 'multi', label: 'Sync 3D Avatar',
            parts: ['sync my 3D avatar', { key: 'NAME', type: 'text', width: 74 }],
            defaults: { NAME: 'player' }
        },
        send_action: {
            cat: 'multi', label: 'Send Multiplayer Action',
            parts: ['broadcast action', { key: 'ACTION', type: 'text', width: 74 }, 'value', { key: 'VAL', type: 'text', width: 52 }],
            defaults: { ACTION: 'tag', VAL: '1' }
        }
    };

    function clamp(v, min, max) {
        return Math.max(min, Math.min(max, v));
    }

    function parseHexRgb(hex) {
        const clean = String(hex || '#06b6d4').trim().replace(/^#/, '');
        if (/^[0-9a-f]{3}$/i.test(clean)) {
            return [parseInt(clean[0] + clean[0], 16), parseInt(clean[1] + clean[1], 16), parseInt(clean[2] + clean[2], 16)];
        }
        if (/^[0-9a-f]{6}$/i.test(clean)) {
            return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
        }
        return [6, 182, 212];
    }

    function shadeHex(hex, factor) {
        const [r, g, b] = parseHexRgb(hex);
        const f = clamp(factor, 0.15, 1.5);
        return `rgb(${clamp(Math.round(r * f), 0, 255)}, ${clamp(Math.round(g * f), 0, 255)}, ${clamp(Math.round(b * f), 0, 255)})`;
    }

    let blkCounter = 1;
    function makeBlk(type, overrides = {}) {
        const def = BLOCK_DEFS[type];
        if (!def) throw new Error(`Unknown Maker block type: ${type}`);
        return {
            id: `mkb_${blkCounter++}`,
            type,
            args: Object.assign({}, def.defaults, overrides)
        };
    }

    function cloneScripts(scripts) {
        return (scripts || []).map(s => ({
            id: s.id || `scr_${blkCounter++}`,
            hat: { id: (s.hat && s.hat.id) || `mkb_${blkCounter++}`, type: s.hat.type, args: Object.assign({}, s.hat.args) },
            blocks: (s.blocks || []).map(b => ({ id: b.id || `mkb_${blkCounter++}`, type: b.type, args: Object.assign({}, b.args) }))
        }));
    }

    function createWorldState() {
        return {
            mode: 'edit', // 'edit' | 'play'
            enabled3d: true,
            showGrid: true,
            sky: 'cyber',
            ground: 'grid',
            presetId: 'blank-3d',
            objects: new Map(),
            selectedObjectName: 'player',
            scripts: [],
            vars: { Score: 0 },
            bannerText: '',
            bannerUntil: 0,
            touchedPairs: new Set(),
            camera: {
                mode: 'orbit',
                x: 0,
                y: 6.5,
                z: -12,
                yaw: 18,
                pitch: -20,
                followTarget: 'player',
                orbitDist: 14
            },
            controls: {
                target: 'player',
                speed: 0.22,
                jumpPower: 0.42,
                gravity: 0.022,
                enabled: false
            },
            multiplayer: {
                room: 'arena-1',
                playerName: 'Maker-' + Math.floor(100 + Math.random() * 899),
                clientId: 'mk_' + Math.random().toString(36).slice(2, 10),
                syncTarget: 'player',
                lastAction: '',
                peers: new Map(),
                channel: null
            },
            keysDown: new Set(),
            keysJustPressed: new Set(),
            pointerDrag: { active: false, moved: false, startX: 0, startY: 0, lastX: 0, lastY: 0 },
            editSnapshot: null,
            tickCount: 0,
            lastSfxAt: 0
        };
    }

    function spawnObject(world, { name, type = 'box', x = 0, y = 1, z = 0, size = 2, sx, sy, sz, color = '#06b6d4', yaw = 0 }) {
        const cleanName = String(name || 'obj').trim() || 'obj';
        const s = Math.max(0.2, Number(size) || 2);
        const t = String(type || 'box').toLowerCase();
        const obj = {
            name: cleanName,
            type: t,
            x: Number(x) || 0,
            y: Number(y) || 0,
            z: Number(z) || 0,
            sx: Number(sx) || (t === 'platform' ? s * 2.2 : (t === 'tower' ? s * 0.9 : s)),
            sy: Number(sy) || (t === 'platform' ? Math.max(0.5, s * 0.35) : (t === 'tower' ? s * 2.4 : (t === 'player' ? s * 1.35 : s))),
            sz: Number(sz) || (t === 'platform' ? s * 2.2 : (t === 'tower' ? s * 0.9 : s)),
            color: String(color || '#06b6d4'),
            yaw: Number(yaw) || 0,
            vy: 0,
            grounded: false
        };
        world.objects.set(cleanName, obj);
        return obj;
    }

    function serializeObjects(map) {
        return Array.from(map.values()).map(o => ({ ...o }));
    }

    function restoreObjects(world, arr) {
        world.objects.clear();
        for (const o of (arr || [])) {
            world.objects.set(o.name, { ...o, vy: 0, grounded: false });
        }
    }

    function areObjectsTouching(a, b) {
        if (!a || !b) return false;
        return Math.abs(a.x - b.x) <= (a.sx + b.sx) * 0.52
            && Math.abs(a.y - b.y) <= (a.sy + b.sy) * 0.54
            && Math.abs(a.z - b.z) <= (a.sz + b.sz) * 0.52;
    }

    function distanceBetween(a, b) {
        if (!a || !b) return 0;
        return Math.round(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 100) / 100;
    }

    function getPresetScripts(presetId) {
        if (presetId === 'obby-3d') {
            return [
                {
                    id: 'scr_obby_start',
                    hat: makeBlk('when_start'),
                    blocks: [
                        makeBlk('set_var', { VAR: 'Score', VAL: 0 }),
                        makeBlk('set_sky', { SKY: 'sunset' }),
                        makeBlk('set_ground', { GROUND: 'grid' }),
                        makeBlk('set_camera', { MODE: 'third-person' }),
                        makeBlk('camera_follow', { NAME: 'player' }),
                        makeBlk('enable_controls', { NAME: 'player', SPD: 0.22, JMP: 0.44 }),
                        makeBlk('show_msg', { MSG: 'Reach the Golden Pyramid!' })
                    ]
                },
                {
                    id: 'scr_obby_loop',
                    hat: makeBlk('when_frame'),
                    blocks: [
                        makeBlk('respawn_3d', { NAME: 'player', MINY: -10, X: 0, Y: 2, Z: -2 })
                    ]
                },
                {
                    id: 'scr_obby_coin1',
                    hat: makeBlk('when_touch', { A: 'player', B: 'coin_1' }),
                    blocks: [
                        makeBlk('delete_3d', { NAME: 'coin_1' }),
                        makeBlk('change_var', { VAR: 'Score', DELTA: 1 }),
                        makeBlk('play_sound', { SFX: 'coin' })
                    ]
                },
                {
                    id: 'scr_obby_coin2',
                    hat: makeBlk('when_touch', { A: 'player', B: 'coin_2' }),
                    blocks: [
                        makeBlk('delete_3d', { NAME: 'coin_2' }),
                        makeBlk('change_var', { VAR: 'Score', DELTA: 1 }),
                        makeBlk('play_sound', { SFX: 'coin' })
                    ]
                },
                {
                    id: 'scr_obby_goal',
                    hat: makeBlk('when_touch', { A: 'player', B: 'trophy_goal' }),
                    blocks: [
                        makeBlk('play_sound', { SFX: 'win' }),
                        makeBlk('show_msg', { MSG: 'Obby Complete! You Win!' })
                    ]
                }
            ];
        }
        if (presetId === 'arena-3d') {
            return [
                {
                    id: 'scr_arena_start',
                    hat: makeBlk('when_start'),
                    blocks: [
                        makeBlk('set_var', { VAR: 'Score', VAL: 0 }),
                        makeBlk('set_camera', { MODE: 'third-person' }),
                        makeBlk('enable_controls', { NAME: 'player', SPD: 0.25, JMP: 0.42 }),
                        makeBlk('join_room', { ROOM: 'arena-1', NAME: 'ArenaPlayer' }),
                        makeBlk('sync_avatar', { NAME: 'player' })
                    ]
                },
                {
                    id: 'scr_arena_key',
                    hat: makeBlk('when_key', { KEY: 'f' }),
                    blocks: [
                        makeBlk('send_action', { ACTION: 'tag', VAL: '1' }),
                        makeBlk('play_sound', { SFX: 'laser' }),
                        makeBlk('show_msg', { MSG: 'Sent Multiplayer Tag!' })
                    ]
                },
                {
                    id: 'scr_arena_orb',
                    hat: makeBlk('when_touch', { A: 'player', B: 'power_orb' }),
                    blocks: [
                        makeBlk('change_var', { VAR: 'Score', DELTA: 10 }),
                        makeBlk('play_sound', { SFX: 'coin' }),
                        makeBlk('set_pos_3d', { NAME: 'power_orb', X: 4, Y: 2.2, Z: 2 })
                    ]
                }
            ];
        }
        if (presetId === 'racer-3d') {
            return [
                {
                    id: 'scr_racer_start',
                    hat: makeBlk('when_start'),
                    blocks: [
                        makeBlk('set_var', { VAR: 'Score', VAL: 0 }),
                        makeBlk('set_camera', { MODE: 'third-person' }),
                        makeBlk('enable_controls', { NAME: 'player', SPD: 0.34, JMP: 0.38 }),
                        makeBlk('show_msg', { MSG: 'Drive through the Neon Gates!' })
                    ]
                },
                {
                    id: 'scr_racer_boost',
                    hat: makeBlk('when_touch', { A: 'player', B: 'boost_1' }),
                    blocks: [
                        makeBlk('delete_3d', { NAME: 'boost_1' }),
                        makeBlk('change_var', { VAR: 'Score', DELTA: 50 }),
                        makeBlk('play_sound', { SFX: 'coin' }),
                        makeBlk('jump_3d', { NAME: 'player', VY: 0.35 })
                    ]
                }
            ];
        }
        if (presetId === 'island-3d') {
            return [
                {
                    id: 'scr_island_start',
                    hat: makeBlk('when_start'),
                    blocks: [
                        makeBlk('set_var', { VAR: 'Score', VAL: 0 }),
                        makeBlk('set_camera', { MODE: 'third-person' }),
                        makeBlk('enable_controls', { NAME: 'player', SPD: 0.22, JMP: 0.42 }),
                        makeBlk('show_msg', { MSG: 'Explore the 3D Temple Island' })
                    ]
                },
                {
                    id: 'scr_island_orb',
                    hat: makeBlk('when_touch', { A: 'player', B: 'orb_sun' }),
                    blocks: [
                        makeBlk('delete_3d', { NAME: 'orb_sun' }),
                        makeBlk('change_var', { VAR: 'Score', DELTA: 100 }),
                        makeBlk('play_sound', { SFX: 'win' }),
                        makeBlk('show_msg', { MSG: 'Ancient Sun Orb Found!' })
                    ]
                }
            ];
        }
        // Blank 3D Studio
        return [
            {
                id: 'scr_blank_start',
                hat: makeBlk('when_start'),
                blocks: [
                    makeBlk('set_var', { VAR: 'Score', VAL: 0 }),
                    makeBlk('set_camera', { MODE: 'third-person' }),
                    makeBlk('camera_follow', { NAME: 'player' }),
                    makeBlk('enable_controls', { NAME: 'player', SPD: 0.22, JMP: 0.42 })
                ]
            }
        ];
    }

    function loadPresetIntoWorld(world, presetId = 'blank-3d') {
        const pid = PRESET_LIST.some(p => p.id === presetId) ? presetId : 'blank-3d';
        world.mode = 'edit';
        world.editSnapshot = null;
        world.presetId = pid;
        world.objects.clear();
        world.vars = { Score: 0 };
        world.bannerText = '';
        world.touchedPairs.clear();
        world.controls.enabled = false;
        world.camera.mode = 'orbit';
        world.camera.followTarget = 'player';
        world.camera.x = -5;
        world.camera.y = 7.5;
        world.camera.z = -11;
        world.camera.yaw = 22;
        world.camera.pitch = -22;

        if (pid === 'obby-3d') {
            world.sky = 'sunset';
            world.ground = 'grid';
            spawnObject(world, { name: 'player', type: 'player', x: 0, y: 1.5, z: -2, size: 1.4, color: '#06b6d4' });
            spawnObject(world, { name: 'start_pad', type: 'platform', x: 0, y: 0.4, z: -2, sx: 5, sy: 0.7, sz: 5, color: '#10b981' });
            spawnObject(world, { name: 'step_1', type: 'platform', x: 0, y: 1.6, z: 5, sx: 4, sy: 0.7, sz: 4, color: '#38bdf8' });
            spawnObject(world, { name: 'step_2', type: 'platform', x: 3.5, y: 2.8, z: 11, sx: 4, sy: 0.7, sz: 4, color: '#a855f7' });
            spawnObject(world, { name: 'step_3', type: 'platform', x: -1, y: 4.0, z: 17, sx: 4.5, sy: 0.7, sz: 4.5, color: '#ec4899' });
            spawnObject(world, { name: 'goal_pad', type: 'platform', x: -1, y: 5.0, z: 24, sx: 6, sy: 0.8, sz: 6, color: '#facc15' });
            spawnObject(world, { name: 'coin_1', type: 'coin', x: 0, y: 3.1, z: 5, size: 1.2, color: '#facc15' });
            spawnObject(world, { name: 'coin_2', type: 'coin', x: 3.5, y: 4.3, z: 11, size: 1.2, color: '#facc15' });
            spawnObject(world, { name: 'trophy_goal', type: 'pyramid', x: -1, y: 6.4, z: 24, size: 2.0, color: '#f59e0b' });
        } else if (pid === 'arena-3d') {
            world.sky = 'cyber';
            world.ground = 'neon';
            spawnObject(world, { name: 'player', type: 'player', x: 0, y: 1.2, z: -6, size: 1.5, color: '#06b6d4' });
            spawnObject(world, { name: 'center_core', type: 'pyramid', x: 0, y: 1.5, z: 4, size: 2.8, color: '#ec4899' });
            spawnObject(world, { name: 'tower_nw', type: 'tower', x: -9, y: 2.5, z: 10, size: 2.4, color: '#6366f1' });
            spawnObject(world, { name: 'tower_ne', type: 'tower', x: 9, y: 2.5, z: 10, size: 2.4, color: '#6366f1' });
            spawnObject(world, { name: 'tower_sw', type: 'tower', x: -9, y: 2.5, z: -2, size: 2.2, color: '#0ea5e9' });
            spawnObject(world, { name: 'tower_se', type: 'tower', x: 9, y: 2.5, z: -2, size: 2.2, color: '#0ea5e9' });
            spawnObject(world, { name: 'power_orb', type: 'sphere', x: 0, y: 4.1, z: 4, size: 1.4, color: '#facc15' });
        } else if (pid === 'racer-3d') {
            world.sky = 'space';
            world.ground = 'neon';
            spawnObject(world, { name: 'player', type: 'box', x: 0, y: 0.9, z: -4, sx: 1.8, sy: 0.9, sz: 2.8, color: '#06b6d4' });
            for (let i = 0; i < 6; i++) {
                spawnObject(world, { name: `gate_l_${i}`, type: 'tower', x: -6.5, y: 2.2, z: i * 9, sx: 1, sy: 4.4, sz: 1, color: '#ec4899' });
                spawnObject(world, { name: `gate_r_${i}`, type: 'tower', x: 6.5, y: 2.2, z: i * 9, sx: 1, sy: 4.4, sz: 1, color: '#38bdf8' });
                if (i > 0) {
                    spawnObject(world, { name: `boost_${i}`, type: 'coin', x: (i % 2 === 0 ? -2.2 : 2.2), y: 1.3, z: i * 9 + 3, size: 1.3, color: '#facc15' });
                }
            }
        } else if (pid === 'island-3d') {
            world.sky = 'day';
            world.ground = 'grass';
            spawnObject(world, { name: 'player', type: 'player', x: 0, y: 1.2, z: -4, size: 1.4, color: '#4f46e5' });
            spawnObject(world, { name: 'temple', type: 'pyramid', x: 0, y: 2.2, z: 12, size: 4.5, color: '#f59e0b' });
            spawnObject(world, { name: 'tree_1', type: 'tree', x: -7, y: 1.8, z: 6, size: 2.4, color: '#16a34a' });
            spawnObject(world, { name: 'tree_2', type: 'tree', x: 8, y: 1.8, z: 4, size: 2.6, color: '#15803d' });
            spawnObject(world, { name: 'tree_3', type: 'tree', x: -9, y: 1.8, z: -2, size: 2.2, color: '#22c55e' });
            spawnObject(world, { name: 'orb_sun', type: 'sphere', x: 0, y: 5.8, z: 12, size: 1.3, color: '#fde047' });
        } else {
            world.sky = 'cyber';
            world.ground = 'grid';
            spawnObject(world, { name: 'player', type: 'player', x: 0, y: 1.2, z: 2, size: 1.5, color: '#06b6d4' });
            spawnObject(world, { name: 'starter_block', type: 'box', x: 0, y: 1.0, z: 8, size: 2.0, color: '#8b5cf6' });
        }

        world.selectedObjectName = world.objects.has('player') ? 'player' : (world.objects.keys().next().value || '');
        world.scripts = getPresetScripts(pid);
        return world;
    }

    // --- Tiny Synth Sound Effects ---
    let audioCtx = null;
    function playSynthSfx(kind) {
        if (typeof window === 'undefined') return;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try {
            if (!audioCtx) audioCtx = new AC();
            if (audioCtx.state === 'suspended') audioCtx.resume();
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            const now = audioCtx.currentTime;
            if (kind === 'coin') {
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(660, now);
                osc.frequency.exponentialRampToValueAtTime(1120, now + 0.14);
                gain.gain.setValueAtTime(0.14, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
                osc.start(now);
                osc.stop(now + 0.19);
            } else if (kind === 'jump') {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(240, now);
                osc.frequency.exponentialRampToValueAtTime(520, now + 0.15);
                gain.gain.setValueAtTime(0.12, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
                osc.start(now);
                osc.stop(now + 0.17);
            } else if (kind === 'laser') {
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(780, now);
                osc.frequency.exponentialRampToValueAtTime(180, now + 0.16);
                gain.gain.setValueAtTime(0.1, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
                osc.start(now);
                osc.stop(now + 0.18);
            } else if (kind === 'win') {
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(523, now);
                osc.frequency.setValueAtTime(659, now + 0.1);
                osc.frequency.setValueAtTime(784, now + 0.2);
                gain.gain.setValueAtTime(0.16, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
                osc.start(now);
                osc.stop(now + 0.44);
            } else {
                osc.type = 'square';
                osc.frequency.setValueAtTime(160, now);
                osc.frequency.exponentialRampToValueAtTime(70, now + 0.15);
                gain.gain.setValueAtTime(0.1, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
                osc.start(now);
                osc.stop(now + 0.17);
            }
        } catch {}
    }

    function runBlockList(world, blocks) {
        for (const blk of (blocks || [])) {
            const a = blk.args || {};
            switch (blk.type) {
            case 'set_sky':
                if (SKIES[a.SKY]) world.sky = a.SKY;
                break;
            case 'set_ground':
                if (GROUNDS[a.GROUND]) world.ground = a.GROUND;
                break;
            case 'spawn_3d':
                spawnObject(world, {
                    name: a.NAME,
                    type: a.SHAPE,
                    x: a.X,
                    y: a.Y,
                    z: a.Z,
                    size: a.SIZE,
                    color: a.COLOR
                });
                break;
            case 'move_3d': {
                const o = world.objects.get(String(a.NAME || '').trim());
                if (o) {
                    o.x += Number(a.DX) || 0;
                    o.y += Number(a.DY) || 0;
                    o.z += Number(a.DZ) || 0;
                }
                break;
            }
            case 'set_pos_3d': {
                const o = world.objects.get(String(a.NAME || '').trim());
                if (o) {
                    o.x = Number(a.X) || 0;
                    o.y = Number(a.Y) || 0;
                    o.z = Number(a.Z) || 0;
                    o.vy = 0;
                }
                break;
            }
            case 'rotate_3d': {
                const o = world.objects.get(String(a.NAME || '').trim());
                if (o) o.yaw = (o.yaw + (Number(a.DEG) || 0)) % 360;
                break;
            }
            case 'set_color_3d': {
                const o = world.objects.get(String(a.NAME || '').trim());
                if (o && a.COLOR) o.color = String(a.COLOR);
                break;
            }
            case 'delete_3d':
                world.objects.delete(String(a.NAME || '').trim());
                break;
            case 'set_camera':
                world.camera.mode = String(a.MODE || 'third-person');
                break;
            case 'camera_follow':
                world.camera.followTarget = String(a.NAME || 'player').trim();
                break;
            case 'enable_controls':
                world.controls.enabled = true;
                world.controls.target = String(a.NAME || 'player').trim();
                world.controls.speed = clamp(Number(a.SPD) || 0.22, 0.02, 1.5);
                world.controls.jumpPower = clamp(Number(a.JMP) || 0.42, 0.1, 1.5);
                break;
            case 'jump_3d': {
                const o = world.objects.get(String(a.NAME || '').trim());
                if (o) {
                    o.vy = Number(a.VY) || 0.48;
                    o.grounded = false;
                }
                break;
            }
            case 'respawn_3d': {
                const o = world.objects.get(String(a.NAME || '').trim());
                if (o && o.y < (Number(a.MINY) ?? -12)) {
                    o.x = Number(a.X) || 0;
                    o.y = Number(a.Y) || 2;
                    o.z = Number(a.Z) || 0;
                    o.vy = 0;
                }
                break;
            }
            case 'set_var': {
                const k = String(a.VAR || 'Score').trim();
                if (k) world.vars[k] = Number(a.VAL) || 0;
                break;
            }
            case 'change_var': {
                const k = String(a.VAR || 'Score').trim();
                if (k) world.vars[k] = (Number(world.vars[k]) || 0) + (Number(a.DELTA) || 0);
                break;
            }
            case 'if_var_gte': {
                const k = String(a.VAR || 'Score').trim();
                const goal = Number(a.GOAL) || 0;
                if ((Number(world.vars[k]) || 0) >= goal && a.MSG) {
                    world.bannerText = String(a.MSG);
                    world.bannerUntil = Date.now() + 3000;
                }
                break;
            }
            case 'show_msg':
                world.bannerText = String(a.MSG || '');
                world.bannerUntil = Date.now() + 2800;
                break;
            case 'play_sound':
                playSynthSfx(String(a.SFX || 'coin'));
                break;
            case 'join_room':
                if (typeof world._joinRoomFn === 'function') {
                    world._joinRoomFn(a.ROOM, a.NAME);
                } else {
                    world.multiplayer.room = String(a.ROOM || 'arena-1');
                    world.multiplayer.playerName = String(a.NAME || 'Player');
                }
                break;
            case 'sync_avatar':
                world.multiplayer.syncTarget = String(a.NAME || 'player').trim();
                break;
            case 'send_action':
                if (typeof world._sendActionFn === 'function') {
                    world._sendActionFn(a.ACTION, a.VAL);
                }
                break;
            }
        }
    }

    function executeEventScripts(world, eventType, eventPayload = {}) {
        for (const scr of (world.scripts || [])) {
            if (!scr || !scr.hat || scr.hat.type !== eventType) continue;
            const ha = scr.hat.args || {};
            if (eventType === 'when_key') {
                const targetKey = String(ha.KEY || 'space').toLowerCase();
                if (String(eventPayload.key || '').toLowerCase() !== targetKey) continue;
            } else if (eventType === 'when_multi') {
                if (ha.ACTION && String(ha.ACTION).trim().toLowerCase() !== String(eventPayload.action || '').trim().toLowerCase()) continue;
            } else if (eventType === 'when_touch') {
                const objA = world.objects.get(String(ha.A || '').trim());
                const objB = world.objects.get(String(ha.B || '').trim());
                const pairKey = scr.id;
                const touchingNow = areObjectsTouching(objA, objB);
                if (!touchingNow) {
                    world.touchedPairs.delete(pairKey);
                    continue;
                }
                if (world.touchedPairs.has(pairKey)) continue;
                world.touchedPairs.add(pairKey);
            }
            runBlockList(world, scr.blocks);
        }
    }

    function stepPhysics(world) {
        world.tickCount += 1;

        if (world.mode !== 'play') {
            return;
        }

        // Gentle animation for coins & orbs in Play mode
        for (const obj of world.objects.values()) {
            if (obj.type === 'coin' || obj.type === 'pyramid') {
                obj.yaw = (obj.yaw + (obj.type === 'coin' ? 3.5 : 0.8)) % 360;
            }
        }

        // Fire frame, key-just-pressed, and 3D collision scripts
        executeEventScripts(world, 'when_frame');
        for (const k of world.keysJustPressed) {
            executeEventScripts(world, 'when_key', { key: k });
        }
        world.keysJustPressed.clear();
        executeEventScripts(world, 'when_touch');

        // Player movement & solid platform physics
        const ctrl = world.controls;
        const target = ctrl.enabled ? world.objects.get(ctrl.target) : null;
        if (target) {
            const rad = (world.camera.yaw * Math.PI) / 180;
            const fwdX = Math.sin(rad);
            const fwdZ = Math.cos(rad);
            const rightX = Math.cos(rad);
            const rightZ = -Math.sin(rad);

            let mx = 0;
            let mz = 0;
            const kd = world.keysDown;
            if (kd.has('w') || kd.has('arrowup')) { mx += fwdX; mz += fwdZ; }
            if (kd.has('s') || kd.has('arrowdown')) { mx -= fwdX; mz -= fwdZ; }
            if (kd.has('d') || kd.has('arrowright')) { mx += rightX; mz += rightZ; }
            if (kd.has('a') || kd.has('arrowleft')) { mx -= rightX; mz -= rightZ; }
            if (kd.has('q')) world.camera.yaw -= 2.4;
            if (kd.has('e')) world.camera.yaw += 2.4;

            const mag = Math.hypot(mx, mz);
            if (mag > 0.001) {
                target.x += (mx / mag) * ctrl.speed;
                target.z += (mz / mag) * ctrl.speed;
                target.yaw = (Math.atan2(mx, mz) * 180) / Math.PI;
            }

            if (kd.has(' ') && target.grounded) {
                target.vy = ctrl.jumpPower;
                target.grounded = false;
                playSynthSfx('jump');
            }

            target.vy -= ctrl.gravity;
            const prevBottom = target.y - target.sy * 0.5;
            target.y += target.vy;
            target.grounded = false;

            const floorY = target.sy * 0.5;
            if (target.y <= floorY) {
                target.y = floorY;
                target.vy = 0;
                target.grounded = true;
            } else {
                for (const other of world.objects.values()) {
                    if (other === target) continue;
                    if (other.type !== 'platform' && other.type !== 'box' && other.type !== 'tower') continue;
                    const halfX = (target.sx + other.sx) * 0.5;
                    const halfZ = (target.sz + other.sz) * 0.5;
                    if (Math.abs(target.x - other.x) <= halfX && Math.abs(target.z - other.z) <= halfZ) {
                        const platTop = other.y + other.sy * 0.5;
                        const newBottom = target.y - target.sy * 0.5;
                        if (target.vy <= 0 && prevBottom >= platTop - 0.55 && newBottom <= platTop) {
                            target.y = platTop + target.sy * 0.5;
                            target.vy = 0;
                            target.grounded = true;
                        }
                    }
                }
            }
        }

        // Camera tracking during Play Mode
        const followObj = world.objects.get(world.camera.followTarget) || target;
        if (followObj && world.camera.mode === 'third-person') {
            const rad = (world.camera.yaw * Math.PI) / 180;
            const dist = 10.5;
            world.camera.x += (followObj.x - Math.sin(rad) * dist - world.camera.x) * 0.16;
            world.camera.y += (followObj.y + 4.2 - world.camera.y) * 0.16;
            world.camera.z += (followObj.z - Math.cos(rad) * dist - world.camera.z) * 0.16;
        } else if (followObj && world.camera.mode === 'first-person') {
            world.camera.x = followObj.x;
            world.camera.y = followObj.y + followObj.sy * 0.38;
            world.camera.z = followObj.z;
        } else if (world.camera.mode === 'top-down') {
            const cx = followObj ? followObj.x : 0;
            const cz = followObj ? followObj.z : 0;
            world.camera.x += (cx - world.camera.x) * 0.14;
            world.camera.z += (cz - 4 - world.camera.z) * 0.14;
            world.camera.y = 22;
            world.camera.pitch = -66;
        }
    }

    // --- Canvas 3D Perspective Renderer with Object Selection Boxes in Edit Mode ---
    function createRenderer(canvas, world) {
        const ctx = canvas.getContext('2d');
        const hitBoxes = []; // updated per frame for click-to-select in Edit mode

        function projectPoint(px, py, pz, cam, w, h, fovPx) {
            const dx = px - cam.x;
            const dy = py - cam.y;
            const dz = pz - cam.z;
            const yawR = (-cam.yaw * Math.PI) / 180;
            const pitchR = (-cam.pitch * Math.PI) / 180;

            const cy = Math.cos(yawR);
            const sy = Math.sin(yawR);
            const x1 = dx * cy - dz * sy;
            const z1 = dx * sy + dz * cy;

            const cp = Math.cos(pitchR);
            const sp = Math.sin(pitchR);
            const y2 = dy * cp - z1 * sp;
            const z2 = dy * sp + z1 * cp;

            if (z2 <= 0.35) return null;
            const scale = fovPx / z2;
            return { x: w * 0.5 + x1 * scale, y: h * 0.52 - y2 * scale, z: z2, scale };
        }

        function drawPoly(pts, fillStyle, strokeStyle, lineWidth = 1) {
            if (!pts || pts.some(p => !p)) return;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
            ctx.closePath();
            ctx.fillStyle = fillStyle;
            ctx.fill();
            if (strokeStyle) {
                ctx.strokeStyle = strokeStyle;
                ctx.lineWidth = lineWidth;
                ctx.stroke();
            }
        }

        function buildBoxFaces(cx, cy, cz, sx, sy, sz, yawDeg, baseColor) {
            const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
            const r = (yawDeg * Math.PI) / 180;
            const cr = Math.cos(r), sr = Math.sin(r);
            const rot = (lx, ly, lz) => [cx + lx * cr + lz * sr, cy + ly, cz - lx * sr + lz * cr];
            const v = [
                rot(-hx, -hy, -hz), rot(hx, -hy, -hz), rot(hx, hy, -hz), rot(-hx, hy, -hz),
                rot(-hx, -hy, hz), rot(hx, -hy, hz), rot(hx, hy, hz), rot(-hx, hy, hz)
            ];
            return [
                { idx: [3, 2, 6, 7], color: shadeHex(baseColor, 1.18) },
                { idx: [0, 1, 2, 3], color: shadeHex(baseColor, 0.92) },
                { idx: [5, 4, 7, 6], color: shadeHex(baseColor, 0.72) },
                { idx: [4, 0, 3, 7], color: shadeHex(baseColor, 0.82) },
                { idx: [1, 5, 6, 2], color: shadeHex(baseColor, 0.85) }
            ].map(f => ({ pts3: f.idx.map(i => v[i]), color: f.color }));
        }

        function renderFrame() {
            hitBoxes.length = 0;
            const w = canvas.width || 480;
            const h = canvas.height || 340;
            const fovPx = Math.max(w, h) * 0.86;
            const cam = world.camera;
            const sky = SKIES[world.sky] || SKIES.cyber;
            const ground = GROUNDS[world.ground] || GROUNDS.grid;

            const horizonY = h * clamp(0.52 + cam.pitch * 0.0085, 0.16, 0.86);
            const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(20, horizonY));
            skyGrad.addColorStop(0, sky.top);
            skyGrad.addColorStop(1, sky.horizon);
            ctx.fillStyle = skyGrad;
            ctx.fillRect(0, 0, w, h);

            if (sky.stars) {
                ctx.fillStyle = 'rgba(255,255,255,0.65)';
                for (let i = 0; i < 28; i++) {
                    const sx = ((i * 97 + Math.round(cam.yaw * 2.2)) % w + w) % w;
                    const sy = (i * 53) % Math.max(20, Math.floor(horizonY * 0.85));
                    ctx.fillRect(sx, sy, 2, 2);
                }
            }

            const sunX = ((w * 0.78 - cam.yaw * 2.1) % w + w) % w;
            const sunY = Math.max(26, horizonY - h * 0.22);
            ctx.fillStyle = sky.sun;
            ctx.beginPath();
            ctx.arc(sunX, sunY, 17, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = ground.bg;
            ctx.fillRect(0, horizonY, w, h - horizonY);

            if (world.showGrid) {
                const step = 4;
                const baseX = Math.floor(cam.x / step) * step;
                const baseZ = Math.floor(cam.z / step) * step;
                ctx.strokeStyle = ground.line;
                ctx.lineWidth = 1;
                const range = 44;
                for (let gx = baseX - range; gx <= baseX + range; gx += step) {
                    const p1 = projectPoint(gx, 0, Math.max(cam.z + 0.6, baseZ - 28), cam, w, h, fovPx);
                    const p2 = projectPoint(gx, 0, baseZ + 52, cam, w, h, fovPx);
                    if (p1 && p2) {
                        ctx.beginPath();
                        ctx.moveTo(p1.x, p1.y);
                        ctx.lineTo(p2.x, p2.y);
                        ctx.stroke();
                    }
                }
                for (let gz = baseZ - 16; gz <= baseZ + 52; gz += step) {
                    const p1 = projectPoint(baseX - range, 0, gz, cam, w, h, fovPx);
                    const p2 = projectPoint(baseX + range, 0, gz, cam, w, h, fovPx);
                    if (p1 && p2) {
                        ctx.beginPath();
                        ctx.moveTo(p1.x, p1.y);
                        ctx.lineTo(p2.x, p2.y);
                        ctx.stroke();
                    }
                }
            }

            const renderList = [...world.objects.values()];
            for (const peer of world.multiplayer.peers.values()) {
                renderList.push({
                    name: peer.name || 'Player',
                    type: 'player',
                    x: peer.x, y: peer.y, z: peer.z,
                    sx: 1.4, sy: 1.9, sz: 1.4,
                    color: peer.color || '#f97316',
                    yaw: peer.yaw || 0,
                    isRemotePeer: true
                });
            }

            const drawQueue = [];
            for (const obj of renderList) {
                if (world.mode === 'play' && cam.mode === 'first-person' && obj.name === cam.followTarget) continue;
                const isSelected = world.mode === 'edit' && !obj.isRemotePeer && obj.name === world.selectedObjectName;
                const edgeColor = isSelected ? '#22d3ee' : 'rgba(15, 23, 42, 0.38)';
                const edgeWidth = isSelected ? 2.2 : 1;

                const centerProj = projectPoint(obj.x, obj.y, obj.z, cam, w, h, fovPx);
                if (centerProj && !obj.isRemotePeer) {
                    const hitRad = Math.max(14, Math.min(70, Math.max(obj.sx, obj.sy) * centerProj.scale * 0.65));
                    hitBoxes.push({ name: obj.name, cx: centerProj.x, cy: centerProj.y, r: hitRad, z: centerProj.z });
                }

                if (obj.type === 'sphere' || obj.type === 'coin') {
                    if (centerProj) {
                        const rad = Math.max(3, (obj.sx * 0.5) * centerProj.scale);
                        const spinW = obj.type === 'coin'
                            ? Math.max(0.28, Math.abs(Math.cos((obj.yaw * Math.PI) / 180)))
                            : 1;
                        drawQueue.push({
                            depth: centerProj.z,
                            draw: () => {
                                ctx.save();
                                ctx.translate(centerProj.x, centerProj.y);
                                ctx.scale(spinW, 1);
                                const grad = ctx.createRadialGradient(-rad * 0.3, -rad * 0.3, rad * 0.15, 0, 0, rad);
                                grad.addColorStop(0, '#ffffff');
                                grad.addColorStop(0.35, obj.color);
                                grad.addColorStop(1, shadeHex(obj.color, 0.55));
                                ctx.fillStyle = grad;
                                ctx.beginPath();
                                ctx.arc(0, 0, rad, 0, Math.PI * 2);
                                ctx.fill();
                                ctx.strokeStyle = edgeColor;
                                ctx.lineWidth = edgeWidth;
                                ctx.stroke();
                                ctx.restore();
                            }
                        });
                    }
                    continue;
                }

                let faces = [];
                if (obj.type === 'pyramid') {
                    const hx = obj.sx * 0.5, hy = obj.sy * 0.5, hz = obj.sz * 0.5;
                    const r = (obj.yaw * Math.PI) / 180, cr = Math.cos(r), sr = Math.sin(r);
                    const rot = (lx, ly, lz) => [obj.x + lx * cr + lz * sr, obj.y + ly, obj.z - lx * sr + lz * cr];
                    const b0 = rot(-hx, -hy, -hz), b1 = rot(hx, -hy, -hz), b2 = rot(hx, -hy, hz), b3 = rot(-hx, -hy, hz);
                    const top = [obj.x, obj.y + hy, obj.z];
                    faces = [
                        { pts3: [b0, b1, top], color: shadeHex(obj.color, 1.08) },
                        { pts3: [b1, b2, top], color: shadeHex(obj.color, 0.9) },
                        { pts3: [b2, b3, top], color: shadeHex(obj.color, 0.72) },
                        { pts3: [b3, b0, top], color: shadeHex(obj.color, 0.82) }
                    ];
                } else if (obj.type === 'tree') {
                    faces = [
                        ...buildBoxFaces(obj.x, obj.y - obj.sy * 0.25, obj.z, obj.sx * 0.32, obj.sy * 0.5, obj.sz * 0.32, obj.yaw, '#92400e'),
                        ...buildBoxFaces(obj.x, obj.y + obj.sy * 0.25, obj.z, obj.sx, obj.sy * 0.65, obj.sz, obj.yaw, obj.color)
                    ];
                } else if (obj.type === 'player') {
                    faces = [
                        ...buildBoxFaces(obj.x, obj.y - obj.sy * 0.16, obj.z, obj.sx * 0.72, obj.sy * 0.58, obj.sz * 0.54, obj.yaw, obj.color),
                        ...buildBoxFaces(obj.x, obj.y + obj.sy * 0.32, obj.z, obj.sx * 0.64, obj.sy * 0.42, obj.sz * 0.64, obj.yaw, '#fde68a')
                    ];
                } else {
                    faces = buildBoxFaces(obj.x, obj.y, obj.z, obj.sx, obj.sy, obj.sz, obj.yaw, obj.color);
                }

                for (const face of faces) {
                    const proj = face.pts3.map(pt => projectPoint(pt[0], pt[1], pt[2], cam, w, h, fovPx));
                    if (proj.some(p => !p)) continue;
                    const avgZ = proj.reduce((acc, p) => acc + p.z, 0) / proj.length;
                    drawQueue.push({
                        depth: avgZ,
                        draw: () => drawPoly(proj, face.color, edgeColor, edgeWidth)
                    });
                }

                if (obj.isRemotePeer || isSelected) {
                    const tagPos = projectPoint(obj.x, obj.y + obj.sy * 0.8, obj.z, cam, w, h, fovPx);
                    if (tagPos) {
                        const label = obj.isRemotePeer ? obj.name : obj.name;
                        drawQueue.push({
                            depth: tagPos.z - 0.05,
                            draw: () => {
                                ctx.font = 'bold 11px system-ui, sans-serif';
                                const tw = ctx.measureText(label).width + 10;
                                ctx.fillStyle = obj.isRemotePeer ? 'rgba(217, 119, 6, 0.92)' : 'rgba(6, 182, 212, 0.92)';
                                ctx.fillRect(tagPos.x - tw * 0.5, tagPos.y - 16, tw, 16);
                                ctx.fillStyle = '#ffffff';
                                ctx.textAlign = 'center';
                                ctx.fillText(label, tagPos.x, tagPos.y - 4);
                            }
                        });
                    }
                }
            }

            drawQueue.sort((a, b) => b.depth - a.depth);
            for (const item of drawQueue) item.draw();

            // Play-mode Variable HUD & Story/Goal Banner
            if (world.mode === 'play') {
                const varEntries = Object.entries(world.vars || {});
                let vy = 10;
                for (const [k, v] of varEntries) {
                    const txt = `${k}: ${v}`;
                    ctx.font = 'bold 12px ui-monospace, monospace';
                    const bw = ctx.measureText(txt).width + 16;
                    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
                    ctx.fillRect(10, vy, bw, 22);
                    ctx.strokeStyle = '#7c3aed';
                    ctx.strokeRect(10, vy, bw, 22);
                    ctx.fillStyle = '#e9d5ff';
                    ctx.textAlign = 'left';
                    ctx.fillText(txt, 18, vy + 15);
                    vy += 26;
                }
                if (world.bannerText && Date.now() < world.bannerUntil) {
                    ctx.font = 'bold 14px system-ui, sans-serif';
                    const mw = Math.min(w - 28, ctx.measureText(world.bannerText).width + 28);
                    ctx.fillStyle = 'rgba(8, 145, 178, 0.9)';
                    ctx.fillRect((w - mw) * 0.5, 12, mw, 28);
                    ctx.fillStyle = '#ffffff';
                    ctx.textAlign = 'center';
                    ctx.fillText(world.bannerText, w * 0.5, 31);
                }
                ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
                ctx.font = '10px system-ui, sans-serif';
                ctx.textAlign = 'left';
                ctx.fillText('PLAYING: WASD / Arrows Move  |  Space Jump  |  Drag Camera', 10, h - 10);
            } else {
                ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
                ctx.font = '10px system-ui, sans-serif';
                ctx.textAlign = 'left';
                ctx.fillText('EDIT MODE: Drag to Orbit  |  Click Object to Select  |  Press Play to Run Blocks', 10, h - 10);
            }
        }

        function pickAt(x, y) {
            let best = null;
            for (const hb of hitBoxes) {
                if (Math.hypot(x - hb.cx, y - hb.cy) <= hb.r) {
                    if (!best || hb.z < best.z) best = hb;
                }
            }
            return best ? best.name : null;
        }

        return { renderFrame, pickAt };
    }

    // Headless Extension Descriptor compatibility (retained for test parity & block definitions)
    function createExtensionDefs(world) {
        return BLOCK_CATEGORIES.map(cat => ({
            getInfo: () => ({
                id: `maker_${cat.id}`,
                name: cat.label,
                color1: cat.color,
                blocks: Object.entries(BLOCK_DEFS)
                    .filter(([, def]) => def.cat === cat.id)
                    .map(([op, def]) => ({ opcode: op, text: def.label }))
            })
        }));
    }

    // --- Instant Native 3-Pane Visual Maker Studio UI ---
    function mountStudio(container, options = {}) {
        const { onStateChange, getPlayerName } = options || {};
        const world = createWorldState();
        loadPresetIntoWorld(world, 'blank-3d');

        let activeCat = 'world';
        let selectedScriptId = world.scripts[0] ? world.scripts[0].id : null;
        let dragBlockInfo = null;
        let rafId = null;

        container.innerHTML = `
          <div class="mk-studio-grid">
            <!-- LEFT: 3D Viewport + Scene Objects Inspector -->
            <div class="mk-col-left">
              <div class="mk-panel mk-viewport-panel">
                <div class="mk-panel-head">
                  <div class="mk-head-left">
                    <span id="mk-mode-pill" class="mk-mode-pill is-edit">EDIT MODE</span>
                    <span id="mk-obj-count" class="mk-sub-badge">2 objects</span>
                  </div>
                  <div class="mk-head-actions">
                    <button id="mk-vp-play" class="btn btn-xs btn-maker-emerald" type="button">&#9654; Play</button>
                    <button id="mk-vp-stop" class="btn btn-xs btn-maker-dark" type="button" disabled>&#9632; Edit</button>
                  </div>
                </div>
                <div id="mk-canvas-wrap" class="mk-canvas-wrap">
                  <canvas id="mk-3d-canvas"></canvas>
                </div>
              </div>

              <div class="mk-panel mk-inspector-panel">
                <div class="mk-panel-head">
                  <strong>Scene Objects</strong>
                  <div class="mk-add-row">
                    <select id="mk-add-shape-select" class="maker-select">
                      <option value="box">Box</option>
                      <option value="platform">Platform</option>
                      <option value="sphere">Sphere</option>
                      <option value="pyramid">Pyramid</option>
                      <option value="coin">Coin</option>
                      <option value="tree">Tree</option>
                      <option value="tower">Tower</option>
                      <option value="player">Player</option>
                    </select>
                    <button id="mk-btn-add-obj" class="btn btn-xs btn-maker-cyan" type="button">+ Add 3D Object</button>
                  </div>
                </div>
                <div id="mk-obj-chips" class="mk-obj-chips"></div>
                <div id="mk-prop-editor" class="mk-prop-editor"></div>
              </div>
            </div>

            <!-- MIDDLE: Block Palette -->
            <div class="mk-panel mk-col-palette">
              <div class="mk-panel-head"><strong>3D &amp; Multiplayer Blocks</strong></div>
              <div id="mk-cat-tabs" class="mk-cat-tabs"></div>
              <div class="mk-palette-hint">Click a <strong>Hat Event</strong> to create a script, or click any <strong>Command</strong> to snap it to the selected script.</div>
              <div id="mk-palette-list" class="mk-palette-list"></div>
            </div>

            <!-- RIGHT: Snap-Block Scripts Workspace -->
            <div class="mk-panel mk-col-workspace">
              <div class="mk-panel-head">
                <strong>Block Workspace</strong>
                <div class="mk-head-actions">
                  <button id="mk-btn-new-script" class="btn btn-xs btn-maker-amber" type="button">+ New Script</button>
                </div>
              </div>
              <div id="mk-scripts-list" class="mk-scripts-list"></div>
            </div>
          </div>
        `;

        const q = id => container.querySelector(`#${id}`);
        const canvas = q('mk-3d-canvas');
        const canvasWrap = q('mk-canvas-wrap');
        const renderer = createRenderer(canvas, world);

        function emitState() {
            const payload = {
                mode: world.mode,
                presetId: world.presetId,
                showGrid: world.showGrid,
                cameraMode: world.camera.mode,
                room: world.multiplayer.room,
                playersOnline: 1 + world.multiplayer.peers.size,
                objectCount: world.objects.size
            };
            if (q('mk-mode-pill')) {
                q('mk-mode-pill').textContent = world.mode === 'play' ? 'PLAYING 3D' : 'EDIT MODE';
                q('mk-mode-pill').classList.toggle('is-play', world.mode === 'play');
                q('mk-mode-pill').classList.toggle('is-edit', world.mode !== 'play');
            }
            if (q('mk-obj-count')) {
                q('mk-obj-count').textContent = `${world.objects.size} objects`;
            }
            if (q('mk-vp-play')) q('mk-vp-play').disabled = world.mode === 'play';
            if (q('mk-vp-stop')) q('mk-vp-stop').disabled = world.mode !== 'play';
            if (typeof onStateChange === 'function') onStateChange(payload);
        }

        function broadcastPose() {
            const mp = world.multiplayer;
            if (!mp.channel || world.mode !== 'play') return;
            const obj = world.objects.get(mp.syncTarget) || world.objects.get('player');
            if (!obj) return;
            try {
                mp.channel.postMessage({
                    kind: 'pose',
                    clientId: mp.clientId,
                    name: mp.playerName,
                    x: Math.round(obj.x * 100) / 100,
                    y: Math.round(obj.y * 100) / 100,
                    z: Math.round(obj.z * 100) / 100,
                    yaw: Math.round(obj.yaw),
                    color: obj.color,
                    at: Date.now()
                });
            } catch {}
        }

        function joinRoom(roomName, playerName) {
            const cleanRoom = String(roomName || 'arena-1').trim().slice(0, 32) || 'arena-1';
            const fallbackName = (typeof getPlayerName === 'function' && getPlayerName()) || world.multiplayer.playerName || 'MakerPlayer';
            const cleanName = String(playerName || fallbackName).trim().slice(0, 24);
            world.multiplayer.room = cleanRoom;
            world.multiplayer.playerName = cleanName;
            world.multiplayer.peers.clear();
            if (world.multiplayer.channel) {
                try { world.multiplayer.channel.close(); } catch {}
                world.multiplayer.channel = null;
            }
            if (typeof BroadcastChannel !== 'undefined') {
                const ch = new BroadcastChannel(`multiscratch-maker-room:${cleanRoom}`);
                ch.onmessage = ev => {
                    const msg = ev && ev.data;
                    if (!msg || msg.clientId === world.multiplayer.clientId) return;
                    if (msg.kind === 'pose') {
                        world.multiplayer.peers.set(msg.clientId, Object.assign({ lastSeen: Date.now() }, msg));
                    } else if (msg.kind === 'action') {
                        world.multiplayer.lastAction = `${msg.name}: ${msg.action}${msg.val ? ` (${msg.val})` : ''}`;
                        if (world.mode === 'play') {
                            executeEventScripts(world, 'when_multi', { action: msg.action, val: msg.val });
                        }
                    } else if (msg.kind === 'leave') {
                        world.multiplayer.peers.delete(msg.clientId);
                    }
                    emitState();
                };
                world.multiplayer.channel = ch;
            }
            emitState();
        }

        function sendAction(action, val) {
            const clean = String(action || 'tag').trim();
            world.multiplayer.lastAction = `${world.multiplayer.playerName}: ${clean}${val ? ` (${val})` : ''}`;
            if (world.multiplayer.channel) {
                try {
                    world.multiplayer.channel.postMessage({
                        kind: 'action',
                        clientId: world.multiplayer.clientId,
                        name: world.multiplayer.playerName,
                        action: clean,
                        val: val != null ? String(val) : '',
                        at: Date.now()
                    });
                } catch {}
            }
        }

        world._joinRoomFn = joinRoom;
        world._sendActionFn = sendAction;

        function renderSceneInspector() {
            const chips = q('mk-obj-chips');
            const prop = q('mk-prop-editor');
            if (!chips || !prop) return;
            chips.innerHTML = '';
            for (const obj of world.objects.values()) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `mk-obj-chip${obj.name === world.selectedObjectName ? ' active' : ''}`;
                btn.innerHTML = `<span class="mk-obj-dot" style="background:${obj.color}"></span><span>${obj.name}</span><small>${obj.type}</small>`;
                btn.addEventListener('click', () => {
                    world.selectedObjectName = obj.name;
                    renderSceneInspector();
                });
                chips.appendChild(btn);
            }

            const sel = world.objects.get(world.selectedObjectName);
            if (!sel) {
                prop.innerHTML = '<div class="small-muted">Select or add a 3D object above to inspect its position &amp; color.</div>';
                return;
            }
            const lockedPlay = world.mode === 'play' ? 'disabled' : '';
            prop.innerHTML = `
              <div class="mk-prop-grid">
                <label><span>Name</span><input data-prop="name" type="text" value="${sel.name.replace(/"/g, '&quot;')}" ${lockedPlay} /></label>
                <label><span>Shape</span><input type="text" value="${sel.type}" disabled /></label>
                <label><span>X</span><input data-prop="x" type="number" step="0.5" value="${sel.x}" ${lockedPlay} /></label>
                <label><span>Y</span><input data-prop="y" type="number" step="0.5" value="${sel.y}" ${lockedPlay} /></label>
                <label><span>Z</span><input data-prop="z" type="number" step="0.5" value="${sel.z}" ${lockedPlay} /></label>
                <label><span>Color</span><input data-prop="color" type="color" value="${sel.color}" ${lockedPlay} /></label>
              </div>
              <div class="mk-prop-foot">
                <button id="mk-btn-del-obj" class="btn btn-xs btn-danger" type="button" ${lockedPlay}>Delete Object</button>
              </div>
            `;
            prop.querySelectorAll('input[data-prop]').forEach(inp => {
                inp.addEventListener('change', () => {
                    const key = inp.dataset.prop;
                    if (key === 'name') {
                        const nextName = inp.value.trim();
                        if (nextName && nextName !== sel.name && !world.objects.has(nextName)) {
                            world.objects.delete(sel.name);
                            sel.name = nextName;
                            world.objects.set(nextName, sel);
                            world.selectedObjectName = nextName;
                            renderSceneInspector();
                        }
                    } else if (key === 'color') {
                        sel.color = inp.value;
                        renderSceneInspector();
                    } else {
                        sel[key] = Number(inp.value) || 0;
                    }
                });
            });
            const delBtn = q('mk-btn-del-obj');
            if (delBtn) {
                delBtn.addEventListener('click', () => {
                    if (world.mode === 'play') return;
                    world.objects.delete(sel.name);
                    world.selectedObjectName = world.objects.keys().next().value || '';
                    renderSceneInspector();
                    emitState();
                });
            }
        }

        function renderBlockRow(blk, isHat, script, idx) {
            const def = BLOCK_DEFS[blk.type];
            const cat = BLOCK_CATEGORIES.find(c => c.id === def.cat) || BLOCK_CATEGORIES[1];
            const row = document.createElement('div');
            row.className = `mk-block${isHat ? ' mk-block-hat' : ''}`;
            row.style.setProperty('--blk-color', cat.color);
            if (!isHat) {
                row.draggable = true;
                row.addEventListener('dragstart', () => {
                    dragBlockInfo = { scriptId: script.id, index: idx };
                    row.classList.add('is-dragging');
                });
                row.addEventListener('dragend', () => {
                    dragBlockInfo = null;
                    row.classList.remove('is-dragging');
                });
                row.addEventListener('dragover', ev => ev.preventDefault());
                row.addEventListener('drop', ev => {
                    ev.preventDefault();
                    if (!dragBlockInfo || dragBlockInfo.scriptId !== script.id) return;
                    const from = dragBlockInfo.index;
                    const to = idx;
                    if (from === to) return;
                    const [moved] = script.blocks.splice(from, 1);
                    script.blocks.splice(to, 0, moved);
                    renderWorkspace();
                });
            }

            const body = document.createElement('div');
            body.className = 'mk-block-parts';
            for (const part of def.parts) {
                if (typeof part === 'string') {
                    const span = document.createElement('span');
                    span.textContent = part;
                    body.appendChild(span);
                } else if (part.type === 'select') {
                    const sel = document.createElement('select');
                    sel.className = 'mk-input';
                    for (const optVal of part.options) {
                        const o = document.createElement('option');
                        o.value = optVal;
                        o.textContent = optVal;
                        if (String(blk.args[part.key]) === String(optVal)) o.selected = true;
                        sel.appendChild(o);
                    }
                    sel.addEventListener('change', () => { blk.args[part.key] = sel.value; });
                    body.appendChild(sel);
                } else {
                    const inp = document.createElement('input');
                    inp.className = 'mk-input';
                    inp.type = part.type === 'number' ? 'number' : (part.type === 'color' ? 'color' : 'text');
                    if (part.type === 'number') inp.step = 'any';
                    if (part.width) inp.style.width = `${part.width}px`;
                    inp.value = blk.args[part.key] != null ? blk.args[part.key] : '';
                    inp.addEventListener('input', () => {
                        blk.args[part.key] = part.type === 'number' ? (inp.value === '' ? 0 : Number(inp.value)) : inp.value;
                    });
                    body.appendChild(inp);
                }
            }
            row.appendChild(body);

            const ctrls = document.createElement('div');
            ctrls.className = 'mk-block-ctrls';
            if (isHat) {
                const delScr = document.createElement('button');
                delScr.type = 'button';
                delScr.title = 'Delete Script';
                delScr.textContent = '×';
                delScr.addEventListener('click', ev => {
                    ev.stopPropagation();
                    world.scripts = world.scripts.filter(s => s.id !== script.id);
                    if (selectedScriptId === script.id) {
                        selectedScriptId = world.scripts[0] ? world.scripts[0].id : null;
                    }
                    renderWorkspace();
                });
                ctrls.appendChild(delScr);
            } else {
                const up = document.createElement('button');
                up.type = 'button';
                up.title = 'Move Up';
                up.textContent = '↑';
                up.addEventListener('click', () => {
                    if (idx <= 0) return;
                    const tmp = script.blocks[idx - 1];
                    script.blocks[idx - 1] = script.blocks[idx];
                    script.blocks[idx] = tmp;
                    renderWorkspace();
                });
                const dn = document.createElement('button');
                dn.type = 'button';
                dn.title = 'Move Down';
                dn.textContent = '↓';
                dn.addEventListener('click', () => {
                    if (idx >= script.blocks.length - 1) return;
                    const tmp = script.blocks[idx + 1];
                    script.blocks[idx + 1] = script.blocks[idx];
                    script.blocks[idx] = tmp;
                    renderWorkspace();
                });
                const rm = document.createElement('button');
                rm.type = 'button';
                rm.title = 'Remove Block';
                rm.textContent = '×';
                rm.addEventListener('click', () => {
                    script.blocks.splice(idx, 1);
                    renderWorkspace();
                });
                ctrls.append(up, dn, rm);
            }
            row.appendChild(ctrls);
            return row;
        }

        function renderWorkspace() {
            const list = q('mk-scripts-list');
            if (!list) return;
            list.innerHTML = '';
            if (world.scripts.length === 0) {
                list.innerHTML = '<div class="small-muted" style="padding:14px;">No scripts yet. Click <strong>When Game Starts</strong> or <strong>+ New Script</strong> to start building your 3D game!</div>';
                return;
            }
            for (const scr of world.scripts) {
                const card = document.createElement('div');
                card.className = `mk-script-card${scr.id === selectedScriptId ? ' selected' : ''}`;
                card.addEventListener('click', () => {
                    if (selectedScriptId !== scr.id) {
                        selectedScriptId = scr.id;
                        list.querySelectorAll('.mk-script-card').forEach(el => el.classList.remove('selected'));
                        card.classList.add('selected');
                    }
                });
                card.appendChild(renderBlockRow(scr.hat, true, scr, -1));
                const stack = document.createElement('div');
                stack.className = 'mk-script-stack';
                if (scr.blocks.length === 0) {
                    const empty = document.createElement('div');
                    empty.className = 'mk-stack-empty';
                    empty.textContent = 'Click blocks from the middle palette to snap them here';
                    stack.appendChild(empty);
                } else {
                    scr.blocks.forEach((b, i) => stack.appendChild(renderBlockRow(b, false, scr, i)));
                }
                card.appendChild(stack);
                list.appendChild(card);
            }
        }

        function renderPalette() {
            const cats = q('mk-cat-tabs');
            const list = q('mk-palette-list');
            if (!cats || !list) return;
            cats.innerHTML = '';
            for (const c of BLOCK_CATEGORIES) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `mk-cat-btn${c.id === activeCat ? ' active' : ''}`;
                btn.style.setProperty('--cat-color', c.color);
                btn.textContent = c.label;
                btn.addEventListener('click', () => {
                    activeCat = c.id;
                    renderPalette();
                });
                cats.appendChild(btn);
            }

            list.innerHTML = '';
            const catMeta = BLOCK_CATEGORIES.find(c => c.id === activeCat) || BLOCK_CATEGORIES[0];
            for (const [type, def] of Object.entries(BLOCK_DEFS)) {
                if (def.cat !== activeCat) continue;
                const item = document.createElement('button');
                item.type = 'button';
                item.className = `mk-pal-block${def.hat ? ' is-hat' : ''}`;
                item.style.setProperty('--blk-color', catMeta.color);
                const preview = def.parts.map(p => (typeof p === 'string' ? p : `[${p.key}]`)).join(' ');
                item.innerHTML = `<strong>${def.label}</strong><span>${preview}</span>`;
                item.addEventListener('click', () => {
                    if (def.hat) {
                        const newScr = { id: `scr_${blkCounter++}`, hat: makeBlk(type), blocks: [] };
                        world.scripts.push(newScr);
                        selectedScriptId = newScr.id;
                        renderWorkspace();
                    } else {
                        let targetScr = world.scripts.find(s => s.id === selectedScriptId) || world.scripts[0];
                        if (!targetScr) {
                            targetScr = { id: `scr_${blkCounter++}`, hat: makeBlk('when_start'), blocks: [] };
                            world.scripts.push(targetScr);
                            selectedScriptId = targetScr.id;
                        }
                        targetScr.blocks.push(makeBlk(type));
                        renderWorkspace();
                    }
                });
                list.appendChild(item);
            }
        }

        function startPlayMode() {
            if (world.mode === 'play') return;
            world.editSnapshot = {
                sky: world.sky,
                ground: world.ground,
                objects: serializeObjects(world.objects),
                camera: { ...world.camera },
                controls: { ...world.controls },
                vars: { ...world.vars }
            };
            world.mode = 'play';
            world.touchedPairs.clear();
            world.vars = { Score: 0 };
            world.bannerText = '';
            executeEventScripts(world, 'when_start');
            renderSceneInspector();
            emitState();
            canvas.focus();
        }

        function stopPlayMode() {
            if (world.mode !== 'play') return;
            world.mode = 'edit';
            world.keysDown.clear();
            world.keysJustPressed.clear();
            world.touchedPairs.clear();
            world.bannerText = '';
            if (world.editSnapshot) {
                world.sky = world.editSnapshot.sky;
                world.ground = world.editSnapshot.ground;
                restoreObjects(world, world.editSnapshot.objects);
                world.camera = { ...world.editSnapshot.camera };
                world.controls = { ...world.editSnapshot.controls };
                world.vars = { ...world.editSnapshot.vars };
                world.editSnapshot = null;
            }
            renderSceneInspector();
            emitState();
        }

        // Viewport canvas sizing & pointer interaction
        function syncCanvasSize() {
            const r = canvasWrap.getBoundingClientRect();
            const w = Math.max(260, Math.round(r.width || 440));
            const h = Math.max(200, Math.round(r.height || 300));
            if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
            }
        }
        syncCanvasSize();
        const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncCanvasSize) : null;
        if (resizeObs) resizeObs.observe(canvasWrap);

        canvas.tabIndex = 0;
        canvas.addEventListener('pointerdown', ev => {
            canvas.focus();
            world.pointerDrag = { active: true, moved: false, startX: ev.clientX, startY: ev.clientY, lastX: ev.clientX, lastY: ev.clientY };
        });
        window.addEventListener('pointermove', ev => {
            if (!world.pointerDrag.active) return;
            const dx = ev.clientX - world.pointerDrag.lastX;
            const dy = ev.clientY - world.pointerDrag.lastY;
            if (Math.hypot(ev.clientX - world.pointerDrag.startX, ev.clientY - world.pointerDrag.startY) > 4) {
                world.pointerDrag.moved = true;
            }
            world.pointerDrag.lastX = ev.clientX;
            world.pointerDrag.lastY = ev.clientY;
            world.camera.yaw += dx * 0.45;
            world.camera.pitch = clamp(world.camera.pitch + dy * 0.35, -75, 45);
        });
        window.addEventListener('pointerup', ev => {
            if (!world.pointerDrag.active) return;
            const wasClick = !world.pointerDrag.moved;
            world.pointerDrag.active = false;
            if (wasClick && world.mode === 'edit' && ev.target === canvas) {
                const rect = canvas.getBoundingClientRect();
                const picked = renderer.pickAt(ev.clientX - rect.left, ev.clientY - rect.top);
                if (picked) {
                    world.selectedObjectName = picked;
                    renderSceneInspector();
                }
            }
        });

        window.addEventListener('keydown', ev => {
            if (world.mode !== 'play') return;
            const tag = ev.target && ev.target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            const k = String(ev.key || '').toLowerCase();
            if (!world.keysDown.has(k)) {
                world.keysJustPressed.add(k);
            }
            world.keysDown.add(k);
            if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
                ev.preventDefault();
            }
        });
        window.addEventListener('keyup', ev => {
            world.keysDown.delete(String(ev.key || '').toLowerCase());
        });

        // Wire UI buttons
        q('mk-vp-play').addEventListener('click', startPlayMode);
        q('mk-vp-stop').addEventListener('click', stopPlayMode);
        q('mk-btn-add-obj').addEventListener('click', () => {
            if (world.mode === 'play') return;
            const shape = q('mk-add-shape-select').value;
            let num = 1;
            while (world.objects.has(`${shape}_${num}`)) num++;
            const name = `${shape}_${num}`;
            const colors = { box: '#06b6d4', platform: '#10b981', sphere: '#facc15', pyramid: '#a855f7', coin: '#facc15', tree: '#16a34a', tower: '#6366f1', player: '#06b6d4' };
            spawnObject(world, { name, type: shape, x: 0, y: 1.5, z: 4, size: 2, color: colors[shape] || '#06b6d4' });
            world.selectedObjectName = name;
            renderSceneInspector();
            emitState();
        });
        q('mk-btn-new-script').addEventListener('click', () => {
            const newScr = { id: `scr_${blkCounter++}`, hat: makeBlk('when_start'), blocks: [] };
            world.scripts.push(newScr);
            selectedScriptId = newScr.id;
            renderWorkspace();
        });

        // Initial render + fast 60fps loop
        joinRoom('arena-1');
        renderSceneInspector();
        renderPalette();
        renderWorkspace();
        emitState();

        let frameN = 0;
        function tick() {
            frameN++;
            stepPhysics(world);
            renderer.renderFrame();
            if (frameN % 4 === 0) broadcastPose();
            rafId = requestAnimationFrame(tick);
        }
        rafId = requestAnimationFrame(tick);

        return {
            loadPreset(presetId) {
                stopPlayMode();
                loadPresetIntoWorld(world, presetId);
                selectedScriptId = world.scripts[0] ? world.scripts[0].id : null;
                renderSceneInspector();
                renderWorkspace();
                emitState();
            },
            setCameraMode(mode) {
                world.camera.mode = String(mode || 'orbit');
                emitState();
            },
            joinRoom(room, name) {
                joinRoom(room, name);
            },
            play: startPlayMode,
            stop: stopPlayMode,
            toggleGrid() {
                world.showGrid = !world.showGrid;
                emitState();
                return world.showGrid;
            },
            exportGameJson() {
                const objects = world.mode === 'play' && world.editSnapshot
                    ? world.editSnapshot.objects
                    : serializeObjects(world.objects);
                return JSON.stringify({
                    format: 'multiscratch-maker-3d-v1',
                    presetId: world.presetId,
                    sky: world.sky,
                    ground: world.ground,
                    objects,
                    scripts: cloneScripts(world.scripts)
                }, null, 2);
            },
            importGameJson(jsonStr) {
                const parsed = JSON.parse(String(jsonStr || '{}'));
                if (!parsed || !Array.isArray(parsed.objects) || !Array.isArray(parsed.scripts)) {
                    throw new Error('Invalid .maker3d.json file.');
                }
                stopPlayMode();
                world.presetId = parsed.presetId || 'custom-3d';
                if (SKIES[parsed.sky]) world.sky = parsed.sky;
                if (GROUNDS[parsed.ground]) world.ground = parsed.ground;
                restoreObjects(world, parsed.objects);
                world.scripts = cloneScripts(parsed.scripts);
                selectedScriptId = world.scripts[0] ? world.scripts[0].id : null;
                world.selectedObjectName = world.objects.keys().next().value || '';
                renderSceneInspector();
                renderWorkspace();
                emitState();
            },
            destroy() {
                if (rafId) cancelAnimationFrame(rafId);
                if (resizeObs) resizeObs.disconnect();
                if (world.multiplayer.channel) {
                    try { world.multiplayer.channel.close(); } catch {}
                }
            }
        };
    }

    return {
        PRESET_LIST,
        SKIES,
        GROUNDS,
        BLOCK_CATEGORIES,
        BLOCK_DEFS,
        createWorldState,
        spawnObject,
        areObjectsTouching,
        distanceBetween,
        loadPresetIntoWorld,
        stepPhysics,
        executeEventScripts,
        createExtensionDefs,
        mountStudio
    };
}));
