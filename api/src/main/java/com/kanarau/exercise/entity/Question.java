package com.kanarau.exercise.entity;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "questions")
public class Question {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "revision_id", nullable = false)
    private Long revisionId;
    @Column(name = "stimulus_id")
    private Long stimulusId;
    @Column(nullable = false)
    private Integer position;
    @Column(name = "interaction_type", nullable = false, length = 30)
    private String interactionType;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "prompt_json", nullable = false, columnDefinition = "jsonb")
    private JsonNode prompt;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "answer_key_json", columnDefinition = "jsonb")
    private JsonNode answerKey;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "rubric_json", columnDefinition = "jsonb")
    private JsonNode rubric;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "explanation_json", columnDefinition = "jsonb")
    private JsonNode explanation;
    @Column(nullable = false)
    private Double points = 1.0;
    @Column(name = "source_course_item_id")
    private Long sourceCourseItemId;

    protected Question() {}

    public Question(Long revisionId, Long stimulusId, Integer position, String interactionType,
                    JsonNode prompt, JsonNode answerKey, JsonNode rubric, JsonNode explanation,
                    Double points, Long sourceCourseItemId) {
        this.revisionId = revisionId;
        this.stimulusId = stimulusId;
        this.position = position;
        this.interactionType = interactionType;
        this.prompt = prompt;
        this.answerKey = answerKey;
        this.rubric = rubric;
        this.explanation = explanation;
        this.points = points;
        this.sourceCourseItemId = sourceCourseItemId;
    }

    public Long getId() { return id; }
    public Long getRevisionId() { return revisionId; }
    public Long getStimulusId() { return stimulusId; }
    public Integer getPosition() { return position; }
    public String getInteractionType() { return interactionType; }
    public JsonNode getPrompt() { return prompt; }
    public JsonNode getAnswerKey() { return answerKey; }
    public JsonNode getRubric() { return rubric; }
    public JsonNode getExplanation() { return explanation; }
    public Double getPoints() { return points; }
    public Long getSourceCourseItemId() { return sourceCourseItemId; }
}
