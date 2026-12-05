<?php
if (!defined('ABSPATH')) {
    exit;
}

class MultiScratch_Safety_Filter {
    private static $bad_words = array(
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
        'kys', 'suicide', 'kill yourself',
        'nazi', 'hitler', 'kkk', 'swastika',
        'meth', 'cocaine', 'heroin', 'crackhead', 'weed', 'marijuana',
        'crap', 'damn', 'hell', 'wtf', 'stfu', 'lmfao', 'gtfo', 'idiot', 'moron', 'loser', 'stupid'
    );

    private static $joined_bad_words = array(
        'fuck', 'shit', 'bitch', 'cunt', 'asshole', 'motherfucker', 'bullshit',
        'dipshit', 'dumbass', 'jackass', 'cocksucker', 'dickhead',
        'nigger', 'nigga', 'faggot', 'retard', 'whore', 'slut', 'bastard',
        'pornography', 'hentai', 'dildo', 'blowjob', 'handjob', 'masturbate',
        'pedophile', 'killyourself', 'suicide', 'nazi', 'swastika'
    );

    private static function apply_leet($str) {
        $s = strtolower((string) $str);
        return strtr($s, array(
            '0' => 'o',
            '1' => 'i',
            '!' => 'i',
            '|' => 'i',
            '3' => 'e',
            '4' => 'a',
            '@' => 'a',
            '5' => 's',
            '$' => 's',
            '7' => 't',
            '8' => 'b',
            '9' => 'g'
        ));
    }

    private static function collapse_repeats($str) {
        $s = preg_replace('/(.)\1{2,}/', '$1$1', (string) $str);
        return preg_replace_callback('/(.)\1+/', function ($m) {
            $ch = $m[1];
            if (strlen($m[0]) === 2 && in_array($ch, array('s', 'l', 'f', 'e', 'o', 'g', 't'), true)) {
                return $m[0];
            }
            return $ch;
        }, (string) $s);
    }

    private static function fail($reason, $msg) {
        return array(
            'ok' => false,
            'code' => 'INAPPROPRIATE_CONTENT',
            'reason' => $reason,
            'message' => $msg
        );
    }

    public static function check_text($raw_text, $field_label = 'Text') {
        $text = trim((string) $raw_text);
        if ($text === '') {
            if (class_exists('MultiScratch_Moderation')) {
            $extra_hit = MultiScratch_Moderation::check_extra_blocked_words($raw);
            if ($extra_hit !== null) {
                return self::fail('profanity', "That looks inappropriate! \"{$field_label}\" contains a blocked word — please keep it friendly!");
            }
        }

        return array('ok' => true);
        }

        if (preg_match('/(https?:\/\/|www\.)\S+/i', $text) || preg_match('/\bdiscord\.gg\b/i', $text)) {
            return self::fail('external_link', "That looks inappropriate! External links are not allowed in {$field_label}.");
        }
        if (preg_match('/\b[a-z0-9][a-z0-9-]{1,}\.(com|net|org|io|gg|me|xyz|ly|co|tk|ru|info|biz)\b/i', $text)) {
            return self::fail('external_link', "That looks inappropriate! Website links cannot be shared in {$field_label}.");
        }

        if (preg_match('/\b[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}\b/i', $text)) {
            return self::fail('personal_info', "That looks inappropriate! Never share email addresses or personal info in {$field_label}.");
        }
        if (preg_match_all('/(?:\+?\d[\d\s().\-]{6,}\d)/', $text, $phone_matches)) {
            foreach ($phone_matches[0] as $pm) {
                $digits = preg_replace('/\D/', '', $pm);
                $has_sep = preg_match('/[\s().+\-]/', $pm) === 1;
                $len = strlen((string) $digits);
                if (($len >= 10 && $len <= 15) || ($has_sep && $len >= 7 && $len <= 15)) {
                    return self::fail('personal_info', "That looks inappropriate! Phone numbers and personal info cannot be shared in {$field_label}.");
                }
            }
        }
        if (
            preg_match('/\b(add me on|dm me on|message me on|follow me on|text me at)\s+(snapchat|snap|instagram|insta|ig|tiktok|discord|whatsapp|telegram|kik|skype)\b/i', $text) ||
            preg_match('/\b(my address is|home address|i live at|social security|credit card)\b/i', $text)
        ) {
            return self::fail('personal_info', "That looks inappropriate! Never share personal info or social accounts in {$field_label}.");
        }

        $lower = strtolower($text);
        $leet = self::apply_leet($lower);
        foreach (array('hang yourself', 'cut yourself', 'kill yourself') as $phrase) {
            if (strpos($lower, $phrase) !== false || strpos($leet, $phrase) !== false) {
                return self::fail('profanity', "That looks inappropriate! Keep {$field_label} friendly and Scratch-safe.");
            }
        }

        $lookup = array_flip(self::$bad_words);
        $tokens = array();
        $raw_parts = preg_split('/[^a-z0-9]+/', $lower, -1, PREG_SPLIT_NO_EMPTY);
        $leet_parts = preg_split('/[^a-z0-9]+/', $leet, -1, PREG_SPLIT_NO_EMPTY);
        foreach (array_merge((array) $raw_parts, (array) $leet_parts) as $tok) {
            $tokens[$tok] = true;
            $tokens[self::collapse_repeats($tok)] = true;
        }
        foreach (preg_split('/\s+/', $lower, -1, PREG_SPLIT_NO_EMPTY) as $chunk) {
            $sr = preg_replace('/[^a-z]/', '', $chunk);
            $sl = preg_replace('/[^a-z]/', '', self::apply_leet($chunk));
            if ($sr !== '') {
                $tokens[$sr] = true;
                $tokens[self::collapse_repeats($sr)] = true;
            }
            if ($sl !== '') {
                $tokens[$sl] = true;
                $tokens[self::collapse_repeats($sl)] = true;
            }
        }

        foreach (array_keys($tokens) as $tok) {
            if (isset($lookup[$tok])) {
                return self::fail('profanity', "That looks inappropriate! \"{$field_label}\" contains blocked words — please keep it friendly!");
            }
        }

        $joined_raw = preg_replace('/[^a-z]/', '', $lower);
        $joined_leet = preg_replace('/[^a-z]/', '', $leet);
        $joined_col = self::collapse_repeats($joined_leet);
        foreach (self::$joined_bad_words as $bad) {
            if (
                strpos((string) $joined_raw, $bad) !== false ||
                strpos((string) $joined_leet, $bad) !== false ||
                strpos((string) $joined_col, $bad) !== false
            ) {
                return self::fail('profanity', "That looks inappropriate! \"{$field_label}\" contains inappropriate language.");
            }
        }

        if (class_exists('MultiScratch_Moderation')) {
            $extra_hit = MultiScratch_Moderation::check_extra_blocked_words($raw);
            if ($extra_hit !== null) {
                return self::fail('profanity', "That looks inappropriate! \"{$field_label}\" contains a blocked word — please keep it friendly!");
            }
        }

        return array('ok' => true);
    }

    public static function assert_safe_text($raw_text, $field_label = 'Text') {
        $res = self::check_text($raw_text, $field_label);
        if (empty($res['ok'])) {
            throw new MultiScratch_Store_Exception(400, $res['message'], $res['code']);
        }
        return (string) $raw_text;
    }
}
