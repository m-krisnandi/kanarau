package com.kanarau.exercise.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "exercise_modules")
public class ExerciseModule {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "module_key", nullable = false, unique = true, length = 160)
    private String moduleKey;
    @Column(name = "track_code", nullable = false, length = 20)
    private String trackCode;
    @Column(name = "exam_family", nullable = false, length = 40)
    private String examFamily;
    @Column(name = "level_code", nullable = false, length = 30)
    private String levelCode;
    @Column(nullable = false, length = 30)
    private String skill;
    @Column(name = "section_code", length = 60)
    private String sectionCode;
    @Column(nullable = false, length = 20)
    private String kind;
    @Column(name = "published_revision_id")
    private Long publishedRevisionId;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected ExerciseModule() {}

    public ExerciseModule(String moduleKey, String trackCode, String examFamily, String levelCode,
                          String skill, String sectionCode, String kind) {
        this.moduleKey = moduleKey;
        this.trackCode = trackCode;
        this.examFamily = examFamily;
        this.levelCode = levelCode;
        this.skill = skill;
        this.sectionCode = sectionCode;
        this.kind = kind;
    }

    public Long getId() { return id; }
    public String getModuleKey() { return moduleKey; }
    public String getTrackCode() { return trackCode; }
    public String getExamFamily() { return examFamily; }
    public String getLevelCode() { return levelCode; }
    public String getSkill() { return skill; }
    public String getSectionCode() { return sectionCode; }
    public String getKind() { return kind; }
    public Long getPublishedRevisionId() { return publishedRevisionId; }
    public Instant getCreatedAt() { return createdAt; }
    public void setPublishedRevisionId(Long publishedRevisionId) { this.publishedRevisionId = publishedRevisionId; }
}
