import { StoreError } from './store.js';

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
    'kys', 'suicide', 'hang yourself', 'cut yourself', 'kill yourself',
    'nazi', 'hitler', 'kkk', 'swastika',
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

function makeInappropriateResult(reason, detail) {
    return {
        ok: false,
        code: 'INAPPROPRIATE_CONTENT',
        reason,
        message: detail || "That looks inappropriate! Please keep all text friendly and safe — no bad words, personal info, or external links."
    };
}

export function checkSafetyText(rawText, fieldLabel = 'Text') {
    const text = String(rawText || '').trim();
    if (!text) return { ok: true };

    // 1. External URLs / links / social invites (Scratch guideline)
    if (/(https?:\/\/|www\.)\S+/i.test(text) || /\bdiscord\.gg\b/i.test(text)) {
        return makeInappropriateResult(
            'external_link',
            `That looks inappropriate! External links are not allowed in ${fieldLabel}.`
        );
    }
    if (/\b[a-z0-9][a-z0-9-]{1,}\.(com|net|org|io|gg|me|xyz|ly|co|tk|ru|info|biz)\b/i.test(text)) {
        return makeInappropriateResult(
            'external_link',
            `That looks inappropriate! Website links cannot be shared in ${fieldLabel}.`
        );
    }

    // 2. Personal Information / PII / Off-site contact sharing
    if (/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i.test(text)) {
        return makeInappropriateResult(
            'personal_info',
            `That looks inappropriate! Never share email addresses or personal info in ${fieldLabel}.`
        );
    }
    const phoneMatches = text.match(/(?:\+?\d[\d\s().-]{6,}\d)/g) || [];
    for (const pm of phoneMatches) {
        const digits = pm.replace(/\D/g, '');
        const hasSep = /[\s().+-]/.test(pm);
        if ((digits.length >= 10 && digits.length <= 15) || (hasSep && digits.length >= 7 && digits.length <= 15)) {
            return makeInappropriateResult(
                'personal_info',
                `That looks inappropriate! Phone numbers and personal info cannot be shared in ${fieldLabel}.`
            );
        }
    }
    if (/\b(add me on|dm me on|message me on|follow me on|text me at)\s+(snapchat|snap|instagram|insta|ig|tiktok|discord|whatsapp|telegram|kik|skype)\b/i.test(text)
        || /\b(my address is|home address|i live at|social security|credit card)\b/i.test(text)) {
        return makeInappropriateResult(
            'personal_info',
            `That looks inappropriate! Never share personal info or social accounts in ${fieldLabel}.`
        );
    }

    // 3. Profanity, slurs, harassment, explicit/unsafe language (normalized + leetspeak)
    const lower = text.toLowerCase();
    const leet = applyLeetspeak(lower);

    for (const phrase of ['hang yourself', 'cut yourself', 'kill yourself']) {
        if (lower.includes(phrase) || leet.includes(phrase)) {
            return makeInappropriateResult(
                'profanity',
                `That looks inappropriate! Keep ${fieldLabel} friendly and Scratch-safe.`
            );
        }
    }

    const rawTokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
    const leetTokens = leet.split(/[^a-z0-9]+/).filter(Boolean);
    const allTokens = new Set();
    for (const tok of rawTokens.concat(leetTokens)) {
        allTokens.add(tok);
        allTokens.add(collapseRepeats(tok));
    }
    // Note: strip pure digits inside mixed obfuscation like "f4ck" already mapped via leet;
    // also strip '*' or symbols bridging a single broken word: e.g. "f*ck" -> raw split had ['f', 'ck'],
    // handled by whitespace-chunk normalization below.
    for (const chunk of lower.split(/\s+/)) {
        const strippedRaw = chunk.replace(/[^a-z]/g, '');
        const strippedLeet = applyLeetspeak(chunk).replace(/[^a-z]/g, '');
        if (strippedRaw) {
            allTokens.add(strippedRaw);
            allTokens.add(collapseRepeats(strippedRaw));
        }
        if (strippedLeet) {
            allTokens.add(strippedLeet);
            allTokens.add(collapseRepeats(strippedLeet));
        }
    }

    for (const tok of allTokens) {
        if (BAD_WORD_SET.has(tok)) {
            return makeInappropriateResult(
                'profanity',
                `That looks inappropriate! "${fieldLabel}" contains blocked words — please keep it friendly!`
            );
        }
    }

    const joinedRaw = lower.replace(/[^a-z]/g, '');
    const joinedLeet = leet.replace(/[^a-z]/g, '');
    const joinedCollapsed = collapseRepeats(joinedLeet);
    for (const bad of UNAMBIGUOUS_JOINED_BAD_WORDS) {
        if (joinedRaw.includes(bad) || joinedLeet.includes(bad) || joinedCollapsed.includes(bad)) {
            return makeInappropriateResult(
                'profanity',
                `That looks inappropriate! "${fieldLabel}" contains inappropriate language.`
            );
        }
    }

    return { ok: true };
}

export function assertSafeText(rawText, fieldLabel = 'Text') {
    const res = checkSafetyText(rawText, fieldLabel);
    if (!res.ok) {
        throw new StoreError(400, res.message, res.code);
    }
    return String(rawText || '');
}
