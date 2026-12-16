package com.kanarau.common.text;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Cleans glossary strings such as "pucat, pucat" or "kurang ajar, tidak tahu malu, kurang ajar",
 * where imported multi-sense translations repeated the same sense.
 */
public final class MeaningText {

    private MeaningText() {}

    /**
     * Removes repeated senses from a list separated by commas or semicolons (outside brackets),
     * keeping the first occurrence. A string without repeats is returned exactly as it was.
     */
    public static String dedupe(String meaning) {
        if (meaning == null || meaning.isBlank()) return meaning;

        List<String> parts = new ArrayList<>();
        List<Character> seps = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        int depth = 0;
        for (int i = 0; i < meaning.length(); i++) {
            char c = meaning.charAt(i);
            if (c == '(' || c == '（' || c == '[') depth++;
            else if ((c == ')' || c == '）' || c == ']') && depth > 0) depth--;
            if (depth == 0 && (c == ',' || c == ';' || c == '、' || c == '；')) {
                parts.add(cur.toString());
                seps.add(c);
                cur.setLength(0);
            } else {
                cur.append(c);
            }
        }
        parts.add(cur.toString());
        if (parts.size() < 2) return meaning;

        Set<String> seen = new HashSet<>();
        StringBuilder out = new StringBuilder();
        boolean removed = false;
        for (int i = 0; i < parts.size(); i++) {
            String part = parts.get(i).trim();
            if (part.isEmpty()) continue;
            if (!seen.add(part.toLowerCase(Locale.ROOT))) {
                removed = true;
                continue;
            }
            if (out.length() > 0) {
                char sep = seps.get(Math.max(0, i - 1));
                out.append(sep == ';' || sep == '；' ? "; " : ", ");
            }
            out.append(part);
        }
        return removed ? out.toString() : meaning;
    }
}
