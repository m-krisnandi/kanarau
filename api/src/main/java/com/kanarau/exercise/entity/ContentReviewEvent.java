package com.kanarau.exercise.entity;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.time.Instant;

@Entity
@Table(name = "content_review_events")
public class ContentReviewEvent {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "revision_id", nullable = false)
    private Long revisionId;
    @Column(name = "actor_id", nullable = false)
    private Long actorId;
    @Column(nullable = false, length = 40)
    private String action;
    @Column(columnDefinition = "TEXT")
    private String comments;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "checklist_json", columnDefinition = "jsonb")
    private JsonNode checklist;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected ContentReviewEvent() {}

    public ContentReviewEvent(Long revisionId, Long actorId, String action, String comments, JsonNode checklist) {
        this.revisionId = revisionId;
        this.actorId = actorId;
        this.action = action;
        this.comments = comments;
        this.checklist = checklist;
    }

    public Long getId() { return id; }
    public Long getRevisionId() { return revisionId; }
    public Long getActorId() { return actorId; }
    public String getAction() { return action; }
    public String getComments() { return comments; }
    public JsonNode getChecklist() { return checklist; }
    public Instant getCreatedAt() { return createdAt; }
}
