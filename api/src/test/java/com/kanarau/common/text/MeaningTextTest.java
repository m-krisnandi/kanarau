package com.kanarau.common.text;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.junit.jupiter.api.Test;

class MeaningTextTest {

    @Test
    void removesRepeatedSenses() {
        assertEquals("pucat", MeaningText.dedupe("pucat, pucat"));
        assertEquals("kurang ajar, tidak tahu malu", MeaningText.dedupe("kurang ajar, tidak tahu malu, kurang ajar"));
        assertEquals("Piring, Bantuan", MeaningText.dedupe("Piring, Bantuan, Piring"));
        assertEquals("a; b", MeaningText.dedupe("a; b; A"));
    }

    @Test
    void leavesCleanStringsUntouched() {
        assertEquals("alamat, arah", MeaningText.dedupe("alamat, arah"));
        assertEquals("jarak ; sela", MeaningText.dedupe("jarak ; sela"));
        assertEquals("to burn (a, b), to scorch", MeaningText.dedupe("to burn (a, b), to scorch"));
    }

    @Test
    void ignoresCommasInsideBrackets() {
        assertEquals("x (a, a), y", MeaningText.dedupe("x (a, a), y"));
    }

    @Test
    void handlesNullAndBlank() {
        assertNull(MeaningText.dedupe(null));
        assertEquals("", MeaningText.dedupe(""));
    }
}
