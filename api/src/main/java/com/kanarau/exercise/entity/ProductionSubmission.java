package com.kanarau.exercise.entity;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.time.Instant;

@Entity
@Table(name = "production_submissions")
public class ProductionSubmission {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "response_id", nullable = false, unique = true)
    private Long responseId;
    @Column(nullable = false, length = 20)
    private String kind;
    @Column(name = "writing_text", columnDefinition = "TEXT")
    private String writingText;
    @Column(name = "recording_asset_id")
    private Long recordingAssetId;
    @Column(nullable = false, length = 30)
    private String status = "SUBMITTED";
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "ai_feedback_json", columnDefinition = "jsonb")
    private JsonNode aiFeedback;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "human_feedback_json", columnDefinition = "jsonb")
    private JsonNode humanFeedback;
    @Column(name = "reviewer_id")
    private Long reviewerId;
    @Column(name = "submitted_at", nullable = false)
    private Instant submittedAt = Instant.now();
    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    protected ProductionSubmission() {}

    public ProductionSubmission(Long responseId, String kind, String writingText, Long recordingAssetId) {
        this.responseId = responseId;
        this.kind = kind;
        this.writingText = writingText;
        this.recordingAssetId = recordingAssetId;
    }

    public Long getId() { return id; }
    public Long getResponseId() { return responseId; }
    public String getKind() { return kind; }
    public String getWritingText() { return writingText; }
    public Long getRecordingAssetId() { return recordingAssetId; }
    public String getStatus() { return status; }
    public JsonNode getAiFeedback() { return aiFeedback; }
    public JsonNode getHumanFeedback() { return humanFeedback; }
    public Long getReviewerId() { return reviewerId; }
    public Instant getSubmittedAt() { return submittedAt; }
    public Instant getReviewedAt() { return reviewedAt; }

    public void setWritingText(String value) { writingText = value; }
    public void setRecordingAssetId(Long value) { recordingAssetId = value; }
    public void setStatus(String value) { status = value; }
    public void setAiFeedback(JsonNode value) { aiFeedback = value; }
    public void setHumanFeedback(JsonNode value) { humanFeedback = value; }
    public void setReviewerId(Long value) { reviewerId = value; }
    public void setReviewedAt(Instant value) { reviewedAt = value; }
}
