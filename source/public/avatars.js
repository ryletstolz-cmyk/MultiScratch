(function () {
    'use strict';

    const wrapSvg = body => `<svg viewBox="0 0 64 64" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;

    const PRESET_AVATARS = [
        {
            id: 'preset:cat',
            label: 'Tabby Cat',
            bg: '#ff9f1c',
            svg: wrapSvg(
                '<path d="M16 25 L13 10 L26 19 C30 17.8 34 17.8 38 19 L51 10 L48 25 C51 29.5 52 34.5 51 39.5 C49.5 47.5 42 53 32 53 C22 53 14.5 47.5 13 39.5 C12 34.5 13 29.5 16 25 Z" fill="#ffffff" stroke="#2d3345" stroke-width="2.6" stroke-linejoin="round"/>'
                + '<polygon points="18,22 16,14 23,19" fill="#fed7aa"/><polygon points="46,22 48,14 41,19" fill="#fed7aa"/>'
                + '<ellipse cx="25" cy="34" rx="2.7" ry="3.8" fill="#1e293b"/><ellipse cx="39" cy="34" rx="2.7" ry="3.8" fill="#1e293b"/>'
                + '<circle cx="26" cy="32.6" r="1" fill="#ffffff"/><circle cx="40" cy="32.6" r="1" fill="#ffffff"/>'
                + '<polygon points="32,41 28.5,37.5 35.5,37.5" fill="#ff8c1a"/>'
                + '<path d="M25 43.5 C28.5 47 35.5 47 39 43.5" stroke="#2d3345" stroke-width="2.3" stroke-linecap="round"/>'
            )
        },
        {
            id: 'preset:fox',
            label: 'Red Fox',
            bg: '#ea580c',
            svg: wrapSvg(
                '<polygon points="14,28 11,10 27,20" fill="#fff7ed" stroke="#2d3345" stroke-width="2.4" stroke-linejoin="round"/>'
                + '<polygon points="50,28 53,10 37,20" fill="#fff7ed" stroke="#2d3345" stroke-width="2.4" stroke-linejoin="round"/>'
                + '<path d="M14 28 C14 20 50 20 50 28 L52 38 C50 47 41 53 32 53 C23 53 14 47 12 38 Z" fill="#fb923c" stroke="#2d3345" stroke-width="2.5"/>'
                + '<path d="M13 38 C20 35 28 39 32 52 C36 39 44 35 51 38 C48 47 40 53 32 53 C24 53 16 47 13 38 Z" fill="#ffffff"/>'
                + '<circle cx="24" cy="34" r="2.8" fill="#1e293b"/><circle cx="40" cy="34" r="2.8" fill="#1e293b"/>'
                + '<circle cx="32" cy="43" r="3" fill="#1e293b"/>'
            )
        },
        {
            id: 'preset:robot',
            label: 'Bot-9',
            bg: '#3b82f6',
            svg: wrapSvg(
                '<line x1="32" y1="8" x2="32" y2="16" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>'
                + '<circle cx="32" cy="8" r="3.5" fill="#facc15" stroke="#1e293b" stroke-width="1.8"/>'
                + '<rect x="14" y="16" width="36" height="34" rx="10" fill="#e2e8f0" stroke="#1e293b" stroke-width="2.6"/>'
                + '<rect x="19" y="24" width="26" height="12" rx="6" fill="#0f172a"/>'
                + '<circle cx="26" cy="30" r="3" fill="#38bdf8"/><circle cx="38" cy="30" r="3" fill="#38bdf8"/>'
                + '<rect x="22" y="41" width="20" height="4" rx="2" fill="#475569"/>'
            )
        },
        {
            id: 'preset:astro',
            label: 'Astronaut',
            bg: '#4f46e5',
            svg: wrapSvg(
                '<circle cx="32" cy="33" r="21" fill="#ffffff" stroke="#1e293b" stroke-width="2.6"/>'
                + '<rect x="17" y="21" width="30" height="21" rx="10.5" fill="#0f172a" stroke="#60a5fa" stroke-width="2"/>'
                + '<path d="M22 26 C26 23 32 23 36 25" stroke="#93c5fd" stroke-width="2.5" stroke-linecap="round"/>'
                + '<circle cx="27" cy="33" r="2.2" fill="#ffffff"/><circle cx="37" cy="33" r="2.2" fill="#ffffff"/>'
                + '<rect x="10" y="29" width="5" height="9" rx="2.5" fill="#cbd5e1"/><rect x="49" y="29" width="5" height="9" rx="2.5" fill="#cbd5e1"/>'
            )
        },
        {
            id: 'preset:ninja',
            label: 'Shadow',
            bg: '#334155',
            svg: wrapSvg(
                '<circle cx="32" cy="33" r="20" fill="#0f172a" stroke="#94a3b8" stroke-width="2"/>'
                + '<rect x="15" y="25" width="34" height="12" rx="6" fill="#fde68a"/>'
                + '<circle cx="25" cy="31" r="2.8" fill="#0f172a"/><circle cx="39" cy="31" r="2.8" fill="#0f172a"/>'
                + '<path d="M13 21 L51 21" stroke="#ef4444" stroke-width="4" stroke-linecap="round"/>'
                + '<path d="M46 21 L55 15 L52 24 Z" fill="#ef4444"/>'
            )
        },
        {
            id: 'preset:wizard',
            label: 'Mage',
            bg: '#7c3aed',
            svg: wrapSvg(
                '<circle cx="32" cy="40" r="14" fill="#fde68a" stroke="#1e293b" stroke-width="2.2"/>'
                + '<polygon points="32,7 16,32 48,32" fill="#4c1d95" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>'
                + '<ellipse cx="32" cy="32" rx="22" ry="4.5" fill="#5b21b6" stroke="#ffffff" stroke-width="2"/>'
                + '<polygon points="32,16 34,21 39,21 35,24 36,29 32,26 28,29 29,24 25,21 30,21" fill="#facc15"/>'
                + '<circle cx="27" cy="40" r="2.2" fill="#1e293b"/><circle cx="37" cy="40" r="2.2" fill="#1e293b"/>'
            )
        },
        {
            id: 'preset:dino',
            label: 'Rex',
            bg: '#10b981',
            svg: wrapSvg(
                '<polygon points="18,16 25,11 27,20" fill="#facc15"/><polygon points="27,14 35,9 36,19" fill="#facc15"/>'
                + '<path d="M16 30 C16 19 32 15 44 21 L52 25 C55 29 53 35 47 36 L40 36 L40 49 L18 49 C15 44 15 36 16 30 Z" fill="#34d399" stroke="#064e3b" stroke-width="2.5" stroke-linejoin="round"/>'
                + '<circle cx="37" cy="26" r="2.8" fill="#064e3b"/><circle cx="48" cy="29" r="1.5" fill="#064e3b"/>'
                + '<path d="M35 36 L38 40 L41 36 L44 40 L47 36" fill="#ffffff" stroke="#064e3b" stroke-width="1.4"/>'
            )
        },
        {
            id: 'preset:alien',
            label: 'Zorp',
            bg: '#0d9488',
            svg: wrapSvg(
                '<line x1="23" y1="10" x2="27" y2="19" stroke="#a7f3d0" stroke-width="2.6" stroke-linecap="round"/>'
                + '<line x1="41" y1="10" x2="37" y2="19" stroke="#a7f3d0" stroke-width="2.6" stroke-linecap="round"/>'
                + '<circle cx="23" cy="10" r="3" fill="#fde047"/><circle cx="41" cy="10" r="3" fill="#fde047"/>'
                + '<path d="M14 31 C14 19 50 19 50 31 C50 44 40 53 32 53 C24 53 14 44 14 31 Z" fill="#5eead4" stroke="#0f172a" stroke-width="2.4"/>'
                + '<ellipse cx="24" cy="33" rx="4.5" ry="6.2" transform="rotate(-14 24 33)" fill="#0f172a"/>'
                + '<ellipse cx="40" cy="33" rx="4.5" ry="6.2" transform="rotate(14 40 33)" fill="#0f172a"/>'
                + '<circle cx="25" cy="31" r="1.4" fill="#ffffff"/><circle cx="39" cy="31" r="1.4" fill="#ffffff"/>'
                + '<path d="M27 44 Q32 48 37 44" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/>'
            )
        },
        {
            id: 'preset:penguin',
            label: 'Chilly',
            bg: '#0284c7',
            svg: wrapSvg(
                '<circle cx="32" cy="34" r="20" fill="#1e293b" stroke="#ffffff" stroke-width="2.2"/>'
                + '<path d="M18 35 C18 24 46 24 46 35 C46 47 40 53 32 53 C24 53 18 47 18 35 Z" fill="#ffffff"/>'
                + '<circle cx="25" cy="32" r="2.6" fill="#0f172a"/><circle cx="39" cy="32" r="2.6" fill="#0f172a"/>'
                + '<polygon points="32,42 26,35 38,35" fill="#f97316" stroke="#1e293b" stroke-width="1.5" stroke-linejoin="round"/>'
            )
        },
        {
            id: 'preset:dragon',
            label: 'Blaze',
            bg: '#dc2626',
            svg: wrapSvg(
                '<polygon points="19,20 13,9 26,16" fill="#fde047" stroke="#1e293b" stroke-width="2"/>'
                + '<polygon points="45,20 51,9 38,16" fill="#fde047" stroke="#1e293b" stroke-width="2"/>'
                + '<path d="M16 32 C16 20 48 20 48 32 C48 44 41 52 32 52 C23 52 16 44 16 32 Z" fill="#f87171" stroke="#1e293b" stroke-width="2.5"/>'
                + '<ellipse cx="25" cy="31" rx="3" ry="4" fill="#fef08a"/><ellipse cx="39" cy="31" rx="3" ry="4" fill="#fef08a"/>'
                + '<circle cx="25" cy="31" r="1.5" fill="#1e293b"/><circle cx="39" cy="31" r="1.5" fill="#1e293b"/>'
                + '<path d="M24 42 Q32 47 40 42" stroke="#1e293b" stroke-width="2.3" stroke-linecap="round"/>'
            )
        },
        {
            id: 'preset:bear',
            label: 'Grizzly',
            bg: '#a16207',
            svg: wrapSvg(
                '<circle cx="17" cy="19" r="7" fill="#d97706" stroke="#1e293b" stroke-width="2.4"/>'
                + '<circle cx="47" cy="19" r="7" fill="#d97706" stroke="#1e293b" stroke-width="2.4"/>'
                + '<circle cx="32" cy="35" r="19" fill="#d97706" stroke="#1e293b" stroke-width="2.5"/>'
                + '<ellipse cx="32" cy="40" rx="9" ry="7" fill="#fef3c7"/>'
                + '<circle cx="24" cy="31" r="2.6" fill="#1e293b"/><circle cx="40" cy="31" r="2.6" fill="#1e293b"/>'
                + '<polygon points="32,40 28,36 36,36" fill="#1e293b"/>'
            )
        },
        {
            id: 'preset:frog',
            label: 'Hopper',
            bg: '#16a34a',
            svg: wrapSvg(
                '<circle cx="21" cy="21" r="8" fill="#4ade80" stroke="#064e3b" stroke-width="2.4"/>'
                + '<circle cx="43" cy="21" r="8" fill="#4ade80" stroke="#064e3b" stroke-width="2.4"/>'
                + '<ellipse cx="32" cy="37" rx="20" ry="15" fill="#4ade80" stroke="#064e3b" stroke-width="2.5"/>'
                + '<circle cx="21" cy="21" r="4" fill="#ffffff"/><circle cx="43" cy="21" r="4" fill="#ffffff"/>'
                + '<circle cx="22" cy="21" r="2" fill="#0f172a"/><circle cx="42" cy="21" r="2" fill="#0f172a"/>'
                + '<path d="M21 39 Q32 47 43 39" stroke="#064e3b" stroke-width="2.5" stroke-linecap="round"/>'
            )
        },
        {
            id: 'preset:ghost',
            label: 'Boo',
            bg: '#475569',
            svg: wrapSvg(
                '<path d="M16 32 C16 19 23 13 32 13 C41 13 48 19 48 32 L48 51 L41 46 L35 51 L32 47 L29 51 L23 46 L16 51 Z" fill="#ffffff" stroke="#1e293b" stroke-width="2.4" stroke-linejoin="round"/>'
                + '<circle cx="25.5" cy="29" r="3" fill="#1e293b"/><circle cx="38.5" cy="29" r="3" fill="#1e293b"/>'
                + '<ellipse cx="32" cy="37" rx="4" ry="3" fill="#f43f5e"/>'
            )
        },
        {
            id: 'preset:unicorn',
            label: 'Spark',
            bg: '#db2777',
            svg: wrapSvg(
                '<polygon points="32,7 27,22 37,22" fill="#facc15" stroke="#1e293b" stroke-width="2"/>'
                + '<circle cx="32" cy="36" r="17" fill="#ffffff" stroke="#1e293b" stroke-width="2.4"/>'
                + '<path d="M17 27 C21 20 33 19 41 24" stroke="#ec4899" stroke-width="5" stroke-linecap="round"/>'
                + '<circle cx="26" cy="34" r="2.5" fill="#1e293b"/><circle cx="38" cy="34" r="2.5" fill="#1e293b"/>'
                + '<ellipse cx="32" cy="43" rx="7" ry="4.5" fill="#fbcfe8"/>'
            )
        },
        {
            id: 'preset:owl',
            label: 'Hoot',
            bg: '#6d28d9',
            svg: wrapSvg(
                '<polygon points="17,22 14,12 25,18" fill="#c4b5fd"/><polygon points="47,22 50,12 39,18" fill="#c4b5fd"/>'
                + '<circle cx="32" cy="35" r="19" fill="#8b5cf6" stroke="#1e293b" stroke-width="2.4"/>'
                + '<circle cx="24" cy="32" r="7.5" fill="#ffffff" stroke="#1e293b" stroke-width="2"/><circle cx="40" cy="32" r="7.5" fill="#ffffff" stroke="#1e293b" stroke-width="2"/>'
                + '<circle cx="24" cy="32" r="3.2" fill="#0f172a"/><circle cx="40" cy="32" r="3.2" fill="#0f172a"/>'
                + '<polygon points="32,42 28,36 36,36" fill="#facc15"/>'
            )
        },
        {
            id: 'preset:star',
            label: 'Nova',
            bg: '#eab308',
            svg: wrapSvg(
                '<polygon points="32,8 39,23 55,25 43,36 46,52 32,44 18,52 21,36 9,25 25,23" fill="#fef08a" stroke="#1e293b" stroke-width="2.4" stroke-linejoin="round"/>'
                + '<circle cx="27" cy="31" r="2.3" fill="#1e293b"/><circle cx="37" cy="31" r="2.3" fill="#1e293b"/>'
                + '<path d="M28 38 Q32 42 36 38" stroke="#1e293b" stroke-width="2" stroke-linecap="round"/>'
            )
        }
    ];

    const TEAM_ICONS = [
        {
            id: 'team:rocket',
            label: 'Rocket',
            bg: 'linear-gradient(135deg,#3b82f6,#8b5cf6)',
            svg: wrapSvg(
                '<path d="M32 10 C42 18 44 31 39 42 L25 42 C20 31 22 18 32 10 Z" fill="#ffffff" stroke="#1e293b" stroke-width="2.2" stroke-linejoin="round"/>'
                + '<polygon points="24,33 15,43 24,42" fill="#ff8c1a"/><polygon points="40,33 49,43 40,42" fill="#ff8c1a"/>'
                + '<circle cx="32" cy="26" r="4.5" fill="#4d97ff" stroke="#1e293b" stroke-width="1.8"/>'
                + '<polygon points="28,44 32,54 36,44" fill="#facc15"/>'
            )
        },
        {
            id: 'team:gamepad',
            label: 'Arcade',
            bg: 'linear-gradient(135deg,#ec4899,#f97316)',
            svg: wrapSvg(
                '<rect x="11" y="21" width="42" height="22" rx="11" fill="#ffffff" stroke="#1e293b" stroke-width="2.2"/>'
                + '<path d="M22 27 V37 M17 32 H27" stroke="#334155" stroke-width="3" stroke-linecap="round"/>'
                + '<circle cx="40" cy="29" r="2.8" fill="#4d97ff"/><circle cx="45" cy="34" r="2.8" fill="#ff8c1a"/>'
            )
        },
        {
            id: 'team:bolt',
            label: 'Volt',
            bg: 'linear-gradient(135deg,#eab308,#f97316)',
            svg: wrapSvg('<polygon points="36,10 18,35 30,35 27,54 46,28 34,28" fill="#ffffff" stroke="#1e293b" stroke-width="2.2" stroke-linejoin="round"/>')
        },
        {
            id: 'team:crown',
            label: 'Royal',
            bg: 'linear-gradient(135deg,#f59e0b,#ef4444)',
            svg: wrapSvg(
                '<polygon points="12,44 12,22 24,32 32,16 40,32 52,22 52,44" fill="#fef08a" stroke="#1e293b" stroke-width="2.4" stroke-linejoin="round"/>'
                + '<rect x="12" y="44" width="40" height="6" rx="2" fill="#ffffff" stroke="#1e293b" stroke-width="2"/>'
            )
        },
        {
            id: 'team:planet',
            label: 'Orbit',
            bg: 'linear-gradient(135deg,#06b6d4,#3b82f6)',
            svg: wrapSvg(
                '<circle cx="32" cy="32" r="14" fill="#ffffff" stroke="#1e293b" stroke-width="2.2"/>'
                + '<ellipse cx="32" cy="32" rx="24" ry="7" transform="rotate(-22 32 32)" stroke="#fde047" stroke-width="3.2" fill="none"/>'
            )
        },
        {
            id: 'team:flame',
            label: 'Ember',
            bg: 'linear-gradient(135deg,#ef4444,#f97316)',
            svg: wrapSvg(
                '<path d="M33 11 C42 20 48 28 45 39 C43 47 37 52 31 52 C22 52 17 44 19 35 C20 30 24 27 25 22 C28 25 29 28 31 28 C29 22 31 16 33 11 Z" fill="#fef08a" stroke="#1e293b" stroke-width="2.2" stroke-linejoin="round"/>'
                + '<path d="M32 31 C36 35 37 42 32 46 C27 42 28 35 32 31 Z" fill="#ffffff"/>'
            )
        },
        {
            id: 'team:palette',
            label: 'Studio',
            bg: 'linear-gradient(135deg,#ec4899,#8b5cf6)',
            svg: wrapSvg(
                '<path d="M32 14 C44 14 52 22 52 33 C52 39 47 41 43 41 C40 41 39 44 41 47 C42 49 38 52 32 52 C20 52 12 43 12 33 C12 22 20 14 32 14 Z" fill="#ffffff" stroke="#1e293b" stroke-width="2.2"/>'
                + '<circle cx="24" cy="26" r="3" fill="#ef4444"/><circle cx="34" cy="22" r="3" fill="#facc15"/><circle cx="43" cy="28" r="3" fill="#4d97ff"/><circle cx="22" cy="36" r="3" fill="#0fbd8c"/>'
            )
        },
        {
            id: 'team:code',
            label: 'Logic',
            bg: 'linear-gradient(135deg,#10b981,#0ea5e9)',
            svg: wrapSvg(
                '<path d="M24 22 L13 32 L24 42" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'
                + '<path d="M40 22 L51 32 L40 42" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'
                + '<line x1="35" y1="19" x2="29" y2="45" stroke="#fde047" stroke-width="3.6" stroke-linecap="round"/>'
            )
        },
        {
            id: 'team:shield',
            label: 'Guild',
            bg: 'linear-gradient(135deg,#4f46e5,#0ea5e9)',
            svg: wrapSvg(
                '<path d="M32 11 L49 18 V32 C49 43 41 50 32 54 C23 50 15 43 15 32 V18 Z" fill="#ffffff" stroke="#1e293b" stroke-width="2.2" stroke-linejoin="round"/>'
                + '<polygon points="32,20 35,28 43,28 37,33 39,41 32,36 25,41 27,33 21,28 29,28" fill="#855cd6"/>'
            )
        },
        {
            id: 'team:music',
            label: 'Synth',
            bg: 'linear-gradient(135deg,#a855f7,#ec4899)',
            svg: wrapSvg(
                '<path d="M26 43 V18 L47 14 V39" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'
                + '<circle cx="21" cy="44" r="6" fill="#ffffff"/><circle cx="42" cy="40" r="6" fill="#ffffff"/>'
            )
        },
        {
            id: 'team:prism',
            label: 'Prism',
            bg: 'linear-gradient(135deg,#14b8a6,#6366f1)',
            svg: wrapSvg(
                '<polygon points="32,10 51,26 44,50 20,50 13,26" fill="#ffffff" stroke="#1e293b" stroke-width="2.2" stroke-linejoin="round"/>'
                + '<polygon points="32,10 51,26 32,33" fill="#bae6fd"/><polygon points="32,10 13,26 32,33" fill="#e0e7ff"/>'
            )
        },
        {
            id: 'team:leaf',
            label: 'Sprout',
            bg: 'linear-gradient(135deg,#22c55e,#10b981)',
            svg: wrapSvg(
                '<path d="M16 47 C16 25 32 14 50 14 C50 34 38 48 16 47 Z" fill="#ffffff" stroke="#064e3b" stroke-width="2.2" stroke-linejoin="round"/>'
                + '<path d="M16 47 C26 37 35 28 44 20" stroke="#16a34a" stroke-width="2.8" stroke-linecap="round"/>'
            )
        }
    ];

    const JAM_ICONS = [
        {
            id: 'jam:trophy',
            legacy: '🏆',
            label: 'Trophy',
            bg: 'linear-gradient(135deg,#f59e0b,#ff8c1a)',
            svg: wrapSvg(
                '<path d="M21 15 H43 V28 C43 35 38 40 32 40 C26 40 21 35 21 28 Z" fill="#fef08a" stroke="#1e293b" stroke-width="2.2"/>'
                + '<path d="M21 19 H14 C14 27 17 30 21 30" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>'
                + '<path d="M43 19 H50 C50 27 47 30 43 30" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>'
                + '<rect x="29" y="40" width="6" height="8" fill="#fde047"/><rect x="21" y="47" width="22" height="5" rx="2" fill="#ffffff" stroke="#1e293b" stroke-width="1.8"/>'
            )
        },
        { id: 'jam:gamepad', legacy: '🎮', label: 'Arcade', bg: TEAM_ICONS[1].bg, svg: TEAM_ICONS[1].svg },
        { id: 'jam:rocket', legacy: '🚀', label: 'Rocket', bg: TEAM_ICONS[0].bg, svg: TEAM_ICONS[0].svg },
        { id: 'jam:bolt', legacy: '⚡', label: 'Volt', bg: TEAM_ICONS[2].bg, svg: TEAM_ICONS[2].svg },
        { id: 'jam:star', legacy: '🌟', label: 'Star', bg: 'linear-gradient(135deg,#855cd6,#4d97ff)', svg: PRESET_AVATARS[15].svg },
        { id: 'jam:palette', legacy: '🎨', label: 'Art', bg: TEAM_ICONS[6].bg, svg: TEAM_ICONS[6].svg },
        { id: 'jam:dragon', legacy: '🐉', label: 'Dragon', bg: 'linear-gradient(135deg,#ef4444,#b91c1c)', svg: PRESET_AVATARS[9].svg }
    ];

    const AVATAR_MAP = new Map(PRESET_AVATARS.map(a => [a.id, a]));
    const TEAM_MAP = new Map(TEAM_ICONS.map(t => [t.id, t]));
    const JAM_MAP = new Map();
    for (const j of JAM_ICONS) {
        JAM_MAP.set(j.id, j);
        if (j.legacy) JAM_MAP.set(j.legacy, j);
    }

    function esc(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function isDataUrl(val) {
        return typeof val === 'string' && /^data:image\/(png|jpeg|webp|svg\+xml);base64,/i.test(val.trim());
    }

    function renderAvatarHtml(avatar, displayName = 'User', fallbackColor = '#4f8cff', sizeClass = 'ms-av-md') {
        const clean = typeof avatar === 'string' ? avatar.trim() : '';
        if (isDataUrl(clean)) {
            return `<span class="ms-avatar ${sizeClass}" title="${esc(displayName)}"><img src="${esc(clean)}" alt="${esc(displayName)}" /></span>`;
        }
        const preset = AVATAR_MAP.get(clean);
        if (preset) {
            return `<span class="ms-avatar ${sizeClass}" style="background:${preset.bg}" title="${esc(displayName)}">${preset.svg}</span>`;
        }
        const initials = String(displayName || '?').trim().slice(0, 2).toUpperCase();
        return `<span class="ms-avatar ${sizeClass}" style="background:${esc(fallbackColor || '#4f8cff')}" title="${esc(displayName)}">${esc(initials)}</span>`;
    }

    function renderTeamIconHtml(icon, teamName = 'Team', sizeClass = 'ms-team-md') {
        const clean = typeof icon === 'string' ? icon.trim() : '';
        if (isDataUrl(clean)) {
            return `<span class="ms-team-icon ${sizeClass}" title="${esc(teamName)}"><img src="${esc(clean)}" alt="${esc(teamName)}" /></span>`;
        }
        const preset = TEAM_MAP.get(clean) || TEAM_ICONS[0];
        return `<span class="ms-team-icon ${sizeClass}" style="background:${preset.bg}" title="${esc(teamName)}">${preset.svg}</span>`;
    }

    function renderJamIconHtml(icon, sizeClass = 'ms-team-md') {
        const clean = typeof icon === 'string' ? icon.trim() : '';
        if (isDataUrl(clean)) {
            return `<span class="ms-team-icon ${sizeClass}"><img src="${esc(clean)}" alt="Game Jam" /></span>`;
        }
        const preset = JAM_MAP.get(clean) || JAM_ICONS[0];
        return `<span class="ms-team-icon ${sizeClass}" style="background:${preset.bg}" title="${esc(preset.label)}">${preset.svg}</span>`;
    }

    function resizeImageFileToDataUrl(file, maxDim = 128, quality = 0.84) {
        return new Promise((resolve, reject) => {
            if (!file || !file.type || !file.type.startsWith('image/')) {
                reject(new Error('Please choose a valid image file (PNG, JPG, WebP, or SVG).'));
                return;
            }
            const reader = new FileReader();
            reader.onerror = () => reject(new Error('Could not read image file.'));
            reader.onload = () => {
                const img = new Image();
                img.onerror = () => reject(new Error('Invalid image format.'));
                img.onload = () => {
                    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
                    const w = Math.max(1, Math.round((img.width || maxDim) * scale));
                    const h = Math.max(1, Math.round((img.height || maxDim) * scale));
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    ctx.clearRect(0, 0, w, h);
                    ctx.drawImage(img, 0, 0, w, h);
                    const out = canvas.toDataURL('image/webp', quality);
                    if (out.startsWith('data:image/webp')) {
                        resolve(out);
                    } else {
                        resolve(canvas.toDataURL('image/png'));
                    }
                };
                img.src = reader.result;
            };
            reader.readAsDataURL(file);
        });
    }

    function generateProjectThumbDataUrl(title = 'MultiScratch Project', category = 'Games') {
        const palettes = {
            Games: ['#4f46e5', '#ec4899'],
            Animations: ['#0ea5e9', '#8b5cf6'],
            Art: ['#ec4899', '#f59e0b'],
            Music: ['#10b981', '#06b6d4'],
            Stories: ['#f97316', '#eab308'],
            Experiments: ['#6366f1', '#14b8a6']
        };
        const [c1, c2] = palettes[category] || palettes.Games;
        const safeTitle = esc(String(title || 'Project').slice(0, 26));
        const safeCat = esc(String(category || 'Games'));
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="320" height="240" fill="url(#g)"/><circle cx="270" cy="46" r="64" fill="rgba(255,255,255,0.14)"/><circle cx="46" cy="200" r="54" fill="rgba(255,255,255,0.12)"/><rect x="20" y="20" width="96" height="24" rx="12" fill="rgba(15,23,42,0.45)"/><text x="68" y="36" text-anchor="middle" fill="#ffffff" font-family="system-ui,sans-serif" font-size="11" font-weight="700">${safeCat}</text><text x="160" y="132" text-anchor="middle" fill="#ffffff" font-family="system-ui,sans-serif" font-size="20" font-weight="800">${safeTitle}</text></svg>`;
        return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
    }

    window.MultiScratchAvatars = {
        PRESET_AVATARS,
        TEAM_ICONS,
        JAM_ICONS,
        renderAvatarHtml,
        renderTeamIconHtml,
        renderJamIconHtml,
        resizeImageFileToDataUrl,
        generateProjectThumbDataUrl
    };
})();
