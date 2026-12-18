package com.kanarau.exercise.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "stimulus_assets")
public class StimulusAsset {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "stimulus_id", nullable = false)
    private Long stimulusId;
    @Column(name = "asset_id", nullable = false)
    private Long assetId;
    @Column(nullable = false, length = 30)
    private String role;
    @Column(nullable = false)
    private Integer position = 1;

    protected StimulusAsset() {}

    public StimulusAsset(Long stimulusId, Long assetId, String role, Integer position) {
        this.stimulusId = stimulusId;
        this.assetId = assetId;
        this.role = role;
        this.position = position;
    }

    public Long getId() { return id; }
    public Long getStimulusId() { return stimulusId; }
    public Long getAssetId() { return assetId; }
    public String getRole() { return role; }
    public Integer getPosition() { return position; }
}
