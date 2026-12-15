package com.kanarau.course.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

public record CourseDictionaryEntryDto(
        Long id,
        @JsonProperty("deck_id") Long deckId,
        @JsonProperty("level_code") String levelCode,
        @JsonProperty("target_text") String targetText,
        String reading,
        @JsonProperty("item_type") String itemType,
        String meaning,
        String notes,
        @JsonProperty("example_sentence") String exampleSentence,
        @JsonProperty("example_meaning") String exampleMeaning
) {}
