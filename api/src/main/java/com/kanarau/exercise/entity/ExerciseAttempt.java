package com.kanarau.exercise.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "exercise_attempts")
public class ExerciseAttempt {
    @Id @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    @Column(name = "user_id", nullable = false)
    private Long userId;
    @Column(name = "module_id", nullable = false)
    private Long moduleId;
    @Column(name = "revision_id", nullable = false)
    private Long revisionId;
    @Column(nullable = false, length = 20)
    private String mode;
    @Column(nullable = false, length = 20)
    private String status = "IN_PROGRESS";
    @Column(name = "started_at", nullable = false)
    private Instant startedAt = Instant.now();
    @Column(name = "deadline_at")
    private Instant deadlineAt;
    @Column(name = "submitted_at")
    private Instant submittedAt;
    @Column(name = "raw_points")
    private Double rawPoints;
    @Column(name = "max_points")
    private Double maxPoints;
    @Column(name = "awarded_xp", nullable = false)
    private Integer awardedXp = 0;
    @Column(name = "client_idempotency_key", nullable = false, length = 100)
    private String clientIdempotencyKey;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected ExerciseAttempt() {}

    public ExerciseAttempt(Long userId, Long moduleId, Long revisionId, String mode,
                           Instant deadlineAt, String clientIdempotencyKey) {
        this.userId = userId;
        this.moduleId = moduleId;
        this.revisionId = revisionId;
        this.mode = mode;
        this.deadlineAt = deadlineAt;
        this.clientIdempotencyKey = clientIdempotencyKey;
    }

    public UUID getId() { return id; }
    public Long getUserId() { return userId; }
    public Long getModuleId() { return moduleId; }
    public Long getRevisionId() { return revisionId; }
    public String getMode() { return mode; }
    public String getStatus() { return status; }
    public Instant getStartedAt() { return startedAt; }
    public Instant getDeadlineAt() { return deadlineAt; }
    public Instant getSubmittedAt() { return submittedAt; }
    public Double getRawPoints() { return rawPoints; }
    public Double getMaxPoints() { return maxPoints; }
    public Integer getAwardedXp() { return awardedXp; }
    public String getClientIdempotencyKey() { return clientIdempotencyKey; }
    public Instant getCreatedAt() { return createdAt; }

    public void setStatus(String value) { status = value; }
    public void setSubmittedAt(Instant value) { submittedAt = value; }
    public void setRawPoints(Double value) { rawPoints = value; }
    public void setMaxPoints(Double value) { maxPoints = value; }
    public void setAwardedXp(Integer value) { awardedXp = value; }
}
