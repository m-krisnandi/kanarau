package com.kanarau.exercise.repository;

import com.kanarau.exercise.entity.ExerciseRevision;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface ExerciseRevisionRepository extends JpaRepository<ExerciseRevision, Long> {
    List<ExerciseRevision> findByModuleIdOrderByVersionDesc(Long moduleId);
    List<ExerciseRevision> findByPublicationStatusOrderByUpdatedAtDesc(String publicationStatus);
    List<ExerciseRevision> findByReviewStatusOrderByUpdatedAtDesc(String reviewStatus);
    Optional<ExerciseRevision> findByIdAndModuleId(Long id, Long moduleId);
    List<ExerciseRevision> findByModuleIdAndPublicationStatus(Long moduleId, String publicationStatus);
}
