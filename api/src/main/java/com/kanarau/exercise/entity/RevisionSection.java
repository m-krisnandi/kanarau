package com.kanarau.exercise.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "revision_sections")
public class RevisionSection {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "parent_revision_id", nullable = false)
    private Long parentRevisionId;
    @Column(name = "child_revision_id", nullable = false)
    private Long childRevisionId;
    @Column(nullable = false)
    private Integer position;

    protected RevisionSection() {}

    public RevisionSection(Long parentRevisionId, Long childRevisionId, Integer position) {
        this.parentRevisionId = parentRevisionId;
        this.childRevisionId = childRevisionId;
        this.position = position;
    }

    public Long getId() { return id; }
    public Long getParentRevisionId() { return parentRevisionId; }
    public Long getChildRevisionId() { return childRevisionId; }
    public Integer getPosition() { return position; }
}
