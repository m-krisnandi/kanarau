package com.kanarau.exercise.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "reviewer_scopes")
public class ReviewerScope {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "user_id", nullable = false)
    private Long userId;
    @Column(name = "track_code", nullable = false, length = 20)
    private String trackCode;

    protected ReviewerScope() {}

    public ReviewerScope(Long userId, String trackCode) {
        this.userId = userId;
        this.trackCode = trackCode;
    }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public String getTrackCode() { return trackCode; }
}
