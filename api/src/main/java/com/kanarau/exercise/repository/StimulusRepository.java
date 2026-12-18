package com.kanarau.exercise.repository;

import com.kanarau.exercise.entity.Stimulus;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface StimulusRepository extends JpaRepository<Stimulus, Long> {
    List<Stimulus> findByRevisionIdOrderByPositionAsc(Long revisionId);
    void deleteByRevisionId(Long revisionId);
}
