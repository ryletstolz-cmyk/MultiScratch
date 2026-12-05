(function () {
    'use strict';

    const WORD_BOUNDARY_BAD_WORDS = [
        'fuck', 'fucker', 'fucking', 'fucked', 'fucks', 'motherfucker',
        'shit', 'shitty', 'shitting', 'bullshit', 'dipshit', 'shithead',
        'bitch', 'bitches', 'bitching', 'asshole', 'dumbass', 'jackass', 'badass',
        'ass', 'asses', 'bastard', 'cunt', 'dick', 'dicks', 'dickhead',
        'cock', 'cocks', 'cocksucker', 'pussy', 'whore', 'slut', 'skank',
        'nigger', 'nigga', 'niggers', 'faggot', 'fag', 'fags', 'dyke', 'tranny',
        'retard', 'retarded', 'retards', 'spastic',
        'porn', 'porno', 'pornography', 'hentai', 'nsfw', 'nude', 'nudes', 'naked',
        'boob', 'boobs', 'tits', 'titties', 'penis', 'vagina', 'dildo', 'vibrator',
        'orgasm', 'masturbate', 'blowjob', 'handjob', 'cum', 'jizz', 'horny', 'sexy', 'sexiest',
        'rape', 'raping', 'rapist', 'molest', 'pedophile', 'pedo',
        'kys', 'suicide', 'nazi', 'hitler', 'kkk', 'swastika',
        'meth', 'cocaine', 'heroin', 'crackhead', 'weed', 'marijuana',
        'crap', 'damn', 'hell', 'wtf', 'stfu', 'lmfao', 'gtfo', 'idiot', 'moron', 'loser', 'stupid'
    ];

    const UNAMBIGUOUS_JOINED_BAD_WORDS = [
        'fuck', 'shit', 'bitch', 'cunt', 'asshole', 'motherfucker', 'bullshit',
        'dipshit', 'dumbass', 'jackass', 'cocksucker', 'dickhead',
        'nigger', 'nigga', 'faggot', 'retard', 'whore', 'slut', 'bastard',
        'pornography', 'hentai', 'dildo', 'blowjob', 'handjob', 'masturbate',
        'pedophile', 'killyourself', 'suicide', 'nazi', 'swastika'
    ];

    const BAD_WORD_SET = new Set(WORD_BOUNDARY_BAD_WORDS);

    const SAFE_COMMENT_PHRASES = [
        'Great project!',
        'Love the art!',
        'So fun to play!',
        'Cool code!',
        'Awesome remix!'
    ];

    function applyLeetspeak(str) {
        return String(str || '')
            .toLowerCase()
            .replace(/0/g, 'o')
            .replace(/[1!|]/g, 'i')
            .replace(/3/g, 'e')
            .replace(/[4@]/g, 'a')
            .replace(/[5$]/g, 's')
            .replace(/7/g, 't')
            .replace(/8/g, 'b')
            .replace(/9/g, 'g');
    }

    function collapseRepeats(str) {
        return str.replace(/(.)\1{2,}/g, '$1$1').replace(/(.)\1+/g, (m, ch) => {
            return ['s', 'l', 'f', 'e', 'o', 'g', 't'].includes(ch) && m.length === 2 ? m : ch;
        });
    }

    function fail(reason, message) {
        return {
            ok: false,
            code: 'INAPPROPRIATE_CONTENT',
            reason,
            message
        };
    }

    function checkText(rawText, fieldLabel = 'Text') {
        const text = String(rawText || '').trim();
        if (!text) return { ok: true };

        if (/(https?:\/\/|www\.)\S+/i.test(text) || /\bdiscord\.gg\b/i.test(text)) {
            return fail('external_link', `That's inappropriate! Links cannot be shared in ${fieldLabel}.`);
        }
        if (/\b[a-z0-9][a-z0-9-]{1,}\.(com|net|org|io|gg|me|xyz|ly|co|tk|ru|info|biz)\b/i.test(text)) {
            return fail('external_link', `That's inappropriate! Website links cannot be shared in ${fieldLabel}.`);
        }
        if (/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i.test(text)) {
            return fail('personal_info', `That's inappropriate! Never share email addresses or personal info in ${fieldLabel}.`);
        }

        const phoneMatches = text.match(/(?:\+?\d[\d\s().-]{6,}\d)/g) || [];
        for (const pm of phoneMatches) {
            const digits = pm.replace(/\D/g, '');
            const hasSep = /[\s().+-]/.test(pm);
            if ((digits.length >= 10 && digits.length <= 15) || (hasSep && digits.length >= 7 && digits.length <= 15)) {
                return fail('personal_info', `That's inappropriate! Phone numbers and personal info are not allowed in ${fieldLabel}.`);
            }
        }
        if (/\b(add me on|dm me on|message me on|follow me on|text me at)\s+(snapchat|snap|instagram|insta|ig|tiktok|discord|whatsapp|telegram|kik|skype)\b/i.test(text)
            || /\b(my address is|home address|i live at|social security|credit card)\b/i.test(text)) {
            return fail('personal_info', `That's inappropriate! Never share personal info or off-site contacts in ${fieldLabel}.`);
        }

        const lower = text.toLowerCase();
        const leet = applyLeetspeak(lower);
        for (const phrase of ['hang yourself', 'cut yourself', 'kill yourself']) {
            if (lower.includes(phrase) || leet.includes(phrase)) {
                return fail('profanity', `That's inappropriate! Keep ${fieldLabel} friendly and Scratch-safe.`);
            }
        }

        const tokens = new Set();
        for (const tok of lower.split(/[^a-z0-9]+/).concat(leet.split(/[^a-z0-9]+/))) {
            if (!tok) continue;
            tokens.add(tok);
            tokens.add(collapseRepeats(tok));
        }
        for (const chunk of lower.split(/\s+/)) {
            const sr = chunk.replace(/[^a-z]/g, '');
            const sl = applyLeetspeak(chunk).replace(/[^a-z]/g, '');
            if (sr) {
                tokens.add(sr);
                tokens.add(collapseRepeats(sr));
            }
            if (sl) {
                tokens.add(sl);
                tokens.add(collapseRepeats(sl));
            }
        }

        for (const tok of tokens) {
            if (BAD_WORD_SET.has(tok)) {
                return fail('profanity', `Hmm... that's inappropriate! Please keep ${fieldLabel} friendly and safe.`);
            }
        }

        const joinedRaw = lower.replace(/[^a-z]/g, '');
        const joinedLeet = leet.replace(/[^a-z]/g, '');
        const joinedCol = collapseRepeats(joinedLeet);
        for (const bad of UNAMBIGUOUS_JOINED_BAD_WORDS) {
            if (joinedRaw.includes(bad) || joinedLeet.includes(bad) || joinedCol.includes(bad)) {
                return fail('profanity', `Hmm... that's inappropriate! Please keep ${fieldLabel} friendly and safe.`);
            }
        }

        return { ok: true };
    }

    function checkFields(pairs) {
        for (const [value, label] of pairs || []) {
            const res = checkText(value, label);
            if (!res.ok) return res;
        }
        return { ok: true };
    }

    function renderWordBox(boxEl, res, fallbackSafeHint = null) {
        if (!boxEl) return;
        boxEl.innerHTML = '';
        if (!res || res.ok) {
            if (fallbackSafeHint) {
                boxEl.className = 'ms-safety-box safe';
                const icon = document.createElement('span');
                icon.className = 'ms-safety-icon';
                icon.textContent = '\uD83D\uDEE1\uFE0F';
                const txt = document.createElement('span');
                txt.textContent = fallbackSafeHint;
                boxEl.appendChild(icon);
                boxEl.appendChild(txt);
                boxEl.classList.remove('hidden');
            } else {
                boxEl.className = 'ms-safety-box hidden';
            }
            return;
        }
        boxEl.className = 'ms-safety-box warning';
        const icon = document.createElement('span');
        icon.className = 'ms-safety-icon';
        icon.textContent = '\u26A0\uFE0F';
        const txt = document.createElement('span');
        txt.textContent = String(res.message || "Hmm... that's inappropriate!");
        boxEl.appendChild(icon);
        boxEl.appendChild(txt);
        boxEl.classList.remove('hidden');
    }

    function attachInputGuard(inputEl, boxEl, fieldLabel, defaultHint = null) {
        if (!inputEl) return;
        const evaluate = () => {
            const res = checkText(inputEl.value, fieldLabel);
            inputEl.classList.toggle('ms-input-unsafe', !res.ok);
            renderWordBox(boxEl, res, defaultHint);
            return res;
        };
        inputEl.addEventListener('input', evaluate);
        if (defaultHint && boxEl) {
            renderWordBox(boxEl, { ok: true }, defaultHint);
        }
        return evaluate;
    }

    function mountSafeChips(containerEl, inputEl, onPick) {
        if (!containerEl || !inputEl) return;
        containerEl.innerHTML = '';
        for (const phrase of SAFE_COMMENT_PHRASES) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ms-safe-chip';
            btn.textContent = phrase;
            btn.addEventListener('click', () => {
                inputEl.value = phrase;
                inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                inputEl.focus();
                if (typeof onPick === 'function') onPick(phrase);
            });
            containerEl.appendChild(btn);
        }
    }

    window.MultiScratchSafety = {
        SAFE_COMMENT_PHRASES,
        checkText,
        checkFields,
        renderWordBox,
        attachInputGuard,
        mountSafeChips
    };
})();
