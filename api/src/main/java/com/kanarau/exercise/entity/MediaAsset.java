package com.kanarau.exercise.entity;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.time.Instant;

@Entity
@Table(name = "media_assets")
public class MediaAsset {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "owner_id", nullable = false)
    private Long ownerId;
    @Column(name = "storage_key", nullable = false, unique = true, length = 500)
    private String storageKey;
    @Column(name = "mime_type", nullable = false, length = 120)
    private String mimeType;
    @Column(name = "byte_size", nullable = false)
    private Long byteSize;
    @Column(nullable = false, length = 64)
    private String sha256;
    @Column(name = "duration_seconds")
    private Double durationSeconds;
    @Column(nullable = false, length = 20)
    private String source;
    @Column(length = 20)
    private String locale;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "speaker_metadata", columnDefinition = "jsonb")
    private JsonNode speakerMetadata;
    @Column(columnDefinition = "TEXT")
    private String transcript;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "timing_cues", columnDefinition = "jsonb")
    private JsonNode timingCues;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "rights_metadata", columnDefinition = "jsonb")
    private JsonNode rightsMetadata;
    @Column(nullable = false, length = 30)
    private String visibility;
    @Column(name = "review_status", nullable = false, length = 30)
    private String reviewStatus = "UNREVIEWED";
    @Column(name = "reviewer_id")
    private Long reviewerId;
    @Column(name = "reviewed_at")
    private Instant reviewedAt;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected MediaAsset() {}

    public MediaAsset(Long ownerId, String storageKey, String mimeType, Long byteSize, String sha256,
                      String source, String visibility) {
        this.ownerId = ownerId;
        this.storageKey = storageKey;
        this.mimeType = mimeType;
        this.byteSize = byteSize;
        this.sha256 = sha256;
        this.source = source;
        this.visibility = visibility;
    }

    public Long getId() { return id; }
    public Long getOwnerId() { return ownerId; }
    public String getStorageKey() { return storageKey; }
    public String getMimeType() { return mimeType; }
    public Long getByteSize() { return byteSize; }
    public String getSha256() { return sha256; }
    public Double getDurationSeconds() { return durationSeconds; }
    public String getSource() { return source; }
    public String getLocale() { return locale; }
    public JsonNode getSpeakerMetadata() { return speakerMetadata; }
    public String getTranscript() { return transcript; }
    public JsonNode getTimingCues() { return timingCues; }
    public JsonNode getRightsMetadata() { return rightsMetadata; }
    public String getVisibility() { return visibility; }
    public String getReviewStatus() { return reviewStatus; }
    public Long getReviewerId() { return reviewerId; }
    public Instant getReviewedAt() { return reviewedAt; }
    public Instant getCreatedAt() { return createdAt; }

    public void setDurationSeconds(Double value) { durationSeconds = value; }
    public void setLocale(String value) { locale = value; }
    public void setSpeakerMetadata(JsonNode value) { speakerMetadata = value; }
    public void setTranscript(String value) { transcript = value; }
    public void setTimingCues(JsonNode value) { timingCues = value; }
    public void setRightsMetadata(JsonNode value) { rightsMetadata = value; }
    public void setReviewStatus(String value) { reviewStatus = value; }
    public void setReviewerId(Long value) { reviewerId = value; }
    public void setReviewedAt(Instant value) { reviewedAt = value; }
}
