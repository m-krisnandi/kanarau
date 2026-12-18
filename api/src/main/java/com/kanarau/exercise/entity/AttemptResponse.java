package com.kanarau.exercise.entity;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.time.Instant;

@Entity
@Table(name = "attempt_responses")
public class AttemptResponse {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "attempt_id", nullable = false)
    private java.util.UUID attemptId;
    @Column(name = "question_id", nullable = false)
    private Long questionId;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "response_json", nullable = false, columnDefinition = "jsonb")
    private JsonNode response;
    @Column(name = "is_correct")
    private Boolean correct;
    @Column(name = "points_awarded")
    private Double pointsAwarded;
    @Column(name = "response_time_ms", nullable = false)
    private Long responseTimeMs = 0L;
    @Column(name = "answered_at", nullable = false)
    private Instant answeredAt = Instant.now();
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected AttemptResponse() {}

    public AttemptResponse(java.util.UUID attemptId, Long questionId, JsonNode response, Long responseTimeMs) {
        this.attemptId = attemptId;
        this.questionId = questionId;
        this.response = response;
        this.responseTimeMs = responseTimeMs;
    }

    @PreUpdate void onUpdate() { updatedAt = Instant.now(); }

    public Long getId() { return id; }
    public java.util.UUID getAttemptId() { return attemptId; }
    public Long getQuestionId() { return questionId; }
    public JsonNode getResponse() { return response; }
    public Boolean getCorrect() { return correct; }
    public Double getPointsAwarded() { return pointsAwarded; }
    public Long getResponseTimeMs() { return responseTimeMs; }
    public Instant getAnsweredAt() { return answeredAt; }
    public Instant getUpdatedAt() { return updatedAt; }

    public void setResponse(JsonNode value) { response = value; }
    public void setCorrect(Boolean value) { correct = value; }
    public void setPointsAwarded(Double value) { pointsAwarded = value; }
    public void setResponseTimeMs(Long value) { responseTimeMs = value; }
    public void setAnsweredAt(Instant value) { answeredAt = value; }
}
