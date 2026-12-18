package com.kanarau.exercise.entity;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "stimuli")
public class Stimulus {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "revision_id", nullable = false)
    private Long revisionId;
    @Column(nullable = false)
    private Integer position;
    @Column(nullable = false, length = 30)
    private String type;
    @Column(columnDefinition = "TEXT")
    private String body;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "supporting_text_json", columnDefinition = "jsonb")
    private JsonNode supportingText;

    protected Stimulus() {}

    public Stimulus(Long revisionId, Integer position, String type, String body, JsonNode supportingText) {
        this.revisionId = revisionId;
        this.position = position;
        this.type = type;
        this.body = body;
        this.supportingText = supportingText;
    }

    public Long getId() { return id; }
    public Long getRevisionId() { return revisionId; }
    public Integer getPosition() { return position; }
    public String getType() { return type; }
    public String getBody() { return body; }
    public JsonNode getSupportingText() { return supportingText; }
}
