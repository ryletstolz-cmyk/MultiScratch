(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    if (root) {
        root.MultiScratchTemplates = api;
    }
}(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    const utf8Encode = typeof TextEncoder !== 'undefined'
        ? (str => new TextEncoder().encode(String(str)))
        : (str => {
            const s = unescape(encodeURIComponent(String(str)));
            const out = new Uint8Array(s.length);
            for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
            return out;
        });

    // --- Pure JS RFC 1321 MD5 (matches Node crypto / PHP md5 on UTF-8 bytes) ---
    function md5HexBytes(bytes) {
        const len = bytes.length;
        const nBlocks = ((len + 8) >> 6) + 1;
        const total = nBlocks * 64;
        const padded = new Uint8Array(total);
        padded.set(bytes);
        padded[len] = 0x80;
        const bitLenLo = (len * 8) >>> 0;
        const bitLenHi = Math.floor((len * 8) / 0x100000000) >>> 0;
        padded[total - 8] = bitLenLo & 0xff;
        padded[total - 7] = (bitLenLo >>> 8) & 0xff;
        padded[total - 6] = (bitLenLo >>> 16) & 0xff;
        padded[total - 5] = (bitLenLo >>> 24) & 0xff;
        padded[total - 4] = bitLenHi & 0xff;
        padded[total - 3] = (bitLenHi >>> 8) & 0xff;
        padded[total - 2] = (bitLenHi >>> 16) & 0xff;
        padded[total - 1] = (bitLenHi >>> 24) & 0xff;

        const K = [
            0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
            0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
            0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
            0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
            0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
            0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
            0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
            0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391
        ];
        const S = [
            7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
            5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
            4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
            6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
        ];

        let a0 = 0x67452301;
        let b0 = 0xefcdab89;
        let c0 = 0x98badcfe;
        let d0 = 0x10325476;
        const M = new Uint32Array(16);

        for (let off = 0; off < total; off += 64) {
            for (let j = 0; j < 16; j++) {
                const p = off + j * 4;
                M[j] = (padded[p]) | (padded[p + 1] << 8) | (padded[p + 2] << 16) | (padded[p + 3] << 24);
            }
            let A = a0, B = b0, C = c0, D = d0;
            for (let i = 0; i < 64; i++) {
                let F, g;
                if (i < 16) {
                    F = (B & C) | ((~B) & D);
                    g = i;
                } else if (i < 32) {
                    F = (D & B) | ((~D) & C);
                    g = (5 * i + 1) % 16;
                } else if (i < 48) {
                    F = B ^ C ^ D;
                    g = (3 * i + 5) % 16;
                } else {
                    F = C ^ (B | (~D));
                    g = (7 * i) % 16;
                }
                const sum = (A + F + K[i] + M[g]) >>> 0;
                const s = S[i];
                const rot = ((sum << s) | (sum >>> (32 - s))) >>> 0;
                A = D;
                D = C;
                C = B;
                B = (B + rot) >>> 0;
            }
            a0 = (a0 + A) >>> 0;
            b0 = (b0 + B) >>> 0;
            c0 = (c0 + C) >>> 0;
            d0 = (d0 + D) >>> 0;
        }

        function wordToHex(w) {
            let s = '';
            for (let i = 0; i < 4; i++) {
                const b = (w >>> (i * 8)) & 0xff;
                s += (b < 16 ? '0' : '') + b.toString(16);
            }
            return s;
        }
        return wordToHex(a0) + wordToHex(b0) + wordToHex(c0) + wordToHex(d0);
    }

    // --- Pure JS CRC32 + STORE ZIP (.sb3) builder ---
    const CRC_TABLE = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) {
                c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            }
            t[n] = c >>> 0;
        }
        return t;
    })();

    function crc32Bytes(bytes) {
        let crc = 0xffffffff;
        for (let i = 0; i < bytes.length; i++) {
            crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
        }
        return (crc ^ 0xffffffff) >>> 0;
    }

    function buildStoreZipBytes(entries) {
        // entries: Array<{ name: string, data: Uint8Array }>
        const localParts = [];
        const centralParts = [];
        let offset = 0;

        for (const entry of entries) {
            const nameBytes = utf8Encode(entry.name);
            const dataBytes = entry.data instanceof Uint8Array ? entry.data : utf8Encode(entry.data);
            const crc = crc32Bytes(dataBytes);
            const size = dataBytes.length;

            // Local file header (30 bytes + name + data)
            const lh = new Uint8Array(30 + nameBytes.length);
            const lv = new DataView(lh.buffer);
            lv.setUint32(0, 0x04034b50, true); // Local header signature
            lv.setUint16(4, 20, true); // Version needed
            lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
            lv.setUint16(8, 0, true); // Compression: STORE (0)
            lv.setUint16(10, 0, true);
            lv.setUint16(12, 0x5421, true);
            lv.setUint32(14, crc, true);
            lv.setUint32(18, size, true);
            lv.setUint32(22, size, true);
            lv.setUint16(26, nameBytes.length, true);
            lv.setUint16(28, 0, true);
            lh.set(nameBytes, 30);

            localParts.push(lh, dataBytes);

            // Central directory header (46 bytes + name)
            const ch = new Uint8Array(46 + nameBytes.length);
            const cv = new DataView(ch.buffer);
            cv.setUint32(0, 0x02014b50, true);
            cv.setUint16(4, 20, true);
            cv.setUint16(6, 20, true);
            cv.setUint16(8, 0x0800, true);
            cv.setUint16(10, 0, true);
            cv.setUint16(12, 0, true);
            cv.setUint16(14, 0x5421, true);
            cv.setUint32(16, crc, true);
            cv.setUint32(20, size, true);
            cv.setUint32(24, size, true);
            cv.setUint16(28, nameBytes.length, true);
            cv.setUint16(30, 0, true);
            cv.setUint16(32, 0, true);
            cv.setUint16(34, 0, true);
            cv.setUint16(36, 0, true);
            cv.setUint32(38, 0, true);
            cv.setUint32(42, offset, true);
            ch.set(nameBytes, 46);

            centralParts.push(ch);
            offset += lh.length + dataBytes.length;
        }

        let centralSize = 0;
        for (const c of centralParts) centralSize += c.length;

        const eocd = new Uint8Array(22);
        const ev = new DataView(eocd.buffer);
        ev.setUint32(0, 0x06054b50, true);
        ev.setUint16(4, 0, true);
        ev.setUint16(6, 0, true);
        ev.setUint16(8, entries.length, true);
        ev.setUint16(10, entries.length, true);
        ev.setUint32(12, centralSize, true);
        ev.setUint32(16, offset, true);
        ev.setUint16(20, 0, true);

        const totalLen = offset + centralSize + eocd.length;
        const out = new Uint8Array(totalLen);
        let pos = 0;
        for (const p of localParts) {
            out.set(p, pos);
            pos += p.length;
        }
        for (const c of centralParts) {
            out.set(c, pos);
            pos += c.length;
        }
        out.set(eocd, pos);
        return out;
    }

    function uint8ToBase64(bytes) {
        if (typeof Buffer !== 'undefined') {
            return Buffer.from(bytes).toString('base64');
        }
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        }
        return btoa(bin);
    }

    // --- Scratch 3.0 Block Graph Builder Helpers ---
    function createBuilder() {
        let seq = 1;
        const nextId = (prefix = 'b') => `${prefix}_${seq++}`;

        function makeAsset(name, svgMarkup, rotX, rotY, bitmapResolution) {
            const bytes = utf8Encode(svgMarkup);
            const assetId = md5HexBytes(bytes);
            const md5ext = `${assetId}.svg`;
            return {
                costume: Object.assign({
                    name,
                    dataFormat: 'svg',
                    assetId,
                    md5ext,
                    rotationCenterX: rotX,
                    rotationCenterY: rotY
                }, bitmapResolution ? { bitmapResolution } : {}),
                md5ext,
                bytes
            };
        }

        function buildSprite({
            name,
            isStage = false,
            costumes = [],
            x = 0,
            y = 0,
            size = 100,
            direction = 90,
            rotationStyle = 'all around',
            draggable = false,
            layerOrder = 1,
            variables = {}
        }) {
            const blocks = {};
            let idx = 0;
            const uid = () => `${name}_blk_${++idx}`;

            function num(v) { return [1, [4, String(v)]]; }
            function txt(v) { return [1, [10, String(v)]]; }
            function colorLiteral(hex) { return [1, [9, String(hex)]]; }
            function varReporter(varId, varName) { return [3, [12, varName, varId], [4, '0']]; }

            function expr(opcode, inputs = {}, fields = {}) {
                const id = uid();
                blocks[id] = {
                    opcode,
                    next: null,
                    parent: null,
                    inputs: {},
                    fields,
                    shadow: false,
                    topLevel: false
                };
                for (const [k, val] of Object.entries(inputs)) {
                    blocks[id].inputs[k] = val;
                    if (Array.isArray(val) && typeof val[1] === 'string' && blocks[val[1]]) {
                        blocks[val[1]].parent = id;
                    }
                    if (Array.isArray(val) && val.length >= 3 && typeof val[2] === 'string' && blocks[val[2]]) {
                        blocks[val[2]].parent = id;
                    }
                }
                return [3, id, [10, '']];
            }

            function boolExpr(opcode, inputs = {}, fields = {}) {
                const id = uid();
                blocks[id] = {
                    opcode,
                    next: null,
                    parent: null,
                    inputs: {},
                    fields,
                    shadow: false,
                    topLevel: false
                };
                for (const [k, val] of Object.entries(inputs)) {
                    blocks[id].inputs[k] = val;
                    if (Array.isArray(val) && typeof val[1] === 'string' && blocks[val[1]]) {
                        blocks[val[1]].parent = id;
                    }
                }
                return [2, id];
            }

            function shadowMenu(opcode, fieldKey, fieldVal) {
                const id = uid();
                blocks[id] = {
                    opcode,
                    next: null,
                    parent: null,
                    inputs: {},
                    fields: { [fieldKey]: [fieldVal, null] },
                    shadow: true,
                    topLevel: false
                };
                return [1, id];
            }

            function stmt(opcode, inputs = {}, fields = {}, isHat = false, hatX = 40, hatY = 40) {
                const id = uid();
                const blk = {
                    opcode,
                    next: null,
                    parent: null,
                    inputs: {},
                    fields,
                    shadow: false,
                    topLevel: Boolean(isHat)
                };
                if (isHat) {
                    blk.x = hatX;
                    blk.y = hatY;
                }
                blocks[id] = blk;
                for (const [k, val] of Object.entries(inputs)) {
                    blk.inputs[k] = val;
                    if (Array.isArray(val) && typeof val[1] === 'string' && blocks[val[1]]) {
                        blocks[val[1]].parent = id;
                    }
                }
                return id;
            }

            function chain(ids) {
                const list = ids.filter(Boolean);
                for (let i = 0; i < list.length - 1; i++) {
                    blocks[list[i]].next = list[i + 1];
                    blocks[list[i + 1]].parent = list[i];
                }
                return list[0] || null;
            }

            function wrapSubstack(parentId, inputName, subIds) {
                const first = chain(subIds);
                if (first) {
                    blocks[parentId].inputs[inputName] = [2, first];
                    blocks[first].parent = parentId;
                }
                return parentId;
            }

            const keyPressed = key => boolExpr('sensing_keypressed', {
                KEY_OPTION: shadowMenu('sensing_keyoptions', 'KEY_OPTION', key)
            });
            const touching = obj => boolExpr('sensing_touchingobject', {
                TOUCHINGOBJECTMENU: shadowMenu('sensing_touchingobjectmenu', 'TOUCHINGOBJECTMENU', obj)
            });
            const touchingColor = hex => boolExpr('sensing_touchingcolor', {
                COLOR: colorLiteral(hex)
            });

            return {
                target: {
                    isStage,
                    name,
                    variables,
                    lists: {},
                    broadcasts: {},
                    blocks,
                    comments: {},
                    currentCostume: 0,
                    costumes,
                    sounds: [],
                    volume: 100,
                    layerOrder,
                    ...(isStage ? {
                        tempo: 60,
                        videoTransparency: 50,
                        videoState: 'on',
                        textToSpeechLanguage: null
                    } : {
                        visible: true,
                        x,
                        y,
                        size,
                        direction,
                        draggable,
                        rotationStyle
                    })
                },
                helpers: {
                    num, txt, colorLiteral, varReporter,
                    expr, boolExpr, shadowMenu, stmt, chain, wrapSubstack,
                    keyPressed, touching, touchingColor
                }
            };
        }

        function monitor(id, varName, x, y, value = 0) {
            return {
                id,
                mode: 'default',
                opcode: 'data_variable',
                params: { VARIABLE: varName },
                spriteName: null,
                value,
                width: 0,
                height: 0,
                x,
                y,
                visible: true,
                sliderMin: 0,
                sliderMax: 100,
                isDiscrete: true
            };
        }

        return { nextId, makeAsset, buildSprite, monitor };
    }

    function makeThumbDataUrl(title, badge, bgA, bgB, iconSvg) {
        const safeTitle = String(title).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const safeBadge = String(badge).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240">
          <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgA}"/><stop offset="100%" stop-color="${bgB}"/></linearGradient></defs>
          <rect width="320" height="240" fill="url(#g)"/>
          <g opacity="0.18" fill="#ffffff"><circle cx="44" cy="44" r="24"/><circle cx="278" cy="196" r="34"/></g>
          ${iconSvg}
          <rect x="14" y="14" rx="10" width="94" height="22" fill="rgba(15,23,42,0.48)"/>
          <text x="61" y="29" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" font-weight="700" fill="#ffffff">${safeBadge}</text>
          <rect x="0" y="190" width="320" height="50" fill="rgba(15,23,42,0.52)"/>
          <text x="16" y="220" font-family="Arial,sans-serif" font-size="16" font-weight="800" fill="#ffffff">${safeTitle}</text>
        </svg>`;
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    // --- 1. Starter Platformer ---
    function createPlatformerTemplate() {
        const B = createBuilder();
        const stageSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
          <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#bae6fd"/></linearGradient></defs>
          <rect width="480" height="360" fill="url(#sky)"/>
          <circle cx="410" cy="58" r="26" fill="#fde047"/>
          <g fill="#ffffff" opacity="0.88"><ellipse cx="105" cy="70" rx="34" ry="16"/><ellipse cx="130" cy="64" rx="22" ry="14"/><ellipse cx="285" cy="86" rx="38" ry="15"/></g>
          <!-- Platforms (#16a34a ground & ledges) -->
          <rect x="0" y="300" width="480" height="60" fill="#16a34a"/>
          <rect x="0" y="300" width="480" height="8" fill="#22c55e"/>
          <rect x="95" y="232" width="110" height="18" rx="6" fill="#16a34a"/>
          <rect x="275" y="182" width="120" height="18" rx="6" fill="#16a34a"/>
        </svg>`;
        const heroSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
          <rect x="6" y="6" width="36" height="36" rx="10" fill="#855cd6" stroke="#2d3345" stroke-width="2.5"/>
          <circle cx="18" cy="20" r="4" fill="#ffffff"/><circle cx="30" cy="20" r="4" fill="#ffffff"/>
          <circle cx="19" cy="20" r="2" fill="#1e293b"/><circle cx="31" cy="20" r="2" fill="#1e293b"/>
          <path d="M17 30 Q24 35 31 30" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>
        </svg>`;
        const coinSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="14" fill="#facc15" stroke="#ca8a04" stroke-width="2.5"/>
          <circle cx="18" cy="18" r="9" fill="#fef08a"/>
          <text x="18" y="22" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" font-weight="900" fill="#ca8a04">$</text>
        </svg>`;

        const stageAsset = B.makeAsset('sky_platforms', stageSvg, 240, 180);
        const heroAsset = B.makeAsset('hero', heroSvg, 24, 24, 1);
        const coinAsset = B.makeAsset('coin', coinSvg, 18, 18, 1);

        const SCORE_ID = 'var_plat_score';
        const YVEL_ID = 'var_plat_yvel';

        const stage = B.buildSprite({
            name: 'Stage',
            isStage: true,
            costumes: [stageAsset.costume],
            layerOrder: 0,
            variables: {
                [SCORE_ID]: ['Score', 0],
                [YVEL_ID]: ['y velocity', 0]
            }
        });

        const hero = B.buildSprite({
            name: 'Hero',
            costumes: [heroAsset.costume],
            x: -160,
            y: -90,
            size: 100,
            rotationStyle: 'left-right',
            layerOrder: 1
        });
        const H = hero.helpers;
        const hat = H.stmt('event_whenflagclicked', {}, {}, true, 36, 36);
        const setScore = H.stmt('data_setvariableto', { VALUE: H.num(0) }, { VARIABLE: ['Score', SCORE_ID] });
        const setYv = H.stmt('data_setvariableto', { VALUE: H.num(0) }, { VARIABLE: ['y velocity', YVEL_ID] });
        const startPos = H.stmt('motion_gotoxy', { X: H.num(-160), Y: H.num(-80) });
        const loop = H.stmt('control_forever');

        const ifRight = H.stmt('control_if', { CONDITION: H.keyPressed('right arrow') });
        H.wrapSubstack(ifRight, 'SUBSTACK', [H.stmt('motion_changexby', { DX: H.num(5) })]);

        const ifLeft = H.stmt('control_if', { CONDITION: H.keyPressed('left arrow') });
        H.wrapSubstack(ifLeft, 'SUBSTACK', [H.stmt('motion_changexby', { DX: H.num(-5) })]);

        const chgGrav = H.stmt('data_changevariableby', { VALUE: H.num(-0.8) }, { VARIABLE: ['y velocity', YVEL_ID] });
        const moveY = H.stmt('motion_changeyby', { DY: H.varReporter(YVEL_ID, 'y velocity') });

        const onGreen = H.stmt('control_if', { CONDITION: H.touchingColor('#16a34a') });
        const pushOut = H.stmt('motion_changeyby', { DY: H.num(4) });
        const zeroYv = H.stmt('data_setvariableto', { VALUE: H.num(0) }, { VARIABLE: ['y velocity', YVEL_ID] });
        const ifJump = H.stmt('control_if', {
            CONDITION: H.boolExpr('operator_or', {
                OPERAND1: H.keyPressed('up arrow'),
                OPERAND2: H.keyPressed('space')
            })
        });
        H.wrapSubstack(ifJump, 'SUBSTACK', [
            H.stmt('data_setvariableto', { VALUE: H.num(13) }, { VARIABLE: ['y velocity', YVEL_ID] })
        ]);
        H.wrapSubstack(onGreen, 'SUBSTACK', [pushOut, zeroYv, ifJump]);

        const ifFall = H.stmt('control_if', {
            CONDITION: H.boolExpr('operator_lt', {
                OPERAND1: H.expr('motion_yposition'),
                OPERAND2: H.num(-155)
            })
        });
        H.wrapSubstack(ifFall, 'SUBSTACK', [
            H.stmt('motion_gotoxy', { X: H.num(-160), Y: H.num(-60) }),
            H.stmt('data_setvariableto', { VALUE: H.num(0) }, { VARIABLE: ['y velocity', YVEL_ID] })
        ]);

        H.wrapSubstack(loop, 'SUBSTACK', [ifRight, ifLeft, chgGrav, moveY, onGreen, ifFall]);
        H.chain([hat, setScore, setYv, startPos, loop]);

        const coin = B.buildSprite({
            name: 'Coin',
            costumes: [coinAsset.costume],
            x: 110,
            y: 32,
            size: 100,
            layerOrder: 2
        });
        const C = coin.helpers;
        const cHat = C.stmt('event_whenflagclicked', {}, {}, true, 40, 40);
        const cPos = C.stmt('motion_gotoxy', { X: C.num(110), Y: C.num(32) });
        const cLoop = C.stmt('control_forever');
        const cTurn = C.stmt('motion_turnright', { DEGREES: C.num(4) });
        const cHit = C.stmt('control_if', { CONDITION: C.touching('Hero') });
        C.wrapSubstack(cHit, 'SUBSTACK', [
            C.stmt('data_changevariableby', { VALUE: C.num(1) }, { VARIABLE: ['Score', SCORE_ID] }),
            C.stmt('motion_gotoxy', {
                X: C.expr('operator_random', { FROM: C.num(-180), TO: C.num(180) }),
                Y: C.expr('operator_random', { FROM: C.num(-60), TO: C.num(90) })
            })
        ]);
        C.wrapSubstack(cLoop, 'SUBSTACK', [cTurn, cHit]);
        C.chain([cHat, cPos, cLoop]);

        const projectJson = {
            targets: [stage.target, hero.target, coin.target],
            monitors: [B.monitor(SCORE_ID, 'Score', 10, 10, 0)],
            extensions: [],
            extensionURLs: [],
            meta: { semver: '3.0.0', vm: '0.2.0', agent: 'MultiScratch Templates' }
        };

        const bytes = buildStoreZipBytes([
            { name: 'project.json', data: utf8Encode(JSON.stringify(projectJson)) },
            { name: stageAsset.md5ext, data: stageAsset.bytes },
            { name: heroAsset.md5ext, data: heroAsset.bytes },
            { name: coinAsset.md5ext, data: coinAsset.bytes }
        ]);

        return {
            id: 'starter-platformer',
            title: 'Starter Platformer',
            category: 'Games',
            author: 'MultiScratch Studio',
            controls: 'Arrow Keys to move, Up / Space to jump',
            description: 'Ready-to-expand platformer with gravity, jumping, green platforms, and collectible score coins.',
            thumbnail: makeThumbDataUrl(
                'Starter Platformer',
                'Games',
                '#38bdf8',
                '#855cd6',
                '<rect x="20" y="155" width="280" height="35" fill="#16a34a"/><rect x="115" y="110" width="90" height="14" rx="5" fill="#22c55e"/><rect x="70" y="120" width="34" height="34" rx="8" fill="#855cd6" stroke="#ffffff" stroke-width="2"/><circle cx="160" cy="84" r="14" fill="#facc15" stroke="#ffffff" stroke-width="2"/>'
            ),
            bytes
        };
    }

    // --- 2. Space Laser Dodger ---
    function createSpaceDodgerTemplate() {
        const B = createBuilder();
        const spaceSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
          <defs><linearGradient id="sp" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="100%" stop-color="#312e81"/></linearGradient></defs>
          <rect width="480" height="360" fill="url(#sp)"/>
          <g fill="#ffffff" opacity="0.75"><circle cx="48" cy="52" r="2"/><circle cx="142" cy="94" r="1.5"/><circle cx="235" cy="40" r="2.2"/><circle cx="320" cy="76" r="1.8"/><circle cx="412" cy="54" r="2.4"/><circle cx="96" cy="210" r="1.6"/><circle cx="378" cy="240" r="2"/><circle cx="195" cy="175" r="1.5"/><circle cx="445" cy="150" r="1.8"/></g>
          <circle cx="390" cy="88" r="28" fill="#4f46e5" opacity="0.45"/>
        </svg>`;
        const shipSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 52 52">
          <polygon points="26,4 44,44 26,36 8,44" fill="#4d97ff" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"/>
          <ellipse cx="26" cy="24" rx="5" ry="8" fill="#bae6fd"/>
        </svg>`;
        const rockSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">
          <polygon points="22,3 38,10 41,28 29,40 12,38 4,24 10,8" fill="#ff8c1a" stroke="#fff7ed" stroke-width="2" stroke-linejoin="round"/>
          <circle cx="18" cy="18" r="4" fill="#c2410c" opacity="0.6"/>
          <circle cx="28" cy="27" r="3" fill="#c2410c" opacity="0.6"/>
        </svg>`;
        const laserSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="32" viewBox="0 0 14 32">
          <rect x="4" y="2" width="6" height="28" rx="3" fill="#0fbd8c" stroke="#ecfdf5" stroke-width="1.5"/>
        </svg>`;

        const stageAsset = B.makeAsset('deep_space', spaceSvg, 240, 180);
        const shipAsset = B.makeAsset('starship', shipSvg, 26, 26, 1);
        const rockAsset = B.makeAsset('asteroid', rockSvg, 22, 22, 1);
        const laserAsset = B.makeAsset('laser', laserSvg, 7, 16, 1);

        const SCORE_ID = 'var_space_score';
        const LIVES_ID = 'var_space_lives';

        const stage = B.buildSprite({
            name: 'Stage',
            isStage: true,
            costumes: [stageAsset.costume],
            layerOrder: 0,
            variables: {
                [SCORE_ID]: ['Score', 0],
                [LIVES_ID]: ['Lives', 3]
            }
        });

        const ship = B.buildSprite({
            name: 'Starship',
            costumes: [shipAsset.costume],
            x: 0,
            y: -135,
            size: 100,
            layerOrder: 1
        });
        const S = ship.helpers;
        const sHat = S.stmt('event_whenflagclicked', {}, {}, true, 36, 36);
        const sScore = S.stmt('data_setvariableto', { VALUE: S.num(0) }, { VARIABLE: ['Score', SCORE_ID] });
        const sLives = S.stmt('data_setvariableto', { VALUE: S.num(3) }, { VARIABLE: ['Lives', LIVES_ID] });
        const sPos = S.stmt('motion_gotoxy', { X: S.num(0), Y: S.num(-135) });
        const sLoop = S.stmt('control_forever');
        const sRight = S.stmt('control_if', { CONDITION: S.keyPressed('right arrow') });
        S.wrapSubstack(sRight, 'SUBSTACK', [S.stmt('motion_changexby', { DX: S.num(7) })]);
        const sLeft = S.stmt('control_if', { CONDITION: S.keyPressed('left arrow') });
        S.wrapSubstack(sLeft, 'SUBSTACK', [S.stmt('motion_changexby', { DX: S.num(-7) })]);
        const sBounce = S.stmt('motion_ifonedgebounce');
        S.wrapSubstack(sLoop, 'SUBSTACK', [sRight, sLeft, sBounce]);
        S.chain([sHat, sScore, sLives, sPos, sLoop]);

        const laser = B.buildSprite({
            name: 'Laser',
            costumes: [laserAsset.costume],
            x: 0,
            y: -135,
            size: 100,
            layerOrder: 2
        });
        const L = laser.helpers;
        const lHat = L.stmt('event_whenflagclicked', {}, {}, true, 40, 40);
        const lHide = L.stmt('looks_hide');
        const lLoop = L.stmt('control_forever');
        const lFire = L.stmt('control_if', { CONDITION: L.keyPressed('space') });
        const lGoShip = L.stmt('motion_goto', { TO: L.shadowMenu('motion_goto_menu', 'TO', 'Starship') });
        const lShow = L.stmt('looks_show');
        const lRep = L.stmt('control_repeat', { TIMES: L.num(26) });
        L.wrapSubstack(lRep, 'SUBSTACK', [L.stmt('motion_changeyby', { DY: L.num(14) })]);
        const lEndHide = L.stmt('looks_hide');
        L.wrapSubstack(lFire, 'SUBSTACK', [lGoShip, lShow, lRep, lEndHide]);
        L.wrapSubstack(lLoop, 'SUBSTACK', [lFire]);
        L.chain([lHat, lHide, lLoop]);

        const asteroid = B.buildSprite({
            name: 'Asteroid',
            costumes: [rockAsset.costume],
            x: 60,
            y: 165,
            size: 100,
            layerOrder: 3
        });
        const A = asteroid.helpers;
        const aHat = A.stmt('event_whenflagclicked', {}, {}, true, 40, 40);
        const aTop = A.stmt('motion_gotoxy', {
            X: A.expr('operator_random', { FROM: A.num(-200), TO: A.num(200) }),
            Y: A.num(170)
        });
        const aLoop = A.stmt('control_forever');
        const aFall = A.stmt('motion_changeyby', { DY: A.num(-4) });
        const aTurn = A.stmt('motion_turnright', { DEGREES: A.num(3) });
        const aHitLaser = A.stmt('control_if', { CONDITION: A.touching('Laser') });
        A.wrapSubstack(aHitLaser, 'SUBSTACK', [
            A.stmt('data_changevariableby', { VALUE: A.num(10) }, { VARIABLE: ['Score', SCORE_ID] }),
            A.stmt('motion_gotoxy', {
                X: A.expr('operator_random', { FROM: A.num(-200), TO: A.num(200) }),
                Y: A.num(170)
            })
        ]);
        const aHitShip = A.stmt('control_if', { CONDITION: A.touching('Starship') });
        A.wrapSubstack(aHitShip, 'SUBSTACK', [
            A.stmt('data_changevariableby', { VALUE: A.num(-1) }, { VARIABLE: ['Lives', LIVES_ID] }),
            A.stmt('motion_gotoxy', {
                X: A.expr('operator_random', { FROM: A.num(-200), TO: A.num(200) }),
                Y: A.num(170)
            })
        ]);
        const aBottom = A.stmt('control_if', {
            CONDITION: A.boolExpr('operator_lt', {
                OPERAND1: A.expr('motion_yposition'),
                OPERAND2: A.num(-175)
            })
        });
        A.wrapSubstack(aBottom, 'SUBSTACK', [
            A.stmt('motion_gotoxy', {
                X: A.expr('operator_random', { FROM: A.num(-200), TO: A.num(200) }),
                Y: A.num(170)
            })
        ]);
        A.wrapSubstack(aLoop, 'SUBSTACK', [aFall, aTurn, aHitLaser, aHitShip, aBottom]);
        A.chain([aHat, aTop, aLoop]);

        const projectJson = {
            targets: [stage.target, ship.target, laser.target, asteroid.target],
            monitors: [
                B.monitor(SCORE_ID, 'Score', 10, 10, 0),
                B.monitor(LIVES_ID, 'Lives', 10, 42, 3)
            ],
            extensions: [],
            extensionURLs: [],
            meta: { semver: '3.0.0', vm: '0.2.0', agent: 'MultiScratch Templates' }
        };

        const bytes = buildStoreZipBytes([
            { name: 'project.json', data: utf8Encode(JSON.stringify(projectJson)) },
            { name: stageAsset.md5ext, data: stageAsset.bytes },
            { name: shipAsset.md5ext, data: shipAsset.bytes },
            { name: rockAsset.md5ext, data: rockAsset.bytes },
            { name: laserAsset.md5ext, data: laserAsset.bytes }
        ]);

        return {
            id: 'space-dodger',
            title: 'Space Laser Dodger',
            category: 'Games',
            author: 'MultiScratch Studio',
            controls: 'Left / Right Arrows to steer, Spacebar to fire lasers',
            description: 'Arcade space shooter template with laser blaster, falling asteroids, Score & Lives counters.',
            thumbnail: makeThumbDataUrl(
                'Space Laser Dodger',
                'Games',
                '#0f172a',
                '#4f46e5',
                '<polygon points="160,126 178,164 160,156 142,164" fill="#4d97ff" stroke="#ffffff" stroke-width="2"/><polygon points="222,72 238,80 234,98 214,96 208,80" fill="#ff8c1a" stroke="#fff7ed" stroke-width="2"/><rect x="157" y="92" width="6" height="22" rx="3" fill="#0fbd8c"/>'
            ),
            bytes
        };
    }

    // --- 3. Star Clicker Tycoon ---
    function createClickerTemplate() {
        const B = createBuilder();
        const bgSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
          <defs><linearGradient id="ck" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#855cd6"/><stop offset="100%" stop-color="#4d97ff"/></linearGradient></defs>
          <rect width="480" height="360" fill="url(#ck)"/>
          <circle cx="240" cy="180" r="110" fill="#ffffff" opacity="0.1"/>
        </svg>`;
        const starSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="110" height="110" viewBox="0 0 110 110">
          <polygon points="55,8 69,38 102,42 78,65 84,98 55,82 26,98 32,65 8,42 41,38" fill="#facc15" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/>
          <circle cx="44" cy="52" r="4" fill="#2d3345"/><circle cx="66" cy="52" r="4" fill="#2d3345"/>
          <path d="M46 64 Q55 71 64 64" fill="none" stroke="#2d3345" stroke-width="3" stroke-linecap="round"/>
        </svg>`;
        const upgSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="136" height="44" viewBox="0 0 136 44">
          <rect x="2" y="2" width="132" height="40" rx="12" fill="#0fbd8c" stroke="#ffffff" stroke-width="2.5"/>
          <text x="68" y="27" text-anchor="middle" font-family="Arial,sans-serif" font-size="15" font-weight="800" fill="#ffffff">+1 Click Power</text>
        </svg>`;

        const bgAsset = B.makeAsset('clicker_bg', bgSvg, 240, 180);
        const starAsset = B.makeAsset('star', starSvg, 55, 55, 1);
        const upgAsset = B.makeAsset('upgrade_btn', upgSvg, 68, 22, 1);

        const SCORE_ID = 'var_clk_score';
        const POWER_ID = 'var_clk_power';
        const COST_ID = 'var_clk_cost';

        const stage = B.buildSprite({
            name: 'Stage',
            isStage: true,
            costumes: [bgAsset.costume],
            layerOrder: 0,
            variables: {
                [SCORE_ID]: ['Stars', 0],
                [POWER_ID]: ['Per Click', 1],
                [COST_ID]: ['Upgrade Cost', 10]
            }
        });

        const star = B.buildSprite({
            name: 'Golden Star',
            costumes: [starAsset.costume],
            x: 0,
            y: 16,
            size: 110,
            layerOrder: 1
        });
        const S = star.helpers;
        const hat = S.stmt('event_whenflagclicked', {}, {}, true, 36, 36);
        S.chain([
            hat,
            S.stmt('data_setvariableto', { VALUE: S.num(0) }, { VARIABLE: ['Stars', SCORE_ID] }),
            S.stmt('data_setvariableto', { VALUE: S.num(1) }, { VARIABLE: ['Per Click', POWER_ID] }),
            S.stmt('data_setvariableto', { VALUE: S.num(10) }, { VARIABLE: ['Upgrade Cost', COST_ID] }),
            S.stmt('looks_setsizeto', { SIZE: S.num(110) })
        ]);
        const clickHat = S.stmt('event_whenthisspriteclicked', {}, {}, true, 36, 220);
        S.chain([
            clickHat,
            S.stmt('data_changevariableby', { VALUE: S.varReporter(POWER_ID, 'Per Click') }, { VARIABLE: ['Stars', SCORE_ID] }),
            S.stmt('looks_setsizeto', { SIZE: S.num(126) }),
            S.stmt('control_wait', { DURATION: S.num(0.08) }),
            S.stmt('looks_setsizeto', { SIZE: S.num(110) })
        ]);

        const btn = B.buildSprite({
            name: 'Upgrade Button',
            costumes: [upgAsset.costume],
            x: 0,
            y: -118,
            size: 100,
            layerOrder: 2
        });
        const U = btn.helpers;
        const uHat = U.stmt('event_whenthisspriteclicked', {}, {}, true, 36, 40);
        const uIf = U.stmt('control_if', {
            CONDITION: U.boolExpr('operator_not', {
                OPERAND: U.boolExpr('operator_lt', {
                    OPERAND1: U.varReporter(SCORE_ID, 'Stars'),
                    OPERAND2: U.varReporter(COST_ID, 'Upgrade Cost')
                })
            })
        });
        U.wrapSubstack(uIf, 'SUBSTACK', [
            U.stmt('data_changevariableby', {
                VALUE: U.expr('operator_multiply', {
                    NUM1: U.varReporter(COST_ID, 'Upgrade Cost'),
                    NUM2: U.num(-1)
                })
            }, { VARIABLE: ['Stars', SCORE_ID] }),
            U.stmt('data_changevariableby', { VALUE: U.num(1) }, { VARIABLE: ['Per Click', POWER_ID] }),
            U.stmt('data_changevariableby', { VALUE: U.num(10) }, { VARIABLE: ['Upgrade Cost', COST_ID] }),
            U.stmt('looks_sayforsecs', { MESSAGE: U.txt('Upgraded!'), SECS: U.num(1) })
        ]);
        U.chain([uHat, uIf]);

        const projectJson = {
            targets: [stage.target, star.target, btn.target],
            monitors: [
                B.monitor(SCORE_ID, 'Stars', 10, 10, 0),
                B.monitor(POWER_ID, 'Per Click', 10, 42, 1),
                B.monitor(COST_ID, 'Upgrade Cost', 10, 74, 10)
            ],
            extensions: [],
            extensionURLs: [],
            meta: { semver: '3.0.0', vm: '0.2.0', agent: 'MultiScratch Templates' }
        };

        const bytes = buildStoreZipBytes([
            { name: 'project.json', data: utf8Encode(JSON.stringify(projectJson)) },
            { name: bgAsset.md5ext, data: bgAsset.bytes },
            { name: starAsset.md5ext, data: starAsset.bytes },
            { name: upgAsset.md5ext, data: upgAsset.bytes }
        ]);

        return {
            id: 'star-clicker',
            title: 'Star Clicker Tycoon',
            category: 'Games',
            author: 'MultiScratch Studio',
            controls: 'Click the Golden Star to earn Stars & buy +1 Click Power upgrades',
            description: 'Complete clicker tycoon starter with bounce animations, Per Click multiplier, and working upgrade shop.',
            thumbnail: makeThumbDataUrl(
                'Star Clicker Tycoon',
                'Games',
                '#855cd6',
                '#4d97ff',
                '<polygon points="160,62 172,88 200,92 180,111 185,139 160,126 135,139 140,111 120,92 148,88" fill="#facc15" stroke="#ffffff" stroke-width="3"/><rect x="104" y="152" width="112" height="24" rx="8" fill="#0fbd8c" stroke="#ffffff" stroke-width="2"/>'
            ),
            bytes
        };
    }

    // --- 4. Maze Treasure Hunt ---
    function createMazeTemplate() {
        const B = createBuilder();
        const mazeSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
          <rect width="480" height="360" fill="#fefce8"/>
          <!-- Outer border & maze walls (#334155) -->
          <rect x="0" y="0" width="480" height="16" fill="#334155"/>
          <rect x="0" y="344" width="480" height="16" fill="#334155"/>
          <rect x="0" y="0" width="16" height="360" fill="#334155"/>
          <rect x="464" y="0" width="16" height="360" fill="#334155"/>
          <rect x="115" y="16" width="22" height="230" fill="#334155"/>
          <rect x="235" y="114" width="22" height="230" fill="#334155"/>
          <rect x="348" y="16" width="22" height="225" fill="#334155"/>
        </svg>`;
        const explorerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
          <circle cx="16" cy="16" r="13" fill="#4d97ff" stroke="#1e293b" stroke-width="2.5"/>
          <circle cx="12" cy="13" r="2.2" fill="#ffffff"/><circle cx="20" cy="13" r="2.2" fill="#ffffff"/>
          <path d="M11 20 Q16 24 21 20" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
        </svg>`;
        const chestSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
          <rect x="4" y="10" width="32" height="24" rx="5" fill="#f59e0b" stroke="#78350f" stroke-width="2.5"/>
          <line x1="4" y1="20" x2="36" y2="20" stroke="#78350f" stroke-width="2.5"/>
          <circle cx="20" cy="20" r="4" fill="#fef08a" stroke="#78350f" stroke-width="1.5"/>
        </svg>`;

        const mazeAsset = B.makeAsset('maze_level1', mazeSvg, 240, 180);
        const expAsset = B.makeAsset('explorer', explorerSvg, 16, 16, 1);
        const chestAsset = B.makeAsset('treasure', chestSvg, 20, 20, 1);

        const WINS_ID = 'var_maze_wins';
        const stage = B.buildSprite({
            name: 'Stage',
            isStage: true,
            costumes: [mazeAsset.costume],
            layerOrder: 0,
            variables: { [WINS_ID]: ['Wins', 0] }
        });

        const explorer = B.buildSprite({
            name: 'Explorer',
            costumes: [expAsset.costume],
            x: -182,
            y: 120,
            size: 100,
            layerOrder: 1
        });
        const E = explorer.helpers;
        const hat = E.stmt('event_whenflagclicked', {}, {}, true, 36, 36);
        const setW = E.stmt('data_setvariableto', { VALUE: E.num(0) }, { VARIABLE: ['Wins', WINS_ID] });
        const startPos = E.stmt('motion_gotoxy', { X: E.num(-182), Y: E.num(120) });
        const loop = E.stmt('control_forever');

        function dirStep(key, dx, dy) {
            const blk = E.stmt('control_if', { CONDITION: E.keyPressed(key) });
            const move = dx ? E.stmt('motion_changexby', { DX: E.num(dx) }) : E.stmt('motion_changeyby', { DY: E.num(dy) });
            const wall = E.stmt('control_if', { CONDITION: E.touchingColor('#334155') });
            const undo = dx ? E.stmt('motion_changexby', { DX: E.num(-dx) }) : E.stmt('motion_changeyby', { DY: E.num(-dy) });
            E.wrapSubstack(wall, 'SUBSTACK', [undo]);
            E.wrapSubstack(blk, 'SUBSTACK', [move, wall]);
            return blk;
        }

        const winIf = E.stmt('control_if', { CONDITION: E.touching('Treasure') });
        E.wrapSubstack(winIf, 'SUBSTACK', [
            E.stmt('data_changevariableby', { VALUE: E.num(1) }, { VARIABLE: ['Wins', WINS_ID] }),
            E.stmt('looks_sayforsecs', { MESSAGE: E.txt('Treasure found!'), SECS: E.num(1) }),
            E.stmt('motion_gotoxy', { X: E.num(-182), Y: E.num(120) })
        ]);

        E.wrapSubstack(loop, 'SUBSTACK', [
            dirStep('right arrow', 4, 0),
            dirStep('left arrow', -4, 0),
            dirStep('up arrow', 0, 4),
            dirStep('down arrow', 0, -4),
            winIf
        ]);
        E.chain([hat, setW, startPos, loop]);

        const chest = B.buildSprite({
            name: 'Treasure',
            costumes: [chestAsset.costume],
            x: 185,
            y: 120,
            size: 100,
            layerOrder: 2
        });

        const projectJson = {
            targets: [stage.target, explorer.target, chest.target],
            monitors: [B.monitor(WINS_ID, 'Wins', 10, 10, 0)],
            extensions: [],
            extensionURLs: [],
            meta: { semver: '3.0.0', vm: '0.2.0', agent: 'MultiScratch Templates' }
        };

        const bytes = buildStoreZipBytes([
            { name: 'project.json', data: utf8Encode(JSON.stringify(projectJson)) },
            { name: mazeAsset.md5ext, data: mazeAsset.bytes },
            { name: expAsset.md5ext, data: expAsset.bytes },
            { name: chestAsset.md5ext, data: chestAsset.bytes }
        ]);

        return {
            id: 'maze-adventure',
            title: 'Maze Treasure Hunt',
            category: 'Games',
            author: 'MultiScratch Studio',
            controls: 'Use all 4 Arrow Keys to navigate around maze walls',
            description: 'Top-down maze template with smooth wall collision detection and Treasure Chest goal tracking.',
            thumbnail: makeThumbDataUrl(
                'Maze Treasure Hunt',
                'Games',
                '#fef08a',
                '#f59e0b',
                '<rect x="70" y="62" width="16" height="96" fill="#334155"/><rect x="148" y="88" width="16" height="96" fill="#334155"/><rect x="220" y="62" width="16" height="96" fill="#334155"/><circle cx="44" cy="86" r="14" fill="#4d97ff" stroke="#1e293b" stroke-width="2"/><rect x="255" y="72" width="28" height="22" rx="4" fill="#f59e0b" stroke="#78350f" stroke-width="2"/>'
            ),
            bytes
        };
    }

    // --- 5. Interactive Story Studio ---
    function createStoryTemplate() {
        const B = createBuilder();
        const parkSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
          <rect width="480" height="360" fill="#bae6fd"/>
          <circle cx="90" cy="70" r="32" fill="#fde047"/>
          <rect x="0" y="250" width="480" height="110" fill="#4ade80"/>
          <rect x="355" y="150" width="24" height="110" fill="#92400e"/>
          <circle cx="367" cy="135" r="46" fill="#16a34a"/>
        </svg>`;
        const nightSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
          <rect width="480" height="360" fill="#1e1b4b"/>
          <circle cx="390" cy="75" r="28" fill="#fef08a"/>
          <rect x="0" y="250" width="480" height="110" fill="#312e81"/>
          <rect x="320" y="140" width="90" height="110" fill="#475569"/>
          <polygon points="320,140 365,92 410,140" fill="#855cd6"/>
        </svg>`;
        const catSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 84 84">
          <polygon points="22,30 16,10 36,22" fill="#ffab19" stroke="#575e75" stroke-width="2.5" stroke-linejoin="round"/>
          <polygon points="62,30 68,10 48,22" fill="#ffab19" stroke="#575e75" stroke-width="2.5" stroke-linejoin="round"/>
          <circle cx="42" cy="48" r="24" fill="#ffab19" stroke="#575e75" stroke-width="2.5"/>
          <circle cx="34" cy="44" r="3.5" fill="#1e293b"/><circle cx="50" cy="44" r="3.5" fill="#1e293b"/>
          <polygon points="42,52 38,48 46,48" fill="#ff8c1a"/>
          <path d="M35 56 Q42 62 49 56" fill="none" stroke="#575e75" stroke-width="2.2" stroke-linecap="round"/>
        </svg>`;

        const parkAsset = B.makeAsset('Sunny Park', parkSvg, 240, 180);
        const nightAsset = B.makeAsset('Starlight Castle', nightSvg, 240, 180);
        const catAsset = B.makeAsset('StoryHero', catSvg, 42, 42, 1);

        const stage = B.buildSprite({
            name: 'Stage',
            isStage: true,
            costumes: [parkAsset.costume, nightAsset.costume],
            layerOrder: 0
        });
        const guide = B.buildSprite({
            name: 'Story Hero',
            costumes: [catAsset.costume],
            x: -60,
            y: -60,
            size: 115,
            layerOrder: 1
        });
        const G = guide.helpers;
        const hat = G.stmt('event_whenflagclicked', {}, {}, true, 36, 36);
        G.chain([
            hat,
            G.stmt('looks_switchbackdropto', { BACKDROP: G.shadowMenu('looks_backdrops', 'BACKDROP', 'Sunny Park') }),
            G.stmt('motion_gotoxy', { X: G.num(-60), Y: G.num(-60) }),
            G.stmt('looks_sayforsecs', { MESSAGE: G.txt('Welcome to our story! Click me or press Space!'), SECS: G.num(2.2) }),
            G.stmt('looks_switchbackdropto', { BACKDROP: G.shadowMenu('looks_backdrops', 'BACKDROP', 'Starlight Castle') }),
            G.stmt('looks_sayforsecs', { MESSAGE: G.txt('Welcome to the Starlight Castle!'), SECS: G.num(2.2) })
        ]);
        const keyHat = G.stmt('event_whenkeypressed', {}, { KEY_OPTION: ['space', null] }, true, 36, 290);
        G.chain([
            keyHat,
            G.stmt('looks_nextbackdrop'),
            G.stmt('looks_sayforsecs', { MESSAGE: G.txt('Next scene!'), SECS: G.num(1.2) })
        ]);

        const projectJson = {
            targets: [stage.target, guide.target],
            monitors: [],
            extensions: [],
            extensionURLs: [],
            meta: { semver: '3.0.0', vm: '0.2.0', agent: 'MultiScratch Templates' }
        };

        const bytes = buildStoreZipBytes([
            { name: 'project.json', data: utf8Encode(JSON.stringify(projectJson)) },
            { name: parkAsset.md5ext, data: parkAsset.bytes },
            { name: nightAsset.md5ext, data: nightAsset.bytes },
            { name: catAsset.md5ext, data: catAsset.bytes }
        ]);

        return {
            id: 'interactive-story',
            title: 'Interactive Story Studio',
            category: 'Stories',
            author: 'MultiScratch Studio',
            controls: 'Press Green Flag or Spacebar to flip story scenes',
            description: 'Animated storytelling template with dialogue bubbles and multiple switchable vector scenes.',
            thumbnail: makeThumbDataUrl(
                'Interactive Story Studio',
                'Stories',
                '#1e1b4b',
                '#9966ff',
                '<circle cx="248" cy="74" r="18" fill="#fef08a"/><circle cx="110" cy="126" r="24" fill="#ffab19" stroke="#ffffff" stroke-width="2.5"/><rect x="148" y="84" width="96" height="34" rx="12" fill="#ffffff"/><text x="196" y="106" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" font-weight="800" fill="#575e75">Hello!</text>'
            ),
            bytes
        };
    }

    // --- 6. Color Trail & Dance Studio ---
    function createArtStudioTemplate() {
        const B = createBuilder();
        const canvasSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
          <rect width="480" height="360" fill="#ffffff"/>
          <rect x="10" y="10" width="460" height="340" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="3"/>
        </svg>`;
        const brushSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="54" height="54" viewBox="0 0 54 54">
          <polygon points="27,4 34,20 50,27 34,34 27,50 20,34 4,27 20,20" fill="#ff6680" stroke="#2d3345" stroke-width="2.5" stroke-linejoin="round"/>
          <circle cx="27" cy="27" r="7" fill="#ffffff"/>
        </svg>`;

        const canvasAsset = B.makeAsset('studio_canvas', canvasSvg, 240, 180);
        const brushAsset = B.makeAsset('kaleidoscope', brushSvg, 27, 27, 1);

        const stage = B.buildSprite({
            name: 'Stage',
            isStage: true,
            costumes: [canvasAsset.costume],
            layerOrder: 0
        });
        const brush = B.buildSprite({
            name: 'Kaleido Star',
            costumes: [brushAsset.costume],
            x: 0,
            y: 0,
            size: 110,
            layerOrder: 1
        });
        const K = brush.helpers;
        const hat = K.stmt('event_whenflagclicked', {}, {}, true, 36, 36);
        const loop = K.stmt('control_forever');
        K.wrapSubstack(loop, 'SUBSTACK', [
            K.stmt('motion_goto', { TO: K.shadowMenu('motion_goto_menu', 'TO', '_mouse_') }),
            K.stmt('motion_turnright', { DEGREES: K.num(6) }),
            K.stmt('looks_changeeffectby', { CHANGE: K.num(3) }, { EFFECT: ['COLOR', null] })
        ]);
        K.chain([hat, loop]);

        const upHat = K.stmt('event_whenkeypressed', {}, { KEY_OPTION: ['up arrow', null] }, true, 36, 260);
        K.chain([upHat, K.stmt('looks_changesizeby', { CHANGE: K.num(12) })]);

        const downHat = K.stmt('event_whenkeypressed', {}, { KEY_OPTION: ['down arrow', null] }, true, 240, 260);
        K.chain([downHat, K.stmt('looks_changesizeby', { CHANGE: K.num(-12) })]);

        const projectJson = {
            targets: [stage.target, brush.target],
            monitors: [],
            extensions: [],
            extensionURLs: [],
            meta: { semver: '3.0.0', vm: '0.2.0', agent: 'MultiScratch Templates' }
        };

        const bytes = buildStoreZipBytes([
            { name: 'project.json', data: utf8Encode(JSON.stringify(projectJson)) },
            { name: canvasAsset.md5ext, data: canvasAsset.bytes },
            { name: brushAsset.md5ext, data: brushAsset.bytes }
        ]);

        return {
            id: 'color-kaleido-studio',
            title: 'Color Kaleidoscope Art',
            category: 'Art',
            author: 'MultiScratch Studio',
            controls: 'Move mouse to swirl colors, Up / Down Arrows to resize',
            description: 'Interactive rainbow kaleidoscope spinner reacting smoothly to your pointer and keyboard size controls.',
            thumbnail: makeThumbDataUrl(
                'Color Kaleidoscope Art',
                'Art',
                '#ec4899',
                '#ffab19',
                '<polygon points="160,72 174,104 206,118 174,132 160,164 146,132 114,118 146,104" fill="#ffffff" opacity="0.92"/><circle cx="160" cy="118" r="14" fill="#855cd6"/>'
            ),
            bytes
        };
    }

    const BUILDERS = [
        createPlatformerTemplate,
        createSpaceDodgerTemplate,
        createClickerTemplate,
        createMazeTemplate,
        createStoryTemplate,
        createArtStudioTemplate
    ];

    const CACHE = new Map();

    function ensureBuilt(id) {
        if (!CACHE.has(id)) {
            for (const fn of BUILDERS) {
                const item = fn();
                CACHE.set(item.id, item);
            }
        }
        return CACHE.get(id) || null;
    }

    function list() {
        ensureBuilt('starter-platformer');
        return Array.from(CACHE.values()).map(t => ({
            id: t.id,
            title: t.title,
            category: t.category,
            author: t.author,
            controls: t.controls,
            description: t.description,
            thumbnail: t.thumbnail
        }));
    }

    function getById(id) {
        const item = ensureBuilt(id);
        if (!item) return null;
        return {
            id: item.id,
            title: item.title,
            category: item.category,
            author: item.author,
            controls: item.controls,
            description: item.description,
            thumbnail: item.thumbnail
        };
    }

    function buildSb3Bytes(id) {
        const item = ensureBuilt(id);
        if (!item) return null;
        return item.bytes;
    }

    function buildSb3Base64(id) {
        const item = ensureBuilt(id);
        if (!item) return null;
        if (!item._b64) {
            item._b64 = uint8ToBase64(item.bytes);
        }
        return item._b64;
    }

    return {
        list,
        getById,
        buildSb3Bytes,
        buildSb3Base64,
        _md5HexBytes: md5HexBytes
    };
}));
