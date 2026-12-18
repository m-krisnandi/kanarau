package com.kanarau.exercise.entity;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.time.Instant;

@Entity
@Table(name = "exercise_revisions")
public class ExerciseRevision {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "module_id", nullable = false)
    private Long moduleId;
    @Column(nullable = false)
    private Integer version;
    @Column(name = "publication_status", nullable = false, length = 20)
    private String publicationStatus = "DRAFT";
    @Column(name = "review_status", nullable = false, length = 30)
    private String reviewStatus = "UNREVIEWED";
    @Column(nullable = false, length = 20)
    private String origin = "ORIGINAL";
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "title_json", nullable = false, columnDefinition = "jsonb")
    private JsonNode title;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "instructions_json", columnDefinition = "jsonb")
    private JsonNode instructions;
    @Column(name = "time_limit_seconds")
    private Integer timeLimitSeconds;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "scoring_policy", nullable = false, columnDefinition = "jsonb")
    private JsonNode scoringPolicy;
    @Column(name = "originality_declaration", columnDefinition = "TEXT")
    private String originalityDeclaration;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "provenance_json", columnDefinition = "jsonb")
    private JsonNode provenance;
    @Column(name = "source_fingerprint", length = 64)
    private String sourceFingerprint;
    @Column(name = "author_id", nullable = false)
    private Long authorId;
    @Column(name = "approver_id")
    private Long approverId;
    @Column(name = "submitted_at")
    private Instant submittedAt;
    @Column(name = "approved_at")
    private Instant approvedAt;
    @Column(name = "published_at")
    private Instant publishedAt;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();
    @Version
    @Column(name = "lock_version", nullable = false)
    private Long lockVersion = 0L;

    protected ExerciseRevision() {}

    public ExerciseRevision(Long moduleId, Integer version, JsonNode title, Long authorId, String origin) {
        this.moduleId = moduleId;
        this.version = version;
        this.title = title;
        this.authorId = authorId;
        this.origin = origin;
    }

    @PreUpdate void onUpdate() { updatedAt = Instant.now(); }

    public Long getId() { return id; }
    public Long getModuleId() { return moduleId; }
    public Integer getVersion() { return version; }
    public String getPublicationStatus() { return publicationStatus; }
    public String getReviewStatus() { return reviewStatus; }
    public String getOrigin() { return origin; }
    public JsonNode getTitle() { return title; }
    public JsonNode getInstructions() { return instructions; }
    public Integer getTimeLimitSeconds() { return timeLimitSeconds; }
    public JsonNode getScoringPolicy() { return scoringPolicy; }
    public String getOriginalityDeclaration() { return originalityDeclaration; }
    public JsonNode getProvenance() { return provenance; }
    public String getSourceFingerprint() { return sourceFingerprint; }
    public Long getAuthorId() { return authorId; }
    public Long getApproverId() { return approverId; }
    public Instant getSubmittedAt() { return submittedAt; }
    public Instant getApprovedAt() { return approvedAt; }
    public Instant getPublishedAt() { return publishedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Long getLockVersion() { return lockVersion; }

    public void setPublicationStatus(String value) { publicationStatus = value; }
    public void setReviewStatus(String value) { reviewStatus = value; }
    public void setTitle(JsonNode value) { title = value; }
    public void setInstructions(JsonNode value) { instructions = value; }
    public void setTimeLimitSeconds(Integer value) { timeLimitSeconds = value; }
    public void setScoringPolicy(JsonNode value) { scoringPolicy = value; }
    public void setOriginalityDeclaration(String value) { originalityDeclaration = value; }
    public void setProvenance(JsonNode value) { provenance = value; }
    public void setSourceFingerprint(String value) { sourceFingerprint = value; }
    public void setApproverId(Long value) { approverId = value; }
    public void setSubmittedAt(Instant value) { submittedAt = value; }
    public void setApprovedAt(Instant value) { approvedAt = value; }
    public void setPublishedAt(Instant value) { publishedAt = value; }
}
