package com.kanarau.exercise.entity;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "question_options")
public class QuestionOption {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "question_id", nullable = false)
    private Long questionId;
    @Column(name = "option_key", nullable = false, length = 80)
    private String optionKey;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "text_json", nullable = false, columnDefinition = "jsonb")
    private JsonNode text;
    @Column(nullable = false)
    private Integer position;
    @Column(name = "media_asset_id")
    private Long mediaAssetId;

    protected QuestionOption() {}

    public QuestionOption(Long questionId, String optionKey, JsonNode text, Integer position, Long mediaAssetId) {
        this.questionId = questionId;
        this.optionKey = optionKey;
        this.text = text;
        this.position = position;
        this.mediaAssetId = mediaAssetId;
    }

    public Long getId() { return id; }
    public Long getQuestionId() { return questionId; }
    public String getOptionKey() { return optionKey; }
    public JsonNode getText() { return text; }
    public Integer getPosition() { return position; }
    public Long getMediaAssetId() { return mediaAssetId; }
}
